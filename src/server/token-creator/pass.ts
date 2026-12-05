import "server-only";
import { randomBytes } from "node:crypto";
import { type Hex, getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { TokenKind } from "@/config/token-creator";
import { serverEnv } from "@/server/env";

/**
 * Pro discount passes for the Token Creator (and later the Token Lock). A pass is an EIP-712 message signed by
 * CRYPY's pass-signer key, which the factory checks on-chain: it names the wallet that may use it, the fee it pays,
 * a one-time number and an expiry (at most 10 minutes ahead, enforced by the contract). The user signs nothing for it.
 *
 * The key (TOKEN_CREATOR_PASS_SIGNER_KEY) never leaves the server and holds no money; it can only lower a fee to the
 * Pro price for one creation by one wallet.
 */

/** What a pass is for: a token kind's factory, or the Token and LP Lock. */
export type PassKind = TokenKind | "lock";

/** EIP-712 domain names, as the contracts set them (CrypyStandardTokenFactory, CrypyTaxTokenFactory, CrypyLock). */
export const PASS_DOMAIN_NAMES: Record<PassKind, string> = {
  standard: "CRYPY Standard Token Factory",
  tax: "CRYPY Tax Token Factory",
  lock: "CRYPY Lock",
};

export const PASS_TYPES = {
  DiscountPass: [
    { name: "wallet", type: "address" },
    { name: "fee", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "expiry", type: "uint256" },
  ],
} as const;

/** Passes live 8 minutes: under the contract's 10, leaving room for a node clock a little behind. */
export const PASS_LIFETIME_SECONDS = 8 * 60;

/** Pro price: half the standard fee (owner decision 2026-12-05), rounded down to the wei. */
export function proFee(fee: bigint): bigint {
  return fee / 2n;
}

export interface SignedPass {
  fee: string;
  nonce: string;
  expiry: string;
  signature: Hex;
  /** The signer's address (for the check against the factory's passSigner). */
  signer: `0x${string}`;
}

export async function signPass(
  key: Hex,
  input: { kind: PassKind; chainId: number; factory: string; wallet: string; fee: bigint; now?: number },
): Promise<SignedPass> {
  const account = privateKeyToAccount(key);
  const nonce = BigInt(`0x${randomBytes(32).toString("hex")}`);
  const expiry = BigInt(Math.floor((input.now ?? Date.now()) / 1000) + PASS_LIFETIME_SECONDS);
  const signature = await account.signTypedData({
    domain: {
      name: PASS_DOMAIN_NAMES[input.kind],
      version: "1",
      chainId: input.chainId,
      verifyingContract: getAddress(input.factory),
    },
    types: PASS_TYPES,
    primaryType: "DiscountPass",
    message: { wallet: getAddress(input.wallet), fee: input.fee, nonce, expiry },
  });
  return { fee: String(input.fee), nonce: String(nonce), expiry: String(expiry), signature, signer: account.address };
}

/** The configured signer's public address, or null when passes are off on this server. */
export function passSignerAddress(): `0x${string}` | null {
  const key = serverEnv.TOKEN_CREATOR_PASS_SIGNER_KEY;
  return key ? privateKeyToAccount(key as Hex).address : null;
}

export function passKey(): Hex | null {
  return (serverEnv.TOKEN_CREATOR_PASS_SIGNER_KEY as Hex | undefined) ?? null;
}
