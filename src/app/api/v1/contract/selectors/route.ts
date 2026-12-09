import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyDone } from "@/lib/outcomes/classify";
import { bytecodeSelectors } from "@/lib/contracts/selectors";
import { getEvmClient } from "@/server/chains/evm/providers";
import { selectorNames } from "@/server/contracts/signatures";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const query = z.object({ chain: z.string().max(32), address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

/**
 * GET /api/v1/contract/selectors?chain=&address= → the function selectors in an unverified contract's bytecode
 * (its dispatcher), each with a guessed name (bundled common names, then Sourcify's signature database) or null.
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
    const result = await observe(
      "contract-abi",
      async () => {
        const code = await getEvmClient(chain).getCode({ address: parsed.data.address as `0x${string}` });
        if (!code || code === "0x") return { status: "no-code" as const, functions: [] };
        const selectors = bytecodeSelectors(code);
        const names = await selectorNames(selectors);
        return {
          status: "ok" as const,
          functions: selectors.map((selector) => ({ selector, signature: names.get(selector) ?? null })),
        };
      },
      classifyDone,
    );
    return ok({ chain: chain.key, address: parsed.data.address, ...result }, { sources: ["rpc", "sourcify-4byte"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
