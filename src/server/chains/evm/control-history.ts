import "server-only";
import { BaseError, type Hex, type PublicClient, getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import {
  type ControlChange,
  type ControlHistory,
  type ControlKind,
  type Reader,
  changePoints,
} from "@/lib/security/control-history";
import { getEvmClient, logsClient, oldStateClient } from "./providers";
import { PROXY_SLOTS } from "./security/bytecode";

/**
 * Owner and upgrade history of a contract (F-063), at no paid cost:
 *   - with a node that keeps old state (Alchemy free, or a free node that passed the probe): `owner()` / `getOwner()`
 *     and the EIP-1967 (or ZeppelinOS) implementation and admin slots are read at past blocks and each change is found by halving the
 *     range (lib/security/control-history.ts); the event and transaction are then read from that single block;
 *   - otherwise: only the events of the last RECENT_BLOCKS blocks (free nodes allow up to 10,000 per search).
 */
export const EVENTS = {
  OwnershipTransferred: "0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0",
  Upgraded: "0xbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b",
  AdminChanged: "0x7e644d79422f17c01e4894b5f4f588d331ebfa28653d42ae832dc59e38c9798f",
} as const;
const OWNER_SELECTORS = { owner: "0x8da5cb5b", getOwner: "0x893d20e8" } as const;
export const RECENT_BLOCKS = 5_000;
/** Tracing stops here (shown as partial): a slow archive node mustn't hold the page section for long. */
const TIME_LIMIT_MS = 25_000;

export interface RawLog {
  address: string;
  topics: string[];
  data: string;
  transactionHash: string;
  blockNumber: string;
}

const word = (hex: string | undefined, index = 0): string | null => {
  const body = (hex ?? "").replace(/^0x/, "");
  const part = body.slice(index * 64, index * 64 + 64);
  return part.length === 64 ? `0x${part.slice(24)}`.toLowerCase() : null;
};

/** A slot or return value holding an address; zero → null for proxy slots (unset). */
function slotValue(hex: string | undefined | null): string | null {
  const a = word(hex ?? undefined);
  return a && !/^0x0{40}$/.test(a) ? a : null;
}

function isRevert(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false;
  return Boolean(error.walk((e) => /revert/i.test((e as Error).message ?? "") || (e as { code?: number }).code === 3));
}

/** `owner()` or `getOwner()` at a block: the address (the zero address included), or null (no answer). */
export function ownerReader(client: PublicClient, address: `0x${string}`, selector: Hex): Reader {
  return async (block) => {
    try {
      const { data } = await client.call({ to: address, data: selector, blockNumber: block });
      return data && data.length >= 66 ? word(data) : null;
    } catch (error) {
      if (isRevert(error)) return null;
      throw error;
    }
  };
}

function slotReader(client: PublicClient, address: `0x${string}`, slot: Hex): Reader {
  return async (block) => slotValue(await client.getStorageAt({ address, slot, blockNumber: block }));
}

/** Upgraded(address): indexed in EIP-1967 proxies, in the data in older ZeppelinOS ones (e.g. USDC). */
/** OwnershipTransferred(previous, new): indexed in OpenZeppelin's Ownable, in the data in some older ones (e.g. USDC). */
const ownership = (l: RawLog) =>
  l.topics.length === 3
    ? { from: word(l.topics[1]), to: word(l.topics[2]) }
    : l.topics.length === 1 && word(l.data, 1) !== null
      ? { from: word(l.data, 0), to: word(l.data, 1) }
      : null;
const upgradedTo = (l: RawLog) =>
  l.topics.length === 2 ? word(l.topics[1]) : l.topics.length === 1 ? word(l.data) : null;

/** The event in `logs` that records this change, if any. Exported for tests. */
export function matchEvent(
  logs: RawLog[],
  kind: ControlKind,
  to: string | null,
): { tx: string; event: ControlChange["event"] } | null {
  const hit = logs.find((l) => {
    const topic = l.topics[0]?.toLowerCase();
    if (kind === "owner") return topic === EVENTS.OwnershipTransferred && ownership(l)?.to === to;
    if (kind === "implementation") return topic === EVENTS.Upgraded && upgradedTo(l) === to;
    return topic === EVENTS.AdminChanged && word(l.data, 1) === to;
  });
  if (!hit) return null;
  const event = kind === "owner" ? "OwnershipTransferred" : kind === "implementation" ? "Upgraded" : "AdminChanged";
  return { tx: hit.transactionHash.toLowerCase(), event };
}

/** Changes read from events alone (no archive node), newest first. Exported for tests. */
export function changesFromEvents(logs: RawLog[]): Omit<ControlChange, "time">[] {
  const out: Omit<ControlChange, "time">[] = [];
  for (const l of logs) {
    const topic = l.topics[0]?.toLowerCase();
    const block = Number(BigInt(l.blockNumber));
    const tx = l.transactionHash.toLowerCase();
    const owned = topic === EVENTS.OwnershipTransferred ? ownership(l) : null;
    if (owned)
      out.push({
        kind: "owner",
        block,
        from: owned.from,
        to: owned.to,
        tx,
        event: "OwnershipTransferred",
      });
    else if (topic === EVENTS.Upgraded && upgradedTo(l) !== null)
      out.push({
        kind: "implementation",
        block,
        from: null,
        fromUnknown: true,
        to: upgradedTo(l),
        tx,
        event: "Upgraded",
      });
    else if (topic === EVENTS.AdminChanged && l.topics.length === 1)
      out.push({
        kind: "admin",
        block,
        from: word(l.data, 0),
        to: word(l.data, 1),
        tx,
        event: "AdminChanged",
      });
  }
  return out.sort((a, b) => b.block - a.block);
}

async function logsAt(client: PublicClient, address: string, from: bigint, to: bigint): Promise<RawLog[]> {
  return (await client.request({
    method: "eth_getLogs",
    params: [
      {
        address: getAddress(address),
        fromBlock: `0x${from.toString(16)}`,
        toBlock: `0x${to.toString(16)}`,
        topics: [[EVENTS.OwnershipTransferred, EVENTS.Upgraded, EVENTS.AdminChanged]],
      },
    ],
  } as never)) as RawLog[];
}

async function blockTimes(client: PublicClient, blocks: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  await Promise.all(
    [...new Set(blocks)].map(async (b) => {
      const block = await client.getBlock({ blockNumber: BigInt(b) }).catch(() => null);
      if (block) out.set(b, Number(block.timestamp));
    }),
  );
  return out;
}

export async function getEvmControlHistory(chain: ChainConfig, address: string): Promise<ControlHistory> {
  const client = getEvmClient(chain);
  const token = getAddress(address.toLowerCase());
  const head = await client.getBlockNumber();
  // Current values, and which owner function the contract has.
  const slot = (s: Hex) => client.getStorageAt({ address: token, slot: s, blockNumber: head }).then(slotValue);
  const [ownerAnswer, getOwnerAnswer, impl1967, admin1967, implZos, adminZos] = await Promise.all([
    ownerReader(client, token, OWNER_SELECTORS.owner)(head),
    ownerReader(client, token, OWNER_SELECTORS.getOwner)(head),
    slot(PROXY_SLOTS.eip1967),
    slot(PROXY_SLOTS.admin),
    slot(PROXY_SLOTS.zeppelinos),
    slot(PROXY_SLOTS.zeppelinosAdmin),
  ]);
  const ownerSelector = ownerAnswer !== null ? OWNER_SELECTORS.owner : OWNER_SELECTORS.getOwner;
  // EIP-1967 slots, or the older ZeppelinOS ones (e.g. USDC) when those are the ones in use.
  const implSlot = impl1967 === null && implZos !== null ? PROXY_SLOTS.zeppelinos : PROXY_SLOTS.eip1967;
  const adminSlot = admin1967 === null && adminZos !== null ? PROXY_SLOTS.zeppelinosAdmin : PROXY_SLOTS.admin;
  const current: Record<ControlKind, string | null> = {
    owner: ownerAnswer ?? getOwnerAnswer,
    implementation: impl1967 ?? implZos,
    admin: admin1967 ?? adminZos,
  };
  const base = { chain: chain.key, address: token, block: Number(head), checkedAt: Date.now(), current };
  const kinds = (Object.keys(current) as ControlKind[]).filter((k) => current[k] !== null);
  if (kinds.length === 0) return { ...base, changes: [], coverage: "none" };

  const old = await oldStateClient(chain).catch(() => null);
  if (!old) {
    // Events of the last RECENT_BLOCKS blocks only.
    const from = head > BigInt(RECENT_BLOCKS) ? head - BigInt(RECENT_BLOCKS) : 0n;
    const logs = await logsAt(logsClient(chain), token, from, head);
    const found = changesFromEvents(logs);
    const times = await blockTimes(
      client,
      found.map((c) => c.block),
    );
    return {
      ...base,
      changes: found.map((c) => ({ ...c, time: times.get(c.block) ?? null })),
      coverage: "recent",
      recentBlocks: RECENT_BLOCKS,
    };
  }

  const readers: Record<ControlKind, Reader> = {
    owner: ownerReader(old, token, ownerSelector),
    implementation: slotReader(old, token, implSlot),
    admin: slotReader(old, token, adminSlot),
  };
  const deadline = Date.now() + TIME_LIMIT_MS;
  const traced = await Promise.all(
    kinds.map(async (kind) => {
      const { changes, complete } = await changePoints(readers[kind], head, current[kind], {
        stop: () => Date.now() > deadline,
      });
      return { kind, changes, complete };
    }),
  );
  const points = traced.flatMap((t) => t.changes.map((c) => ({ ...c, kind: t.kind })));
  // The event and transaction of each change, from that one block (any node limit allows one block).
  const logsByBlock = new Map<bigint, RawLog[]>();
  await Promise.all(
    [...new Set(points.map((p) => p.block))].map(async (b) => {
      logsByBlock.set(b, await logsAt(old, token, b, b).catch(() => []));
    }),
  );
  const times = await blockTimes(
    old,
    points.map((p) => Number(p.block)),
  );
  const changes: ControlChange[] = points
    .map((p) => {
      const ev = matchEvent(logsByBlock.get(p.block) ?? [], p.kind, p.to);
      return {
        kind: p.kind,
        block: Number(p.block),
        time: times.get(Number(p.block)) ?? null,
        from: p.from,
        to: p.to,
        tx: ev?.tx ?? null,
        event: ev?.event ?? null,
      };
    })
    .sort((a, b) => b.block - a.block);
  return { ...base, changes, coverage: traced.every((t) => t.complete) ? "full" : "partial" };
}
