/**
 * Protocol action names (F-034): "Swapped … on Uniswap v3", "Supplied … to Aave v3", "Bought an NFT on OpenSea".
 * Pure and deterministic. An app is named only from CRYPY's protocol registry (`config/protocols.ts`) or a pool its
 * factory verified; amounts are the real token movements or the protocol's own events. Anything else stays unnamed.
 *
 * Evidence:
 *  - "event": the protocol's own event, emitted by a contract the registry lists (Aave Supply, Seaport OrderFulfilled),
 *    or a swap through a pool its factory verified;
 *  - "contract": a listed contract was called and the wallet's token movements match the action.
 */
import { getChainByEvmId } from "@/config/chains";
import { type ProtocolCategory, protocolContract } from "@/config/protocols";
import type { TxDetails, TxLendingAction, TxOrderItem } from "@/lib/chains/types";
import { type AssetAmount, assetOf, lower, nativeAsset } from "./assets";

export type NamedKind = TxLendingAction | "swap" | "bridge" | "nft-buy" | "nft-sell";

export interface NamedAction {
  kind: NamedKind;
  protocol: string;
  category: ProtocolCategory;
  evidence: "event" | "contract";
  /** Lending and bridges: the amount. */
  amount?: AssetAmount;
  /** Swaps: what the wallet gave and got. */
  amountOut?: AssetAmount;
  amountIn?: AssetAmount;
  /** NFT trades: the first NFT, how many in total, and the price (first currency, with how many currencies). */
  nft?: AssetAmount;
  nftCount?: number;
  price?: AssetAmount;
  priceCurrencies?: number;
  /** Bridges: where the funds go, when the bridge's own event or its single destination says so. */
  bridge?: BridgeDestination;
  /** Receipt log indexes this action explains. */
  logs: number[];
}

export interface BridgeDestination {
  /** CRYPY chain key when it is a network CRYPY knows; null otherwise (then `chainId` says which). */
  chain: string | null;
  chainId: number | null;
  /** Recipient there (lower case); null when unknown or not an EVM address. */
  recipient: string | null;
  /** "event": the bridge's own deposit event; "contract": the bridge has only this destination. */
  source: "event" | "contract";
}

/** What the explainer already worked out, needed here (kept narrow so this module doesn't import interpret). */
export interface NamingInput {
  kind: string;
  amountOut?: AssetAmount;
  amountIn?: AssetAmount;
  /** Exchange of a pool its factory verified. */
  via?: string;
  /** The sender's net changes (sign −1 sent, +1 received). */
  changes: { asset: AssetAmount; sign: 1 | -1 }[];
}

const NFT = new Set(["erc721", "erc1155"]);

const chainKeyOf = (id: number) => getChainByEvmId(id)?.key;

/** Venus markets: the function called decides the action (Compound v2 style; standard selectors). */
const VENUS_CALLS: Record<string, { action: TxLendingAction; sign: 1 | -1 }> = {
  "0xa0712d68": { action: "supply", sign: -1 }, // mint(uint256)
  "0x1249c58b": { action: "supply", sign: -1 }, // mint() payable (vBNB)
  "0xdb006a75": { action: "withdraw", sign: 1 }, // redeem(uint256)
  "0x852a12e3": { action: "withdraw", sign: 1 }, // redeemUnderlying(uint256)
  "0xc5ebeaec": { action: "borrow", sign: 1 }, // borrow(uint256)
  "0x0e752702": { action: "repay", sign: -1 }, // repayBorrow(uint256)
  "0x4e4d9fea": { action: "repay", sign: -1 }, // repayBorrow() payable (vBNB)
};

function orderAsset(tx: TxDetails, item: TxOrderItem, nativeSymbol: string): AssetAmount {
  return item.kind === "native"
    ? nativeAsset(BigInt(item.amount), nativeSymbol)
    : assetOf(tx, item.token, item.kind, BigInt(item.amount), NFT.has(item.kind) ? item.tokenId : undefined);
}

/** Sums payments per currency (first one kept as the price, the count says how many currencies there were). */
function sumPayments(tx: TxDetails, items: TxOrderItem[], nativeSymbol: string) {
  const totals = new Map<string, { item: TxOrderItem; total: bigint }>();
  for (const item of items) {
    if (item.kind !== "native" && item.kind !== "erc20") continue;
    const entry = totals.get(item.token);
    if (entry) entry.total += BigInt(item.amount);
    else totals.set(item.token, { item, total: BigInt(item.amount) });
  }
  const first = [...totals.values()][0];
  return {
    price: first ? orderAsset(tx, { ...first.item, amount: first.total.toString() }, nativeSymbol) : undefined,
    currencies: totals.size,
  };
}

function seaportTrades(tx: TxDetails, nativeSymbol: string): NamedAction[] {
  const me = lower(tx.from);
  const orders = tx.protocolEvents.flatMap((e) =>
    e.type === "nft-order" && protocolContract(tx.chain, e.emitter)?.seaport ? [e] : [],
  );
  const buys: { nfts: TxOrderItem[]; payments: TxOrderItem[]; log: number; protocol: string }[] = [];
  const sells: typeof buys = [];
  for (const order of orders) {
    const protocol = protocolContract(tx.chain, order.emitter)!.protocol;
    const offeredNfts = order.offer.filter((i) => NFT.has(i.kind));
    const wantedNfts = order.consideration.filter((i) => NFT.has(i.kind));
    if (offeredNfts.length > 0 && wantedNfts.length === 0) {
      // A listing: the offerer sells, the recipient buys and pays the consideration (price + fees).
      const trade = { nfts: offeredNfts, payments: order.consideration, log: order.logIndex, protocol };
      if (lower(order.recipient) === me) buys.push(trade);
      else if (lower(order.offerer) === me) sells.push(trade);
    } else if (wantedNfts.length > 0 && offeredNfts.length === 0) {
      // An offer (bid): the offerer buys with what it offered, the recipient sells.
      const trade = { nfts: wantedNfts, payments: order.offer, log: order.logIndex, protocol };
      if (lower(order.offerer) === me) buys.push(trade);
      else if (lower(order.recipient) === me) sells.push(trade);
    }
  }
  const named: NamedAction[] = [];
  for (const [kind, trades] of [
    ["nft-buy", buys],
    ["nft-sell", sells],
  ] as const) {
    if (trades.length === 0) continue;
    const nfts = trades.flatMap((t) => t.nfts);
    const { price, currencies } = sumPayments(
      tx,
      trades.flatMap((t) => t.payments),
      nativeSymbol,
    );
    named.push({
      kind,
      protocol: trades[0]!.protocol,
      category: "nft-market",
      evidence: "event",
      nft: orderAsset(tx, nfts[0]!, nativeSymbol),
      nftCount: nfts.length,
      ...(price ? { price, priceCurrencies: currencies } : {}),
      logs: trades.map((t) => t.log),
    });
  }
  return named;
}

function lendingEvents(tx: TxDetails, nativeSymbol: string): NamedAction[] {
  const me = lower(tx.from);
  const called = protocolContract(tx.chain, tx.to);
  const viaGateway = called?.lending === "aave-v3-gateway";
  const out: NamedAction[] = [];
  for (const e of tx.protocolEvents) {
    if (e.type !== "lending") continue;
    const market = protocolContract(tx.chain, e.emitter);
    const fits =
      (e.family === "aave-v3" && market?.lending === "aave-v3") ||
      (e.family === "compound-v3" && market?.lending === "compound-v3");
    if (!market || !fits) continue;
    // Only the sender's own position (directly, or through the protocol's listed gateway).
    if (lower(e.account) !== me && lower(e.actor) !== me && !viaGateway) continue;
    const token = e.asset ?? market.underlying ?? null;
    if (!token) continue;
    // Through the ETH gateway the coin went in or came out, not the wrapped token.
    const coin =
      viaGateway &&
      ((e.action === "supply" || e.action === "repay"
        ? BigInt(tx.value) === BigInt(e.amount)
        : tx.transfers.every((t) => lower(t.token) !== lower(token) || lower(t.to) !== me)) ||
        false);
    out.push({
      kind: e.action,
      protocol: market.protocol,
      category: "lending",
      evidence: "event",
      amount: coin ? nativeAsset(BigInt(e.amount), nativeSymbol) : assetOf(tx, token, "erc20", BigInt(e.amount)),
      logs: [e.logIndex],
    });
  }
  return out;
}

/** Venus: a call to a listed market, confirmed by the wallet's matching token movement. */
function venusCall(tx: TxDetails, input: NamingInput): NamedAction | null {
  const market = protocolContract(tx.chain, tx.to);
  if (market?.lending !== "venus" || !market.underlying) return null;
  const rule = VENUS_CALLS[tx.input.preview.slice(0, 10).toLowerCase()];
  if (!rule) return null;
  const change = input.changes.find(
    (c) =>
      c.sign === rule.sign &&
      (market.underlying === "native" ? c.asset.token === "native" : lower(c.asset.token) === market.underlying),
  );
  if (!change) return null;
  return {
    kind: rule.action,
    protocol: market.protocol,
    category: "lending",
    evidence: "contract",
    amount: change.asset,
    logs: [],
  };
}

/**
 * Named actions for a successful transaction, strongest first. Empty when nothing can be named from evidence.
 */
export function namedActions(tx: TxDetails, input: NamingInput, nativeSymbol: string): NamedAction[] {
  if (tx.status !== "success" || !tx.to) return [];
  const named: NamedAction[] = [...seaportTrades(tx, nativeSymbol), ...lendingEvents(tx, nativeSymbol)];
  const called = protocolContract(tx.chain, tx.to);

  if (named.length === 0) {
    const venus = venusCall(tx, input);
    if (venus) named.push(venus);
  }

  // Other NFT markets (Blur): the listed market was called, an NFT arrived or left and payment went the other way.
  if (named.length === 0 && called?.category === "nft-market") {
    const nftIn = input.changes.filter((c) => c.sign > 0 && NFT.has(c.asset.standard));
    const nftOut = input.changes.filter((c) => c.sign < 0 && NFT.has(c.asset.standard));
    const payOut = input.changes.find((c) => c.sign < 0 && !NFT.has(c.asset.standard));
    const payIn = input.changes.find((c) => c.sign > 0 && !NFT.has(c.asset.standard));
    const trade =
      nftIn.length > 0 && nftOut.length === 0
        ? { kind: "nft-buy" as const, nfts: nftIn, pay: payOut }
        : nftOut.length > 0 && nftIn.length === 0
          ? { kind: "nft-sell" as const, nfts: nftOut, pay: payIn }
          : null;
    if (trade)
      named.push({
        kind: trade.kind,
        protocol: called.protocol,
        category: "nft-market",
        evidence: "contract",
        nft: trade.nfts[0]!.asset,
        nftCount: trade.nfts.length,
        ...(trade.pay ? { price: trade.pay.asset, priceCurrencies: 1 } : {}),
        logs: [],
      });
  }

  // Bridges: a listed bridge was called and the wallet's assets left. The destination comes from the bridge's own
  // deposit event (sent by this wallet, emitted by the listed bridge) or from a bridge that has one destination.
  // Whether the funds arrived isn't checked here.
  if (named.length === 0 && called?.category === "bridge") {
    const sent = input.changes.filter((c) => c.sign < 0);
    const main = sent.find((c) => c.asset.standard !== "native") ?? sent[0];
    if (main) {
      const deposit = called.bridgeEvents
        ? tx.protocolEvents.find(
            (e): e is Extract<typeof e, { type: "bridge-deposit" }> =>
              e.type === "bridge-deposit" &&
              e.family === called.bridgeEvents &&
              lower(e.emitter) === lower(tx.to) &&
              lower(e.sender) === lower(tx.from),
          )
        : undefined;
      const chainId = deposit?.destinationChainId ?? null;
      const chain = chainId !== null ? (chainKeyOf(chainId) ?? null) : (called.destination ?? null);
      const bridge: BridgeDestination | undefined =
        deposit && (chain || chainId !== null)
          ? { chain, chainId, recipient: deposit.recipient ? lower(deposit.recipient) : null, source: "event" }
          : called.destination
            ? { chain: called.destination, chainId: null, recipient: null, source: "contract" }
            : undefined;
      named.push({
        kind: "bridge",
        protocol: called.protocol,
        category: "bridge",
        evidence: deposit ? "event" : "contract",
        amount: main.asset,
        ...(bridge ? { bridge } : {}),
        logs: deposit ? [deposit.logIndex] : [],
      });
    }
  }

  // Swaps: an aggregator that was called names the trade; otherwise a factory-verified pool, then the listed router.
  if (named.length === 0 && input.kind === "swap" && input.amountIn && input.amountOut) {
    const aggregator = called?.category === "aggregator" ? called : null;
    const protocol = aggregator?.protocol ?? input.via ?? (called?.category === "dex" ? called.protocol : null);
    if (protocol)
      named.push({
        kind: "swap",
        protocol,
        category: aggregator ? "aggregator" : "dex",
        evidence: !aggregator && input.via ? "event" : "contract",
        amountOut: input.amountOut,
        amountIn: input.amountIn,
        logs: [],
      });
  }
  return named;
}
