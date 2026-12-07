import { rateTransfers } from "@/lib/activity/evaluate";
import { DUST_USD, imitatedSymbol, looksAlike } from "@/lib/activity/suspicious";
import type { Transfer } from "@/lib/activity/types";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { type AddressRules, poisoningOn } from "@/lib/watchlist/rules";
import type { AlertDetails, AlertKind, AlertSeverity } from "./format";
import { type AlertTexts, englishAlerts } from "./texts";

/**
 * Which alerts the checker's findings produce, and their text (approved board 40). Pure: the checker supplies what it
 * read (transfers with prices, confirmed approvals, snapshots), this decides who is told what.
 *
 * Spam rules (address poisoning and fake tokens emit events that name any wallet):
 *  - received: never zero amounts, NFTs or tokens without a market price;
 *  - sent: a token without a market price, or an NFT, only when the watched wallet sent the transaction itself;
 *  - approvals: only ones the checker confirmed on-chain (see checker.ts).
 */

export interface WatchTarget {
  itemId: string;
  userId: string;
  label: string;
  /** Lower case. */
  address: string;
  rules: AddressRules;
  /** The watcher's language (English when not given). */
  texts?: AlertTexts;
}

export interface AlertDraft {
  userId: string;
  itemId: string | null;
  kind: AlertKind;
  severity: AlertSeverity;
  chain: string;
  title: string;
  details: AlertDetails;
  dedupeKey: string;
}

export interface ChainInfo {
  key: string;
  name: string;
  nativeSymbol: string;
}

/** A transfer the checker found, with what it knows about the token. */
export interface PricedMovement {
  /** null: found only as a coin balance change (no transaction known). */
  txHash: string | null;
  standard: "coin" | "erc20" | "nft";
  from: string;
  to: string;
  /** Raw amount (null for NFTs). */
  amount: bigint | null;
  decimals: number;
  symbol: string;
  /** USD value now; null without a reliable price. */
  usd: number | null;
  /** Who sent the transaction, when the checker looked it up. */
  txFrom: string | null;
  tokenId?: bigint | null;
  /** Token contract (lower case); null or missing for the coin. */
  token?: string | null;
}

const fmtUsd = (usd: number) =>
  usd >= 1 ? `$${Math.round(usd).toLocaleString("en-US")}` : usd >= 0.01 ? `$${usd.toFixed(2)}` : "< $0.01";

export function describeAmount(
  m: Pick<PricedMovement, "standard" | "amount" | "decimals" | "symbol" | "tokenId">,
  locale = "en-US",
) {
  if (m.standard === "nft")
    return `${m.symbol} NFT${m.tokenId != null ? ` #${m.tokenId.toString().slice(0, 12)}` : ""}`;
  return `${formatAmount((m.amount ?? 0n).toString(), m.decimals, locale === "en" ? "en-US" : locale)} ${m.symbol}`;
}

const textsOf = (t: { texts?: AlertTexts }) => t.texts ?? englishAlerts;

const nameOf = (t: WatchTarget) => t.label || shortenId(t.address);

/** Should this movement alert this wallet's owner? */
export function wantsMovement(m: PricedMovement, t: WatchTarget, direction: "out" | "in"): boolean {
  if (m.standard !== "nft" && (m.amount === null || m.amount === 0n)) return false;
  if (direction === "out") {
    const rule = t.rules.sent;
    if (!rule.on) return false;
    const genuine = m.standard === "coin" || m.usd !== null || m.txFrom === t.address;
    if (!genuine) return false;
    return rule.minUsd === null || (m.usd !== null && m.usd >= rule.minUsd);
  }
  const rule = t.rules.received;
  if (!rule.on || m.standard === "nft") return false;
  if (m.usd === null) return m.standard === "coin" && rule.minUsd === null;
  return rule.minUsd === null || m.usd >= rule.minUsd;
}

/** One alert per watched wallet per transaction (a swap's sent and received parts together). */
export function transferAlerts(
  chain: ChainInfo,
  movements: PricedMovement[],
  targets: Map<string, WatchTarget[]>,
  /** Names from CRYPY's own list of known contracts (never names read from the chain). */
  knownName: (address: string) => string | null = () => null,
): AlertDraft[] {
  const who = (address: string) => knownName(address) ?? shortenId(address);
  const drafts: AlertDraft[] = [];
  const groups = new Map<string, { target: WatchTarget; out: PricedMovement[]; in: PricedMovement[]; key: string }>();
  for (const m of movements) {
    for (const [direction, address] of [
      ["out", m.from],
      ["in", m.to],
    ] as const) {
      for (const target of targets.get(address) ?? []) {
        if (m.from === m.to && direction === "in") continue;
        if (!wantsMovement(m, target, direction)) continue;
        const key = `${target.itemId}|${m.txHash ?? `bal:${m.standard}:${m.symbol}`}`;
        const group = groups.get(key) ?? { target, out: [], in: [], key };
        group[direction].push(m);
        groups.set(key, group);
      }
    }
  }
  for (const g of groups.values()) {
    const name = nameOf(g.target);
    const { t, locale } = textsOf(g.target);
    const amountOf = (m: PricedMovement) => describeAmount(m, locale);
    const first = (g.out[0] ?? g.in[0])!;
    const hash = first.txHash;
    const what = (list: PricedMovement[]) =>
      list.length === 1 ? amountOf(list[0]!) : t("assets", { count: String(list.length) });
    const kind: AlertKind = g.out.length && g.in.length ? "moved" : g.out.length ? "sent" : "received";
    const title =
      kind === "moved"
        ? t("titleMoved", { name, out: what(g.out), in: what(g.in) })
        : kind === "sent"
          ? t("titleSent", { name, what: what(g.out) })
          : t("titleReceived", { name, what: what(g.in) });
    const line = (m: PricedMovement, dir: "out" | "in") => {
      const values = { amount: amountOf(m), who: who(dir === "out" ? m.to : m.from) };
      const key = dir === "out" ? "lineSent" : "lineReceived";
      return m.usd !== null ? t(`${key}Value`, { ...values, usd: fmtUsd(m.usd) }) : t(key, values);
    };
    const lines = [...g.out.slice(0, 5).map((m) => line(m, "out")), ...g.in.slice(0, 5).map((m) => line(m, "in"))];
    lines.push(
      hash
        ? t("chainTx", { chain: chain.name, hash: shortenId(hash, 6, 4) })
        : t("chainBalance", { chain: chain.name }),
    );
    const counterpart = kind === "received" ? who(first.from) : who(first.to);
    drafts.push({
      userId: g.target.userId,
      itemId: g.target.itemId,
      kind,
      severity: kind === "sent" ? "danger" : kind === "received" ? "good" : "info",
      chain: chain.key,
      title,
      details: {
        summary:
          kind === "received" ? `${counterpart} → ${name} · ${chain.name}` : `${name} → ${counterpart} · ${chain.name}`,
        lines,
        path: hash ? `/tx/${hash}?chain=${chain.key}` : `/address/${g.target.address}/activity?chains=${chain.key}`,
        muteItemId: g.target.itemId,
      },
      dedupeKey: hash
        ? `tx:${chain.key}:${hash}:${g.target.itemId}`
        : `bal:${chain.key}:${g.target.itemId}:${first.standard}:${first.amount}:${first.from}:${first.to}`,
    });
  }
  return drafts;
}

// ---- Address poisoning attempts (F-051) ----------------------------------------------------------------------------

/** Addresses each watched wallet really dealt with lately (lower case → last seen, ms), kept by the checker. */
export type PeerMemory = Map<string, Map<string, number>>;
/** How long a real counterparty is remembered, and how many per wallet. */
export const PEER_DAYS = 30;
export const MAX_PEERS = 200;

const isGenuine = (m: PricedMovement, chain: string) =>
  m.standard !== "nft" &&
  m.amount !== null &&
  m.amount > 0n &&
  (m.standard === "coin" || m.usd !== null) &&
  (m.usd === null || m.usd >= DUST_USD) &&
  !(m.standard === "erc20" && imitatedSymbol(chain, m.token ?? null, m.symbol));

/**
 * Remembers the real counterparties of watched wallets in these movements (before checking for look-alikes). Returns
 * the wallets that gained a contact they didn't have (the checker saves those).
 */
export function rememberPeers(
  memory: PeerMemory,
  chain: string,
  movements: PricedMovement[],
  watched: ReadonlySet<string>,
  now: number,
): Set<string> {
  const gained = new Set<string>();
  for (const m of movements) {
    if (!isGenuine(m, chain)) continue;
    for (const [me, other] of [
      [m.from, m.to],
      [m.to, m.from],
    ] as const) {
      if (!watched.has(me) || me === other) continue;
      const peers = memory.get(me) ?? new Map<string, number>();
      if (!peers.has(other)) gained.add(me);
      peers.set(other, now);
      for (const [peer, at] of peers) if (at < now - PEER_DAYS * 86_400_000) peers.delete(peer);
      while (peers.size > MAX_PEERS) peers.delete(peers.keys().next().value!);
      memory.set(me, peers);
    }
  }
  return gained;
}

/**
 * A wallet's real contacts from its saved Activity reading (seed after a restart, F-051 follow-up): counterparties of
 * transfers that are not spam, not suspicious, not zero or dust, within the last PEER_DAYS. Newest kept first.
 */
export function peersFromActivity(owner: string, transfers: Transfer[], now: number): Map<string, number> {
  const me = owner.toLowerCase();
  const since = now - PEER_DAYS * 86_400_000;
  const peers = new Map<string, number>();
  const rated = rateTransfers(me, transfers).sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
  for (const t of rated) {
    if (t.direction === "self" || t.spam || t.suspicion || t.time === null) continue;
    if (t.amount === null || /^0*$/.test(t.amount)) continue;
    if (t.valueNowUsd !== null && t.valueNowUsd < DUST_USD) continue;
    if (t.kind === "nft" && t.direction === "in") continue;
    const at = t.time * 1000;
    if (at < since) continue;
    const other = (t.direction === "in" ? t.from : t.to).toLowerCase();
    if (other === me || peers.has(other)) continue;
    peers.set(other, at);
    if (peers.size >= MAX_PEERS) break;
  }
  return peers;
}

/**
 * Poisoning attempts on watched wallets: a zero-value, dust or fake-token transfer that is not part of a real
 * operation of the wallet, from or to an address that looks like the wallet or one it really dealt with, or any
 * zero-value transfer "from" the wallet that it didn't send itself, or a fake copy of a well-known token received.
 * One alert per wallet, network and day (scammers send many), only where the person's poisoning choice is on.
 */
export function poisoningAlerts(
  chain: ChainInfo,
  movements: PricedMovement[],
  targets: Map<string, WatchTarget[]>,
  memory: PeerMemory,
  now: number,
): AlertDraft[] {
  const realTx = new Set<string>();
  for (const m of movements)
    if (m.txHash && isGenuine(m, chain.key)) for (const a of [m.from, m.to]) realTx.add(`${a}|${m.txHash}`);
  const found = new Map<string, { target: WatchTarget; reasons: string[]; hash: string | null }>();
  for (const m of movements) {
    if (m.standard === "nft") continue;
    const zero = m.amount === 0n;
    const fake = m.standard === "erc20" ? imitatedSymbol(chain.key, m.token ?? null, m.symbol) : null;
    const dust = m.amount !== null && m.amount > 0n && m.usd !== null && m.usd < DUST_USD;
    if (!zero && !dust && !fake) continue;
    for (const [me, other, direction] of [
      [m.from, m.to, "out"],
      [m.to, m.from, "in"],
    ] as const) {
      if (me === other) continue;
      for (const target of targets.get(me) ?? []) {
        if (!poisoningOn(target.rules)) continue;
        // The person's other watched wallets are theirs: moves between them are never an attempt.
        if ((targets.get(other) ?? []).some((t) => t.userId === target.userId)) continue;
        if (m.txHash && realTx.has(`${me}|${m.txHash}`)) continue;
        const imitated = looksAlike(other, me)
          ? me
          : ([...(memory.get(me)?.keys() ?? [])].find((peer) => looksAlike(other, peer)) ?? null);
        const { t } = textsOf(target);
        let reason: string | null = null;
        if (imitated)
          reason = t(zero ? "lookAlikeZero" : fake ? "lookAlikeFake" : "lookAlikeTiny", {
            other: shortenId(other, 12, 10),
            imitated: imitated === me ? t("thisWallet") : shortenId(imitated, 12, 10),
            fake: fake ?? "",
          });
        else if (direction === "in" && fake)
          reason = t("fakeReceived", { fake, symbol: m.symbol, other: shortenId(other) });
        else if (zero && direction === "out" && m.txFrom !== null && m.txFrom !== me)
          reason = t("zeroMovedOut", { symbol: m.symbol, other: shortenId(other) });
        else if (zero && direction === "in") reason = t("zeroReceived", { symbol: m.symbol, other: shortenId(other) });
        if (!reason) continue;
        const key = target.itemId;
        const entry = found.get(key) ?? { target, reasons: [], hash: m.txHash };
        if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
        found.set(key, entry);
      }
    }
  }
  const day = new Date(now).toISOString().slice(0, 10);
  return [...found.values()].map(({ target, reasons, hash }) => {
    const name = nameOf(target);
    const { t } = textsOf(target);
    return {
      userId: target.userId,
      itemId: target.itemId,
      kind: "poisoning",
      severity: "warn",
      chain: chain.key,
      title: t("poisonTitle", { name }),
      details: {
        summary: t("poisonSummary", { chain: chain.name }),
        lines: [...reasons.slice(0, 3), t("poisonAdvice"), t("poisonNothingTaken")],
        path: hash ? `/tx/${hash}?chain=${chain.key}` : `/address/${target.address}/activity`,
        muteItemId: target.itemId,
      },
      dedupeKey: `poison:${chain.key}:${day}:${target.itemId}`,
    } satisfies AlertDraft;
  });
}

/** A new permission, already confirmed on-chain by the checker. */
export interface ConfirmedApproval {
  txHash: string;
  logIndex: number;
  owner: string;
  kind: "token" | "nft-all" | "permit2";
  symbol: string;
  decimals: number;
  amount: bigint | null;
  unlimited: boolean;
  spender: string;
  /** From CRYPY's own list of known contracts only. */
  spenderName: string | null;
  /** Permit2: unix seconds. */
  expiration: number | null;
}

export function approvalAlerts(
  chain: ChainInfo,
  approvals: ConfirmedApproval[],
  targets: Map<string, WatchTarget[]>,
): AlertDraft[] {
  const drafts: AlertDraft[] = [];
  for (const a of approvals) {
    for (const target of targets.get(a.owner) ?? []) {
      if (!target.rules.approvals.on) continue;
      const name = nameOf(target);
      const { t, locale } = textsOf(target);
      const spender = a.spenderName ?? shortenId(a.spender);
      const what =
        a.kind === "nft-all"
          ? t("approvalAllNfts", { symbol: a.symbol })
          : a.unlimited
            ? t("approvalUnlimited", { symbol: a.symbol })
            : t("approvalAmount", {
                amount: formatAmount((a.amount ?? 0n).toString(), a.decimals, locale === "en" ? "en-US" : locale),
                symbol: a.symbol,
              });
      const lines = [t("approvalCanMove", { spender, what, chain: chain.name })];
      if (a.kind === "permit2")
        lines.push(
          a.expiration
            ? t("approvalPermit2Until", { date: new Date(a.expiration * 1000).toISOString().slice(0, 10) })
            : t("approvalPermit2"),
        );
      if (!a.spenderName) lines.push(t("approvalSpender", { address: a.spender }));
      lines.push(t("approvalRevoke"));
      drafts.push({
        userId: target.userId,
        itemId: target.itemId,
        kind: "approval",
        severity: "warn",
        chain: chain.key,
        title: t("approvalTitle", { name, what }),
        details: {
          summary: `${name} → ${spender} · ${chain.name}`,
          lines,
          path: `/address/${a.owner}/approvals?chains=${chain.key}`,
          muteItemId: target.itemId,
        },
        dedupeKey: `appr:${chain.key}:${a.txHash}:${a.logIndex}:${target.itemId}`,
      });
    }
  }
  return drafts;
}

// ---- Hourly checks ----------------------------------------------------------------------------------------------

export interface ValuePoint {
  at: number;
  usd: number;
}

/** Keeps about two days of hourly values. */
export function addValuePoint(points: ValuePoint[], point: ValuePoint): ValuePoint[] {
  return [...points.filter((p) => p.at > point.at - 50 * 3_600_000 && p.at < point.at), point];
}

/** The fall over about a day (the value 23–26 hours ago vs now), when it is at least `percent`. */
export function valueDrop(
  points: ValuePoint[],
  now: number,
  percent: number,
): { before: number; after: number; fall: number } | null {
  const current = points.at(-1);
  if (!current) return null;
  const candidates = points.filter((p) => p.at <= now - 23 * 3_600_000 && p.at >= now - 26 * 3_600_000);
  const before = candidates.sort(
    (a, b) => Math.abs(a.at - (now - 86_400_000)) - Math.abs(b.at - (now - 86_400_000)),
  )[0];
  if (!before || before.usd < 10) return null;
  const fall = (before.usd - current.usd) / before.usd;
  return fall >= percent / 100 ? { before: before.usd, after: current.usd, fall } : null;
}

export function valueDropAlert(
  target: WatchTarget,
  drop: { before: number; after: number; fall: number },
  now: number,
): AlertDraft {
  const name = nameOf(target);
  const { t } = textsOf(target);
  const pct = String(Math.round(drop.fall * 100));
  return {
    userId: target.userId,
    itemId: target.itemId,
    kind: "value-drop",
    severity: "warn",
    chain: "",
    title: t("dropTitle", { name, pct }),
    details: {
      summary: t("dropSummary", { before: fmtUsd(drop.before), after: fmtUsd(drop.after) }),
      lines: [t("dropLine", { before: fmtUsd(drop.before), after: fmtUsd(drop.after) }), t("dropNote")],
      path: `/address/${target.address}`,
      muteItemId: target.itemId,
    },
    dedupeKey: `drop:${new Date(now).toISOString().slice(0, 10)}:${target.itemId}`,
  };
}

/** What the token checks found last time, to tell what changed. */
export interface SecuritySnapshot {
  level: "serious" | "risks" | "warnings" | "none-found";
  trade: string;
  buyTax: number | null;
  sellTax: number | null;
  transferTax: number | null;
  /** Ids of critical and high risks. */
  risks: string[];
}

export interface LiquiditySnapshot {
  totalUsd: number;
  /** Burned or locked for more than 30 days (0–1). */
  protectedShare: number;
  /** In the owner's or wallets' hands (0–1). */
  removableShare: number;
  nextUnlock: { at: number; share: number } | null;
}

const LEVEL_ORDER = ["none-found", "warnings", "risks", "serious"] as const;
const LEVEL_KEY: Record<SecuritySnapshot["level"], string> = {
  serious: "levelSerious",
  risks: "levelRisks",
  warnings: "levelWarnings",
  "none-found": "levelNoneFound",
};
const pctText = (x: number) => `${Math.round(x * 100)}%`;

/** Plain-language changes from `before` to `after`; empty when nothing worth an alert changed. */
export function securityChanges(
  before: SecuritySnapshot,
  after: SecuritySnapshot,
  riskTitle: (id: string) => string,
  texts: AlertTexts = englishAlerts,
): string[] {
  const { t } = texts;
  const changes: string[] = [];
  const failing: Record<string, string> = {
    "sell-failed": "tradeSellFailed",
    "buy-failed": "tradeBuyFailed",
    "buy-nothing": "tradeBuyNothing",
    "transfer-failed": "tradeTransferFailed",
  };
  if (after.trade !== before.trade && failing[after.trade]) changes.push(t(failing[after.trade]!));
  for (const [key, b, a] of [
    ["taxSell", before.sellTax, after.sellTax],
    ["taxBuy", before.buyTax, after.buyTax],
    ["taxTransfer", before.transferTax, after.transferTax],
  ] as const) {
    if (a !== null && b !== null && a - b >= 0.05) changes.push(t(key, { before: pctText(b), after: pctText(a) }));
  }
  for (const id of after.risks.filter((r) => !before.risks.includes(r)))
    changes.push(t("newRisk", { title: riskTitle(id) }));
  if (LEVEL_ORDER.indexOf(after.level) > LEVEL_ORDER.indexOf(before.level))
    changes.push(t("levelChanged", { before: t(LEVEL_KEY[before.level]), after: t(LEVEL_KEY[after.level]) }));
  return changes;
}

export function liquidityChanges(
  before: LiquiditySnapshot,
  after: LiquiditySnapshot,
  nowSec: number,
  texts: AlertTexts = englishAlerts,
): string[] {
  const { t } = texts;
  const changes: string[] = [];
  if (before.protectedShare - after.protectedShare >= 0.1)
    changes.push(t("protectedFell", { before: pctText(before.protectedShare), after: pctText(after.protectedShare) }));
  if (after.removableShare - before.removableShare >= 0.1)
    changes.push(t("removableRose", { before: pctText(before.removableShare), after: pctText(after.removableShare) }));
  if (before.totalUsd > 0 && (before.totalUsd - after.totalUsd) / before.totalUsd >= 0.5)
    changes.push(t("liquidityFell", { before: fmtUsd(before.totalUsd), after: fmtUsd(after.totalUsd) }));
  const next = after.nextUnlock;
  if (
    next &&
    next.share >= 0.05 &&
    next.at - nowSec <= 7 * 86_400 &&
    (!before.nextUnlock || before.nextUnlock.at !== next.at || before.nextUnlock.at - nowSec > 7 * 86_400)
  )
    changes.push(
      t("unlockSoon", { share: pctText(next.share), date: new Date(next.at * 1000).toISOString().slice(0, 10) }),
    );
  return changes;
}

/** A watched token's total supply grew since the last hourly reading (F-064): new tokens were minted. */
export function mintAlert(
  item: { itemId: string; userId: string; label: string; chain: string; address: string; texts?: AlertTexts },
  chain: ChainInfo,
  token: { symbol: string; decimals: number },
  increase: bigint,
  supply: bigint,
): AlertDraft {
  const name = item.label || token.symbol || shortenId(item.address);
  const { t, locale } = textsOf(item);
  const amount = formatAmount(increase.toString(), token.decimals, locale, 2);
  const before = supply - increase;
  const share = before > 0n ? Number((increase * 10_000n) / before) / 100 : null;
  return {
    userId: item.userId,
    itemId: item.itemId,
    kind: "mint",
    severity: "warn",
    chain: chain.key,
    title: t("mintTitle", { name, amount, symbol: token.symbol }),
    details: {
      summary: t("mintSummary", { chain: chain.name }),
      lines: [
        share === null
          ? t("mintLine", { amount, symbol: token.symbol })
          : t("mintLineShare", { amount, symbol: token.symbol, share: String(share) }),
        t("mintNote"),
      ],
      path: `/token/${chain.key}/${item.address}`,
      muteItemId: item.itemId,
    },
    dedupeKey: `mint:${item.itemId}:${supply.toString()}`,
  };
}

export function tokenAlert(
  kind: "security" | "liquidity",
  item: { itemId: string; userId: string; label: string; chain: string; address: string; texts?: AlertTexts },
  chain: ChainInfo,
  symbol: string,
  changes: string[],
  now: number,
): AlertDraft {
  const name = item.label || symbol || shortenId(item.address);
  const { t } = textsOf(item);
  return {
    userId: item.userId,
    itemId: item.itemId,
    kind,
    severity: "danger",
    chain: chain.key,
    title: `${name}: ${changes[0]!.charAt(0).toLowerCase()}${changes[0]!.slice(1)}`,
    details: {
      summary: t(kind === "security" ? "securitySummary" : "liquiditySummary", { chain: chain.name }),
      lines: [...changes, t(kind === "security" ? "securityNote" : "liquidityNote")],
      path: `/token/${chain.key}/${item.address}`,
      muteItemId: item.itemId,
    },
    // One alert per change per hour at most (the hourly check), the same change not again the same day.
    dedupeKey: `${kind}:${item.itemId}:${new Date(now).toISOString().slice(0, 10)}:${changes.join("|").slice(0, 200)}`,
  };
}

/** Most large-transfer alerts per token per round (a burst of big moves is one story, not a flood of messages). */
export const MAX_LARGE_PER_ROUND = 5;

/**
 * Is this transfer at least `percent`% of the supply? Moves between two addresses only (mints and burns have their
 * own alert); compared in whole numbers, never floats.
 */
export function isLargeTransfer(
  m: { from: string; to: string; amount: bigint | null },
  supply: bigint,
  percent: number,
): boolean {
  const zero = "0x0000000000000000000000000000000000000000";
  if (m.amount === null || m.amount === 0n || supply <= 0n || m.from === zero || m.to === zero || m.from === m.to)
    return false;
  // percent has at most 2 decimals (0.01–10): amount / supply >= percent / 100  ⇔  amount * 10_000 >= supply * percent * 100.
  return m.amount * 10_000n >= supply * BigInt(Math.round(percent * 100));
}

/** F-126: a watched token moved in one large transfer (Pro). Names come from CRYPY's own lists, never guessed. */
export function largeTransferAlert(
  item: { itemId: string; userId: string; label: string; chain: string; address: string; texts?: AlertTexts },
  chain: ChainInfo,
  token: { symbol: string; decimals: number },
  m: { txHash: string; logIndex: number; from: string; to: string; amount: bigint },
  supply: bigint,
  labelOf: (address: string) => { name: string; exchange: boolean } | null,
): AlertDraft {
  const name = item.label || token.symbol || shortenId(item.address);
  const { t, locale } = textsOf(item);
  const amount = formatAmount(m.amount.toString(), token.decimals, locale, 2);
  const share = Number((m.amount * 1_000_000n) / supply) / 10_000;
  const who = (a: string) => {
    const known = labelOf(a);
    return known ? `${known.name} (${shortenId(a)})` : shortenId(a);
  };
  // A big move into an exchange wallet can come before a sale: shown as a warning, never as proof.
  const toExchange = labelOf(m.to)?.exchange === true;
  return {
    userId: item.userId,
    itemId: item.itemId,
    kind: "large-transfer",
    severity: toExchange ? "warn" : "info",
    chain: chain.key,
    title: t("largeTitle", { name, amount, symbol: token.symbol, share: String(share) }),
    details: {
      summary: t("largeSummary", { chain: chain.name }),
      lines: [t("largeLine", { from: who(m.from), to: who(m.to) }), t("largeNote")],
      path: `/tx/${m.txHash}?chain=${chain.key}`,
      muteItemId: item.itemId,
    },
    dedupeKey: `large:${item.itemId}:${m.txHash}:${m.logIndex}`,
  };
}
