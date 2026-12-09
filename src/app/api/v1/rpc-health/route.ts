import { type NextRequest } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { clientKey, rpcHealthLimiter } from "@/server/rate-limit";
import { knownRpcs } from "@/server/chainlist/list";
import { checkRpc } from "@/server/chainlist/rpc-health";

const body = z.object({
  chainId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  rpcs: z.array(z.string().max(300)).min(1).max(10),
});

/**
 * POST /api/v1/rpc-health {chainId, rpcs} — Add Network (task 7): checks a chain's public nodes before one is added
 * to a wallet: does it answer with this chain ID, how fast, and how old is its latest block. Only nodes from CRYPY's
 * bundled chain list (or CRYPY's own nodes) are contacted; any other address is refused. Free: public nodes, no key,
 * each answer kept a minute. Run from the server because the site's content security policy lets the browser reach
 * only a few fixed nodes.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = rpcHealthLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 4_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const known = await knownRpcs(parsed.data.chainId).catch(() => null);
  if (!known) return fail("UPSTREAM_UNAVAILABLE");
  const rpcs = [...new Set(parsed.data.rpcs.map((u) => u.replace(/\/$/, "")))];
  if (rpcs.some((u) => !known.has(u))) return fail("INVALID_INPUT");
  const results = await Promise.all(rpcs.map(async (url) => [url, await checkRpc(parsed.data.chainId, url)] as const));
  return ok({ results: Object.fromEntries(results) }, { sources: ["rpc"] });
}
