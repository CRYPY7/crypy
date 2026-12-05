import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { type DeployerInfo, type Receipt, creationReceipt, firstBlockWith } from "@/lib/security/deployer";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyProvider, getEvmClient, oldStateClient } from "./providers";

/**
 * Who created a contract (F-069), at no paid cost: the creation block by halving the range with eth_getCode at past
 * blocks (a node that keeps old state), the creating transaction from that block's receipts, and other contracts the
 * same wallet created from Alchemy's Transfers API (its first 100 outgoing transactions; creations have no recipient).
 */
const OTHERS_READ = 100;
const OTHERS_SHOWN = 10;

function isReceipt(r: unknown): r is Receipt {
  if (!r || typeof r !== "object") return false;
  const x = r as Record<string, unknown>;
  return (
    typeof x.transactionHash === "string" &&
    /^0x[0-9a-fA-F]{64}$/.test(x.transactionHash) &&
    typeof x.from === "string" &&
    /^0x[0-9a-fA-F]{40}$/.test(x.from) &&
    (x.to === null || (typeof x.to === "string" && /^0x[0-9a-fA-F]{40}$/.test(x.to))) &&
    (x.contractAddress === null ||
      x.contractAddress === undefined ||
      (typeof x.contractAddress === "string" && /^0x[0-9a-fA-F]{40}$/.test(x.contractAddress))) &&
    Array.isArray(x.logs)
  );
}

/** Raw receipts → typed ones; anything malformed is dropped. Exported for tests. */
export function parseReceipts(raw: unknown): Receipt[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isReceipt).map((r) => ({
    transactionHash: r.transactionHash,
    from: r.from,
    to: r.to ?? null,
    contractAddress: r.contractAddress ?? null,
    logs: r.logs.filter(
      (l): l is { address: string } => !!l && typeof (l as { address?: unknown }).address === "string",
    ),
  }));
}

/** Alchemy transfers → the hashes of contract creations (no recipient). Exported for tests. */
export function creationHashes(transfers: unknown[]): { hash: string; block: number }[] {
  const out: { hash: string; block: number }[] = [];
  for (const t of transfers) {
    if (!t || typeof t !== "object") continue;
    const r = t as { to?: unknown; hash?: unknown; blockNum?: unknown };
    if (r.to !== null && r.to !== "" && r.to !== undefined) continue;
    if (typeof r.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(r.hash)) continue;
    if (typeof r.blockNum !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(r.blockNum)) continue;
    out.push({ hash: r.hash.toLowerCase(), block: Number(BigInt(r.blockNum)) });
  }
  return out;
}

export async function getEvmDeployer(chain: ChainConfig, address: string): Promise<DeployerInfo> {
  const token = getAddress(address.toLowerCase());
  const base = {
    chain: chain.key,
    address: token.toLowerCase(),
    checkedAt: Date.now(),
    block: null,
    time: null,
    creator: null,
    tx: null,
    factory: null,
    others: null,
    othersMore: false,
  };
  const client = getEvmClient(chain);
  const head = await client.getBlockNumber();
  const code = await client.getCode({ address: token });
  if (!code || code === "0x") return { ...base, status: "not-contract" };
  const old = await oldStateClient(chain).catch(() => null);
  if (!old) return { ...base, status: "no-archive" };

  const block = await firstBlockWith(async (b) => {
    const c = await old.getCode({ address: token, blockNumber: b });
    return !!c && c !== "0x";
  }, head);
  const [header, receipts] = await Promise.all([
    old.getBlock({ blockNumber: block }).catch(() => null),
    old
      .request({ method: "eth_getBlockReceipts", params: [`0x${block.toString(16)}`] } as never)
      .then(parseReceipts)
      .catch(() => [] as Receipt[]),
  ]);
  const found = creationReceipt(receipts, token);
  const info: DeployerInfo = {
    ...base,
    status: "found",
    block: Number(block),
    time: header ? Number(header.timestamp) : null,
    creator: found?.creator ?? null,
    tx: found?.tx ?? null,
    factory: found?.factory ?? null,
  };
  if (!found) return info;

  // Other contracts the same wallet created itself (Alchemy only).
  const provider = alchemyProvider(chain);
  if (!provider) return info;
  const page = await assetTransfersPage(provider, {
    fromBlock: "0x0",
    toBlock: "latest",
    order: "asc",
    category: ["external"],
    fromAddress: getAddress(found.creator),
    excludeZeroValue: false,
    maxCount: `0x${OTHERS_READ.toString(16)}`,
  }).catch(() => null);
  if (!page) return info;
  const creations = creationHashes(page.transfers).filter((c) => c.hash !== found.tx);
  const shown = creations.slice(0, OTHERS_SHOWN);
  const others = (
    await Promise.all(
      shown.map(async (c) => {
        const receipt = await old
          .request({ method: "eth_getTransactionReceipt", params: [c.hash] } as never)
          .then((r) => parseReceipts([r])[0] ?? null)
          .catch(() => null);
        const created = receipt?.contractAddress?.toLowerCase();
        return created && created !== token.toLowerCase() ? { address: created, block: c.block, tx: c.hash } : null;
      }),
    )
  ).filter((o): o is NonNullable<typeof o> => o !== null);
  return { ...info, others, othersMore: !!page.pageKey || creations.length > OTHERS_SHOWN };
}
