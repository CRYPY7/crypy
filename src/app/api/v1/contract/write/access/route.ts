import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { cleanErrors, cleanFunctions } from "@/lib/contracts/abi";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractAbi } from "@/server/contracts/abi";
import { writeAccess } from "@/server/contracts/write";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const body = z.object({
  chain: z.string().max(32),
  address,
  wallet: address,
  /** A pasted ABI (the contract isn't verified): its functions and errors. */
  abi: z.unknown().optional(),
});

const CACHE_MS = 5 * 60_000;
const CACHE_MAX = 500;
const recent = new Map<string, { at: number; access: Awaited<ReturnType<typeof writeAccess>> }>();

/**
 * POST /api/v1/contract/write/access {chain, address, wallet, abi?} → who may call each write function, for this wallet
 * (Contract Reader Write tab): "owner-only" / "role-missing" where the verified source or a read-only eth_call from the
 * wallet says so. Reads only; not counted (it runs when the tab opens).
 */
export async function POST(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const text = await request.text().catch(() => "");
  if (text.length > 600_000) return fail("INVALID_INPUT");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("INVALID_INPUT");
  }
  const parsed = body.safeParse(json);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live" || chain.family !== "evm") return fail("INVALID_INPUT");
  const input = parsed.data;
  // The same contract and wallet within a few minutes: the answer already found (each check costs node calls).
  const key =
    `${chain.key}:${input.address}:${input.wallet}:${input.abi ? createHash("sha256").update(JSON.stringify(input.abi)).digest("hex") : ""}`.toLowerCase();
  const cached = recent.get(key);
  if (cached && cached.at > Date.now() - CACHE_MS) return ok(cached.access, { sources: ["sourcify", "rpc"] });
  try {
    const access = await observe(
      "contract-read",
      async () => {
        const found = await contractAbi(chain, input.address);
        if (found.status === "verified") {
          const proxy = found.proxy;
          const sourceFrom = proxy && proxy.kind !== "diamond" ? proxy.implementation : input.address;
          return writeAccess(chain, input.address, input.wallet, found.abi.functions, found.abi.errors ?? [], {
            sourceFrom,
          });
        }
        const pasted = Array.isArray(input.abi) ? input.abi : [];
        return writeAccess(chain, input.address, input.wallet, cleanFunctions(pasted), cleanErrors(pasted), {
          sourceFrom: null,
        });
      },
      classifyDone,
    );
    if (recent.size >= CACHE_MAX) recent.delete(recent.keys().next().value!);
    recent.set(key, { at: Date.now(), access });
    return ok(access, { sources: ["sourcify", "rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
