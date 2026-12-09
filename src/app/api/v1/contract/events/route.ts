import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { getEvmClient } from "@/server/chains/evm/providers";
import { contractAbi } from "@/server/contracts/abi";
import { FREE_BLOCKS, contractEvents } from "@/server/contracts/events";
import { countContractUse } from "@/server/contracts/metrics";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const block = z.string().regex(/^\d{1,12}$/);
const query = z.object({
  chain: z.string().max(32),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  event: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/)
    .optional(),
  involving: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/)
    .optional(),
  from: block.optional(),
  to: block.optional(),
  cursor: z
    .string()
    .regex(/^\d{1,12}:\d{1,6}$/)
    .optional(),
});

/**
 * GET /api/v1/contract/events?chain=&address=[&event=topic0][&involving=][&from=&to=][&cursor=] → the contract's
 * events, newest first, decoded with its verified ABI (proxy-aware). Free: the newest 50 of the last 5,000 blocks.
 * Pro (`fullContractEvents`): any block range, the address filter and further pages.
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = Object.fromEntries(
    ["chain", "address", "event", "involving", "from", "to", "cursor"].flatMap((k) => {
      const v = request.nextUrl.searchParams.get(k);
      return v ? [[k, v]] : [];
    }),
  );
  const parsed = query.safeParse(params);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  const q = parsed.data;
  const access = await requestAccess(request);
  const full = access.limits.fullContractEvents;
  if (!full && (q.involving || q.from || q.to)) return fail("FORBIDDEN");
  try {
    const page = await observe(
      "contract-read",
      async () => {
        const [found, head] = await Promise.all([contractAbi(chain, q.address), getEvmClient(chain).getBlockNumber()]);
        if (found.status !== "verified") return null;
        const to = q.to && BigInt(q.to) < head ? BigInt(q.to) : head;
        const freeFrom = head > BigInt(FREE_BLOCKS) ? head - BigInt(FREE_BLOCKS) + 1n : 0n;
        const from = full && q.from ? BigInt(q.from) : freeFrom;
        if (from > to) return "range" as const;
        const [cursorBlock, cursorIndex] = q.cursor ? q.cursor.split(":").map(Number) : [];
        const cursor =
          q.cursor && BigInt(cursorBlock!) <= to + 1n && BigInt(cursorBlock!) >= from
            ? { block: BigInt(cursorBlock!), logIndex: cursorIndex! }
            : null;
        const result = await contractEvents(chain, q.address, {
          events: found.abi.events ?? [],
          topic0: q.event ?? null,
          involving: full ? (q.involving ?? null) : null,
          from,
          to,
          cursor,
        });
        // Free plans see one page of the window; further pages are Pro.
        return { ...result, cursor: full ? result.cursor : null, head: Number(head) };
      },
      classifyDone,
    );
    if (page === null) return fail("NOT_FOUND");
    if (page === "range") return fail("INVALID_INPUT");
    countContractUse("events", chain.key);
    return ok({ chain: chain.key, address: q.address, full, ...page }, { sources: ["rpc", "sourcify"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
