import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { contractSources } from "@/server/contracts/abi";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const query = z.object({ chain: z.string().max(32), address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

/**
 * GET /api/v1/contract/source?chain=&address= → the contract's verified source files (Sourcify's, else the
 * Etherscan explorer's), for the Contract Reader's Source tab. The text is untrusted: the page shows it as text only.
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
    const sources = await observe("contract-abi", () => contractSources(chain, parsed.data.address), classifyDone);
    if (!sources) return fail("NOT_FOUND");
    return ok({ chain: chain.key, address: parsed.data.address, ...sources }, { sources: [sources.via] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
