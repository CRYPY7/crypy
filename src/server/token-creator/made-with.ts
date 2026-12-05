import "server-only";
import { maxUint256 } from "viem";
import { configuredFactories } from "@/config/token-creator";
import type { TemplateFacts } from "@/lib/security/types";
import { taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { matchesTemplate } from "@/lib/token-creator/onchain";
import { memoCache } from "@/server/memo";
import templates from "./templates.generated.json";
import { tcChain, tcClient } from "./networks";
import { findCreated } from "./store";

/**
 * The scanner's "Made with CRYPY Token Creator" line. Shown only when BOTH hold, each checked on-chain:
 *  1. a TokenCreated event from one of CRYPY's configured factories names this token (saved from the chain by
 *     reader.ts; never from a browser's word), and
 *  2. the token's runtime code is the template's, byte for byte apart from constructor-set immutable values.
 * It is a fact about the code, not an endorsement: the page wording says so, and every normal check still runs.
 */
export interface MadeWithCrypy {
  kind: "standard" | "tax";
  /** Capped supply (the owner could mint up to the cap) rather than fixed; read from the token. */
  capped: boolean;
  burnable: boolean;
  txHash: string;
}

const memo = memoCache<MadeWithCrypy | null>(2_000);

export function madeWithCrypy(chainKey: string, token: string): Promise<MadeWithCrypy | null> {
  const chain = tcChain(chainKey);
  // No factory on this chain: nothing to check, no request made.
  if (!chain || !configuredFactories().some((f) => f.chain === chain.key)) return Promise.resolve(null);
  return memo.remember(
    `${chain.key}|${token.toLowerCase()}`,
    async (life) => {
      const row = await findCreated(chain.key, token);
      if (!row) {
        life.set({ revalidate: 300 });
        return null;
      }
      const template = templates.templates[row.kind === "tax" ? "CRYPY_TAX_V1" : "CRYPY_STANDARD_V1"];
      const client = tcClient(chain);
      const address = row.token as `0x${string}`;
      const code = await client.getCode({ address });
      if (!code || !matchesTemplate(code, template)) {
        life.set({ revalidate: 3600 });
        return null;
      }
      const [cap, initial, burnable] = await client.multicall({
        contracts: [
          { address, abi: taxTokenAbi, functionName: "cap" },
          { address, abi: taxTokenAbi, functionName: "initialSupply" },
          { address, abi: taxTokenAbi, functionName: "burnable" },
        ],
        allowFailure: false,
      });
      // The code and these values never change (set once by the constructor).
      life.set({ revalidate: 86_400 });
      return { kind: row.kind as "standard" | "tax", capped: cap > initial, burnable, txHash: row.txHash };
    },
    300_000,
  );
}

/**
 * For the token scanner: a confirmed template's code limits and current settings (TemplateFacts), read from the
 * token. Null unless madeWithCrypy confirms the token (factory event AND template code), so lookalikes and every other
 * token keep the scanner's general findings. The settings can change (taxes go down, trading opens), so they are read
 * with each check; the confirmation itself is cached above.
 */
export async function crypyTemplateFacts(chainKey: string, token: string): Promise<TemplateFacts | null> {
  const made = await madeWithCrypy(chainKey, token);
  const chain = tcChain(chainKey);
  if (!made || !chain) return null;
  const client = tcClient(chain);
  const address = token as `0x${string}`;
  const read = (functionName: string) => ({ address, abi: taxTokenAbi, functionName }) as const;
  const [cap, totalMinted] = (await client.multicall({
    contracts: [read("cap"), read("totalMinted")] as never,
    allowFailure: false,
  })) as unknown[];
  const base = { kind: made.kind, cap: String(cap), totalMinted: String(totalMinted) };
  if (made.kind !== "tax") return { ...base, tax: null };
  const names = [
    "buyTaxBps",
    "sellTaxBps",
    "transferTaxBps",
    "MAX_BUY_TAX_BPS",
    "MAX_SELL_TAX_BPS",
    "MAX_TRANSFER_TAX_BPS",
    "maxTx",
    "maxWallet",
    "cooldown",
    "MAX_COOLDOWN",
    "tradingOpen",
    "autoOpenAt",
  ] as const;
  const r = (await client.multicall({
    contracts: names.map(read) as never,
    allowFailure: false,
  })) as unknown[];
  const v = Object.fromEntries(names.map((n, i) => [n, r[i]])) as Record<(typeof names)[number], unknown>;
  const noLimit = (x: unknown) => (BigInt(x as bigint) === maxUint256 ? null : String(x));
  return {
    ...base,
    tax: {
      buyBps: Number(v.buyTaxBps),
      sellBps: Number(v.sellTaxBps),
      transferBps: Number(v.transferTaxBps),
      maxBuyBps: Number(v.MAX_BUY_TAX_BPS),
      maxSellBps: Number(v.MAX_SELL_TAX_BPS),
      maxTransferBps: Number(v.MAX_TRANSFER_TAX_BPS),
      maxTx: noLimit(v.maxTx),
      maxWallet: noLimit(v.maxWallet),
      cooldown: Number(v.cooldown),
      maxCooldown: Number(v.MAX_COOLDOWN),
      tradingOpen: v.tradingOpen === true,
      autoOpenAt: Number(v.autoOpenAt),
    },
  };
}
