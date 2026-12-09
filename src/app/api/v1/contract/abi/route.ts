import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractAbi } from "@/server/contracts/abi";
import { countContractUse } from "@/server/contracts/metrics";
import { getEvmClient } from "@/server/chains/evm/providers";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const query = z.object({
  chain: z.string().max(32),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  full: z.enum(["0", "1"]).default("0"),
});

/**
 * GET /api/v1/contract/abi?chain=&address=[&full=1] → the contract's verified functions and events (Sourcify, else the
 * Etherscan explorer), for the Contract Reader and the calldata decoder. `full=1` (Contract Reader) also asks the
 * explorer when Sourcify has the contract, for both verification ticks. `status: "no-code"` when nothing is deployed
 * there; "not-verified" when neither source has it.
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = query.safeParse({
    chain: request.nextUrl.searchParams.get("chain") ?? "",
    address: request.nextUrl.searchParams.get("address") ?? "",
    full: request.nextUrl.searchParams.get("full") ?? undefined,
  });
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  const address = parsed.data.address;
  try {
    const result = await observe(
      "contract-abi",
      async () => {
        const found = await contractAbi(chain, address, { explorer: parsed.data.full === "1" ? "always" : "fallback" });
        if (found.status === "verified") return found;
        const code = await getEvmClient(chain).getCode({ address: address as `0x${string}` });
        return code && code !== "0x" ? found : ({ status: "no-code" } as const);
      },
      classifyDone,
    );
    // The Contract Reader's loads (full=1), for the admin's daily use table; the decoder's lookups aren't counted.
    if (parsed.data.full === "1") countContractUse("load", chain.key);
    return ok({ chain: chain.key, address, ...result }, { sources: ["sourcify", "etherscan", "rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
