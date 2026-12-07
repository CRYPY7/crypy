import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractCodeFacts } from "@/server/contracts/code";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const query = z.object({ chain: z.string().max(32), address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

/**
 * GET /api/v1/contract/code?chain=&address= → the contract's deployed code and a few settings read on-chain (owner,
 * EIP-1967 implementation and admin, Sourcify status), for the Bytecode Comparer's address mode (F-073).
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = query.safeParse({
    chain: request.nextUrl.searchParams.get("chain") ?? "",
    address: request.nextUrl.searchParams.get("address") ?? "",
  });
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live") return fail("INVALID_INPUT");
  try {
    const result = await observe("contract-abi", () => contractCodeFacts(chain, parsed.data.address), classifyDone);
    return ok(
      { chain: chain.key, address: parsed.data.address.toLowerCase(), ...result },
      { sources: ["rpc", "sourcify"] },
    );
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
