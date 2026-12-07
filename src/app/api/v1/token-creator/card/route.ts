import type { NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { formatUnits, getAddress } from "viem";
import { cardImage } from "@/lib/share/card-image";
import { createdTokenCardText } from "@/lib/share/card-text";
import { fail } from "@/server/http/response";
import { clientKey, sharedCacheLimiter } from "@/server/rate-limit";
import { tokenFacts } from "@/server/token-creator/facts";
import { tcChain, tcChainName } from "@/server/token-creator/networks";
import { creationFromTx } from "@/server/token-creator/reader";
import { findCreatedByTx } from "@/server/token-creator/store";
import { viewOf } from "@/server/token-creator/view";

/**
 * GET /api/v1/token-creator/card?chain=bsc&tx=0x… — the share card (PNG) of a token made with the Token Creator: its
 * type, supply, owner and Sourcify match, read from the chain like the result page, with the reading's date. Used as
 * the result page's preview image on X and Telegram. Never a verdict on the project.
 *
 * API cost: one saved row (or one receipt) and one multicall per image, cached 5 minutes by the client and CDN; no
 * paid source. Free, rate-limited like the other share cards.
 */
export async function GET(request: NextRequest) {
  const limit = sharedCacheLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const chain = tcChain(request.nextUrl.searchParams.get("chain") ?? "");
  const tx = request.nextUrl.searchParams.get("tx") ?? "";
  if (!chain || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return fail("INVALID_INPUT");
  try {
    let row = await findCreatedByTx(chain.key, tx);
    if (!row) {
      const found = await creationFromTx(chain.key, tx);
      if (found.status !== "created") return fail("NOT_FOUND");
      row = found.token;
    }
    const view = viewOf(row);
    const token = getAddress(view.token);
    const facts = (await tokenFacts(chain.key, [{ token, kind: view.kind }])).get(token.toLowerCase());
    if (!facts) return fail("NOT_FOUND");
    const text = createdTokenCardText({
      // Already sanitized by tokenFacts (third-party text).
      symbol: facts.symbol || "Token",
      // The card is English until reviewed non-Latin fonts ship, like the other preview images.
      chainName: tcChainName((await getTranslations({ locale: "en" })) as (key: string) => string, chain.key),
      testnet: chain.testnet,
      address: token.toLowerCase(),
      kind: view.kind,
      supply: /^\d+$/.test(facts.totalSupply) ? Number(formatUnits(BigInt(facts.totalSupply), facts.decimals)) : null,
      owner: facts.owner,
      tradingOpen: view.kind === "tax" ? facts.tradingOpen : null,
      sourcify: view.verification.sourcify,
      checkedAt: new Date().toISOString(),
    });
    return cardImage(text, 300);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
