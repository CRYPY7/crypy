import "server-only";
import { type Hex, type PublicClient, erc20Abi } from "viem";
import { z } from "zod";
import type { NetworkKey, TronChainConfig } from "@/config/tron";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { parseTronAddress, tronFromHex, tronToEvmHex } from "@/lib/chains/tron-address";
import type {
  AddressLookup,
  BaseFamilyAdapter,
  ChainHead,
  ParsedAddress,
  TokenInfo,
  TxLookup,
  TxStatus,
} from "@/lib/chains/types";
import { getTronClient, tronWallet } from "./providers";

/**
 * The Tron family adapter (step 1, X-22): formats, explorer links and the search lookups. Contract reads go over
 * Tron's JSON-RPC with the 20-byte hex form of an address; account and transaction reads use Tron's own HTTP API.
 * Every answer is untrusted and checked here.
 */
const TX_ID = /^(?:0x)?[0-9a-fA-F]{64}$/;

/** Hex address as Tron's HTTP API writes it (41 + 20 bytes). */
const hexAddress = z.string().regex(/^41[0-9a-fA-F]{40}$/);

const accountAnswer = z.object({
  balance: z.number().int().nonnegative().optional(),
  create_time: z.number().optional(),
  type: z.string().optional(),
});

const txAnswer = z.object({
  txID: z.string().regex(/^[0-9a-f]{64}$/),
  ret: z.array(z.object({ contractRet: z.string().optional() })).optional(),
  raw_data: z.object({
    contract: z
      .array(
        z.object({
          type: z.string(),
          parameter: z.object({
            value: z
              .object({
                owner_address: hexAddress.optional(),
                to_address: hexAddress.optional(),
                contract_address: hexAddress.optional(),
              })
              .loose(),
          }),
        }),
      )
      .min(1),
  }),
});

const txInfoAnswer = z.object({ blockNumber: z.number().int().nonnegative().optional() });

const headAnswer = z.object({
  block_header: z.object({ raw_data: z.object({ number: z.number().int().nonnegative() }) }),
});

/** `{}` is how Tron's HTTP API says "not found". */
const isEmpty = (value: unknown) =>
  typeof value === "object" && value !== null && Object.keys(value as object).length === 0;

export async function readTronToken(client: PublicClient, address: string): Promise<TokenInfo | undefined> {
  const target = tronToEvmHex(address);
  const read = (functionName: "name" | "symbol" | "decimals" | "totalSupply") =>
    client
      .readContract({ address: target, abi: erc20Abi, functionName })
      .then((result) => ({ ok: true as const, result }))
      .catch(() => ({ ok: false as const }));
  const [name, symbol, decimals, totalSupply] = await Promise.all([
    read("name"),
    read("symbol"),
    read("decimals"),
    read("totalSupply"),
  ]);
  // A token must at least answer decimals, symbol and totalSupply (as on EVM).
  if (!decimals.ok || !symbol.ok || !totalSupply.ok) return undefined;
  const dec = Number(decimals.result);
  if (!Number.isInteger(dec) || dec < 0 || dec > 255) return undefined;
  return {
    name: sanitizeTokenText(name.ok ? name.result : "", 64),
    symbol: sanitizeTokenText(symbol.result, 32),
    decimals: dec,
    totalSupply: { raw: String(totalSupply.result), decimals: dec },
  };
}

/** Whether contract code sits at the address (eth_getCode over Tron's JSON-RPC). */
async function hasCode(client: PublicClient, address: string): Promise<boolean> {
  const code = await client.getCode({ address: tronToEvmHex(address) as Hex });
  return Boolean(code && code !== "0x");
}

function txStatus(ret: string | undefined, inBlock: boolean): TxStatus {
  if (!inBlock) return "pending";
  // Transfers carry no contractRet; a contract call says SUCCESS or why it stopped (REVERT, OUT_OF_ENERGY…).
  return ret === undefined || ret === "SUCCESS" ? "success" : "reverted";
}

export const tronAdapter: BaseFamilyAdapter<TronChainConfig> = {
  family: "tron",

  parseAddress(input: string): ParsedAddress | null {
    return parseTronAddress(input);
  },

  parseTxId(input: string): string | null {
    const value = input.trim();
    return TX_ID.test(value) ? value.replace(/^0x/i, "").toLowerCase() : null;
  },

  explorerUrl(chain, kind, id) {
    const path = kind === "tx" ? "transaction" : kind === "token" ? "token20" : "address";
    return `${chain.explorer.url}/#/${path}/${encodeURIComponent(id)}`;
  },

  async getHead(chain): Promise<ChainHead<NetworkKey>> {
    const started = Date.now();
    const head = headAnswer.parse(await tronWallet(chain, "/wallet/getnowblock", {}));
    return {
      chain: chain.key,
      blockNumber: String(head.block_header.raw_data.number),
      latencyMs: Date.now() - started,
    };
  },

  async lookupAddress(chain, address): Promise<AddressLookup<NetworkKey>> {
    const parsed = parseTronAddress(address);
    if (!parsed || parsed.checksumValid === false) throw new Error("not a Tron address");
    const client = getTronClient(chain);
    const [answer, code] = await Promise.all([
      tronWallet(chain, "/wallet/getaccount", { address: parsed.normalized, visible: true }),
      hasCode(client, parsed.normalized),
    ]);
    // An account that was never sent TRX or a token isn't "activated": Tron returns {}.
    const account = isEmpty(answer) ? null : accountAnswer.parse(answer);
    const nativeBalance = { raw: String(account?.balance ?? 0), decimals: chain.nativeDecimals };
    if (!code) return { chain: chain.key, kind: "account", hasActivity: account !== null, nativeBalance };
    const token = await readTronToken(client, parsed.normalized).catch(() => undefined);
    return token
      ? { chain: chain.key, kind: "token", hasActivity: true, token, nativeBalance }
      : { chain: chain.key, kind: "contract", hasActivity: true, nativeBalance };
  },

  async lookupTransaction(chain, hash): Promise<TxLookup<NetworkKey> | null> {
    const id = tronAdapter.parseTxId(hash);
    if (!id) return null;
    const [tx, info] = await Promise.all([
      tronWallet(chain, "/wallet/gettransactionbyid", { value: id }),
      tronWallet(chain, "/wallet/gettransactioninfobyid", { value: id }),
    ]);
    if (isEmpty(tx)) return null;
    const parsed = txAnswer.parse(tx);
    if (parsed.txID !== id) return null;
    const block = isEmpty(info) ? undefined : txInfoAnswer.parse(info).blockNumber;
    const value = parsed.raw_data.contract[0]!.parameter.value;
    const to = value.to_address ?? value.contract_address;
    return {
      chain: chain.key,
      hash: id,
      status: txStatus(parsed.ret?.[0]?.contractRet, block !== undefined),
      blockNumber: block === undefined ? null : String(block),
      from: value.owner_address ? tronFromHex(value.owner_address) : "",
      to: to ? tronFromHex(to) : null,
    };
  },
};
