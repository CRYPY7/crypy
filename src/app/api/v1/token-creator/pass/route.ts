import type { NextRequest } from "next/server";
import { z } from "zod";
import { factoryFor, lockFor } from "@/config/token-creator";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { clientKey, passLimiter } from "@/server/rate-limit";
import { factoryState } from "@/server/token-creator/factories";
import { tcChain } from "@/server/token-creator/networks";
import { passKey, passSignerAddress, proFee, signPass } from "@/server/token-creator/pass";

const body = z.object({
  chain: z.string().max(32),
  kind: z.enum(["standard", "tax", "lock"]),
  wallet: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
});

/**
 * POST /api/v1/token-creator/pass {chain, kind, wallet} — a Pro discount pass for one token creation (kind standard or
 * tax) or one lock (kind lock): the contract's
 * current fee halved, signed by CRYPY's pass key for this wallet, this network's factory, one use, 8 minutes.
 *
 * Only for a signed-in Pro account, only for the wallet it is signed in with (the factory checks that the creating
 * wallet is the one named in the pass), and only when the factory's pass signer is this server's key. Rate-limited per
 * visitor and per account. The user signs nothing here.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const key = clientKey(request.headers);
  const limit = passLimiter(key);
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const { chain: chainKey, kind, wallet } = parsed.data;
  const chain = tcChain(chainKey);
  const factory = chain ? (kind === "lock" ? lockFor(chain.key) : factoryFor(chain.key, kind)) : null;
  if (!chain || !factory) return fail("NOT_FOUND");

  const access = await requestAccess(request);
  if (!access.userId || !access.address) return fail("UNAUTHORIZED");
  if (access.tier !== "pro") return fail("FORBIDDEN");
  if (access.address.toLowerCase() !== wallet.toLowerCase()) return fail("FORBIDDEN");
  const perAccount = passLimiter(`u:${access.userId}`);
  if (!perAccount.allowed) return fail("RATE_LIMITED", { "Retry-After": String(perAccount.retryAfterSeconds) });

  const secret = passKey();
  if (!secret) return fail("CONFLICT");
  let state;
  try {
    state = await factoryState(chain.key, kind);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  // The factory only accepts passes from its own signer: a pass from any other key would just fail on-chain.
  if (!state || !state.passSigner || state.passSigner.toLowerCase() !== passSignerAddress()?.toLowerCase())
    return fail("CONFLICT");

  const pass = await signPass(secret, {
    kind,
    chainId: chain.evmChainId,
    factory,
    wallet,
    fee: proFee(BigInt(state.fee)),
  });
  return ok(
    { fee: pass.fee, nonce: pass.nonce, expiry: pass.expiry, signature: pass.signature, standardFee: state.fee },
    { sources: [] },
  );
}
