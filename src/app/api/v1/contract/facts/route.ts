import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractCreated } from "@/server/contracts/created";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedControlHistory } from "@/server/services/lookups";

const query = z.object({
  chain: z.string().max(32),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  proxy: z.enum(["0", "1"]).default("0"),
});

export interface ContractFacts {
  /** null: not found (no node that keeps old state, or the lookup took too long). */
  created: { time: number | null; creator: string | null; tx: string | null } | null;
  /** Proxies only: the newest implementation change; null when none was found or it isn't a proxy. */
  lastUpgrade: { time: number | null; tx: string | null } | null;
  /** How far the upgrade search reached (F-063 coverage). */
  upgradeCoverage: "full" | "partial" | "recent" | "none" | null;
  /** A lookup was still running when the answer was sent (it carries on and is cached): ask again shortly. */
  pending: boolean;
}

const WAIT_MS = 12_000;

const LATE = Symbol("late");

function within<T>(promise: Promise<T>, ms: number): Promise<T | null | typeof LATE> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<typeof LATE>((resolve) => setTimeout(() => resolve(LATE), ms)),
  ]);
}

/**
 * GET /api/v1/contract/facts?chain=&address=[&proxy=1] → when and by whom the contract was created (Sourcify's
 * deployment record, else CRYPY's deployer lookup F-069) and, for a proxy, its last upgrade (F-063 history). Both are
 * cached for hours by the lookups they use; the Contract Reader asks for them after the contract has loaded.
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = query.safeParse({
    chain: request.nextUrl.searchParams.get("chain") ?? "",
    address: request.nextUrl.searchParams.get("address") ?? "",
    proxy: request.nextUrl.searchParams.get("proxy") ?? undefined,
  });
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  const { address } = parsed.data;
  const facts = await observe(
    "contract-abi",
    async (): Promise<ContractFacts> => {
      const [created, history] = await Promise.all([
        within(contractCreated(chain, address), WAIT_MS),
        parsed.data.proxy === "1" ? within(cachedControlHistory(chain.key, address), WAIT_MS) : Promise.resolve(null),
      ]);
      const pending = created === LATE || history === LATE;
      const found = history === LATE ? null : history;
      const upgrade = found?.changes.find((c) => c.kind === "implementation" && c.from !== null) ?? null;
      return {
        created: created === LATE ? null : created,
        lastUpgrade: upgrade ? { time: upgrade.time, tx: upgrade.tx } : null,
        upgradeCoverage: found?.coverage ?? null,
        pending,
      };
    },
    classifyDone,
  );
  return ok(facts, { sources: ["sourcify", "rpc"] });
}
