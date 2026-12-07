"use client";

import { AlertTriangle, Check, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatAmount, shortenId } from "@/lib/format/amount";
import {
  DEADLINE_SECONDS,
  DEFAULT_SLIPPAGE_BPS,
  type PoolNow,
  approxUnits,
  deposit,
  isNewPool,
  maxSpendable,
  decimalMark,
  groupMark,
  parseUnits,
  percentOf,
  quote,
  significant,
  unitPrice,
} from "@/lib/liquidity/v2";
import { STABLE_PAIR_COINS, liquidityDexes } from "@/lib/token-creator/onchain";
import type { TcChainKey } from "@/config/token-creator";
import { cn } from "@/lib/utils";
import type {
  LiquidityOrder,
  LiquidityOutcome,
  LiquidityPreview,
  LiquidityState,
  LiquidityStep,
} from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill, inputClass } from "../shared/ui";
import { InfoTip } from "../token-creator/info-tip";
import type { AddLiquidityStrings } from "./strings";

export interface LiquidityChain {
  key: TcChainKey;
  name: string;
  evmChainId: number;
  nativeSymbol: string;
  testnet: boolean;
  /** Explorer base for transaction links ("https://bscscan.com"), or null. */
  explorer: string | null;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const SHARES = [25, 50, 75] as const;
const SLIPPAGES = [50, 100, 200] as const;
/** Coin kept back for the network fee when "Max" is used on the network's coin. */
const GAS_RESERVE = 5n * 10n ** 15n;
/** Below this value (USD), a new pool is warned as very small: a few trades move its price a lot. */
const SMALL_POOL_USD = 1_000;

/** The order's deadline; called only from effects and handlers. */
function deadlineFromNow(): number {
  return Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;
}

type Load = { status: "idle" | "loading" } | { status: "done"; state: LiquidityState } | { status: "error" };

/**
 * Add liquidity inside CRYPY (TC-3): the person's wallet calls the exchange's own v2 router (from the checked
 * configuration), after exact approvals. Everything shown before signing is read from the network: the pool, its
 * reserves, the wallet's balances and the token's own trading rules; the deposit is tested with a read-only call first.
 * CRYPY takes no fee here and never holds the coins.
 */
export function AddLiquidityPanel({
  chains,
  fixed,
  dexId: dexFromParent,
  strings: s,
  locale,
  lockBase,
  onAdded,
  heading = true,
  nativeOnly = false,
  initial = null,
}: {
  chains: readonly LiquidityChain[];
  /** The result page's token (network and address fixed); the standalone page lets the person choose. */
  fixed: { chain: TcChainKey; token: string } | null;
  /** The exchange chosen on the result page; the standalone page shows its own choice. */
  dexId?: string;
  strings: AddLiquidityStrings;
  locale: string;
  /** The lock form, for "Lock this liquidity"; null where the lock isn't offered. */
  lockBase: string | null;
  onAdded?: () => void;
  heading?: boolean;
  /** Tax tokens on the result page: only the pool with the network's coin (the one the token marks). */
  nativeOnly?: boolean;
  /** The standalone page's starting network and token (from its link); both stay editable. */
  initial?: { chain: TcChainKey | null; token: string } | null;
}) {
  const { state: wallet, actions, openWallet } = useWallet();
  const account = wallet.status === "connected" ? wallet.address : null;
  const [chainKey, setChainKey] = useState<TcChainKey>(
    fixed?.chain ?? (chains.some((c) => c.key === initial?.chain) ? initial!.chain! : (chains[0]?.key ?? "bsc")),
  );
  const chain = chains.find((c) => c.key === chainKey) ?? chains[0];
  const [tokenText, setTokenText] = useState(fixed?.token ?? initial?.token ?? "");
  const token = (fixed?.token ?? tokenText).trim();
  const validToken = ADDRESS.test(token);
  const dexes = chain ? liquidityDexes(chain.key) : [];
  const [ownDex, setOwnDex] = useState("");
  const dex = dexes.find((d) => d.id === (dexFromParent ?? ownDex)) ?? dexes[0];
  const stables = chain && !nativeOnly ? (STABLE_PAIR_COINS[chain.key] ?? []) : [];
  const [pairChoice, setPairChoice] = useState("native");
  const pair = pairChoice === "native" || stables.some((c) => c.address === pairChoice) ? pairChoice : "native";

  const [tokenInput, setTokenInput] = useState("");
  const [pairInput, setPairInput] = useState("");
  const [edited, setEdited] = useState<"token" | "pair">("token");
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [busy, setBusy] = useState<LiquidityStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<LiquidityOutcome, { status: "added" }> | null>(null);
  const [retry, setRetry] = useState(0);

  // ---- the pool, balances and token rules (read in the browser through the wallet's network; nothing signed) ----
  const stateKey =
    actions && chain && dex && validToken
      ? JSON.stringify({ chainId: chain.evmChainId, dexId: dex.id, token, pair, account, retry })
      : "";
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [loadFor, setLoadFor] = useState("");
  if (stateKey !== loadFor) {
    setLoadFor(stateKey);
    setLoad(stateKey ? { status: "loading" } : { status: "idle" });
  }
  useEffect(() => {
    if (!stateKey || !actions) return;
    let active = true;
    const request = JSON.parse(stateKey) as Parameters<typeof actions.liquidityState>[0];
    void actions.liquidityState(request).then(
      (state) => active && setLoad({ status: "done", state }),
      () => active && setLoad({ status: "error" }),
    );
    return () => {
      active = false;
    };
  }, [stateKey, actions]);

  // ---- USD price of the pair coin (stablecoins count as $1; the network's coin from CRYPY's own price reads) ----
  const priceKey = chain && !chain.testnet && pair === "native" ? chain.key : "";
  const [coinUsd, setCoinUsd] = useState<{ key: string; usd: number | null }>({ key: "", usd: null });
  useEffect(() => {
    if (!priceKey) return;
    let active = true;
    void fetch(`/api/v1/batch-prices?chain=${priceKey}`)
      .then((r) => r.json() as Promise<{ ok: boolean; data?: { prices: Record<string, number> } }>)
      .then(
        (body) => active && setCoinUsd({ key: priceKey, usd: body.data?.prices.native ?? null }),
        () => active && setCoinUsd({ key: priceKey, usd: null }),
      );
    return () => {
      active = false;
    };
  }, [priceKey]);
  const pairUsd = pair !== "native" ? 1 : coinUsd.key === priceKey ? coinUsd.usd : null;

  const st = load.status === "done" && load.state.status === "ok" ? load.state : null;
  const tokenDecimals = st?.token?.decimals ?? 18;
  const pairDecimals = st?.pairCoin.decimals ?? 18;
  const tokenSymbol = st?.token?.symbol || "TOKEN";
  const pairSymbol = st?.pairCoin.symbol || (pair === "native" ? (chain?.nativeSymbol ?? "") : "");
  const pool: PoolNow | null = st
    ? {
        tokenReserve: BigInt(st.tokenReserve),
        pairReserve: BigInt(st.pairReserve),
        totalSupply: BigInt(st.totalSupply),
      }
    : null;
  const fresh = isNewPool(pool);

  // In an existing pool the other side follows the pool's ratio (as the router will use it).
  const group = groupMark(locale);
  const typedToken = parseUnits(tokenInput, tokenDecimals, group);
  const typedPair = parseUnits(pairInput, pairDecimals, group);
  let tokenRaw = typedToken;
  let pairRaw = typedPair;
  if (st && !fresh && pool) {
    if (edited === "token") pairRaw = typedToken ? quote(typedToken, pool.tokenReserve, pool.pairReserve) : null;
    else tokenRaw = typedPair ? quote(typedPair, pool.pairReserve, pool.tokenReserve) : null;
  }
  // Amounts written into the fields use the locale's decimal mark, so parseUnits reads them back the same way.
  const plain = (raw: bigint | null, decimals: number) =>
    raw ? significant(raw, decimals, 40).replace(".", decimalMark(locale)) : "";
  const tokenShown = !fresh && edited === "pair" ? plain(tokenRaw, tokenDecimals) : tokenInput;
  const pairShown = !fresh && edited === "token" ? plain(pairRaw, pairDecimals) : pairInput;

  const dep = st && tokenRaw && pairRaw ? deposit(pool, tokenRaw, pairRaw, fresh ? 0 : slippage) : null;
  const tokenBalance = st?.balances ? BigInt(st.balances.token) : null;
  const pairBalance = st?.balances ? BigInt(st.balances.pair) : null;
  const notEnough =
    dep !== null &&
    ((tokenBalance !== null && dep.token > tokenBalance) || (pairBalance !== null && dep.pair > pairBalance));

  // Token rules (CRYPY tax tokens and look-alikes): a wallet that isn't exempt can't add before trading opens, and a
  // marked pool takes the sell tax from what it sends.
  const rules = st?.rules ?? null;
  const blockedByRules = rules !== null && !rules.exempt && !rules.tradingOpen;
  const overMaxTx =
    rules !== null &&
    !rules.exempt &&
    rules.poolMarked &&
    BigInt(rules.maxTx) > 0n &&
    dep !== null &&
    dep.token > BigInt(rules.maxTx);
  const taxed = rules !== null && !rules.exempt && rules.poolMarked && rules.sellTaxBps > 0;

  const price = dep ? unitPrice(dep.token, tokenDecimals, dep.pair, pairDecimals) : null;
  const currentPrice =
    pool && !fresh ? unitPrice(pool.tokenReserve, tokenDecimals, pool.pairReserve, pairDecimals) : null;
  const pairValueUsd = dep && pairUsd !== null ? approxUnits(dep.pair, pairDecimals) * pairUsd : null;
  const priceUsd = price && pairUsd !== null ? Number(price) * pairUsd : null;
  const supplyUnits = st?.token ? approxUnits(BigInt(st.token.totalSupply), tokenDecimals) : null;
  const marketCapUsd = priceUsd !== null && supplyUnits !== null ? priceUsd * supplyUnits : null;
  const small = fresh && pairValueUsd !== null && pairValueUsd < SMALL_POOL_USD;

  const usd = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      maximumSignificantDigits: value < 1 ? 4 : 6,
    }).format(value);
  const percent = (ppm: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 4 }).format(ppm / 1_000_000);
  const number = (text: string) => {
    const n = Number(text);
    return Number.isFinite(n) ? new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(n) : text;
  };

  // ---- the exact order, and a read-only check of it (no signature) ----
  const orderBase: Omit<LiquidityOrder, "deadline"> | null =
    account && chain && dex && st && dep && !notEnough && !blockedByRules && !overMaxTx
      ? {
          chainId: chain.evmChainId,
          dexId: dex.id,
          account,
          token,
          pair,
          tokenAmount: String(dep.token),
          pairAmount: String(dep.pair),
          tokenMin: String(dep.tokenMin),
          pairMin: String(dep.pairMin),
        }
      : null;
  const previewKey = orderBase && actions && !result ? `${JSON.stringify(orderBase)}|${retry}` : "";
  const [preview, setPreview] = useState<{ key: string; result: LiquidityPreview | null }>({ key: "", result: null });
  useEffect(() => {
    if (!previewKey || !actions) return;
    let active = true;
    const base = JSON.parse(previewKey.slice(0, previewKey.lastIndexOf("|"))) as Omit<LiquidityOrder, "deadline">;
    const timer = setTimeout(() => {
      const order = { ...base, deadline: deadlineFromNow() };
      void actions.previewAddLiquidity(order).then((r) => active && setPreview({ key: previewKey, result: r }));
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [previewKey, actions]);
  const checked = preview.key === previewKey ? preview.result : null;

  const reasonText = (reason: string | null | undefined) => (reason && s.errors.reasons[reason]) || s.errors.failed;

  async function add() {
    if (!actions || !orderBase) return;
    setError(null);
    setBusy("checking");
    const order: LiquidityOrder = { ...orderBase, deadline: deadlineFromNow() };
    const outcome = await actions.addLiquidity(order, setBusy);
    setBusy(null);
    if (outcome.status === "added") {
      setResult(outcome);
      onAdded?.();
      return;
    }
    if (outcome.status === "sent") {
      setError(s.errors.sent);
      return;
    }
    setError(
      outcome.status === "rejected"
        ? s.errors.rejected
        : outcome.status === "wrong-account"
          ? s.errors.wrongAccount
          : outcome.status === "wrong-network"
            ? fill(s.errors.wrongNetwork, { network: chain?.name ?? "" })
            : outcome.status === "insufficient-funds"
              ? fill(s.errors.insufficientFunds, { symbol: chain?.nativeSymbol ?? "" })
              : outcome.status === "reverted"
                ? s.errors.reverted
                : reasonText(outcome.reason),
    );
    setRetry((n) => n + 1);
  }

  const maxFor = (side: "token" | "pair") => {
    const balance = side === "token" ? tokenBalance : pairBalance;
    if (balance === null) return null;
    return side === "pair" && pair === "native" ? maxSpendable(balance, GAS_RESERVE) : balance;
  };
  const setSide = (side: "token" | "pair", raw: bigint) => {
    setEdited(side);
    if (side === "token") setTokenInput(plain(raw, tokenDecimals));
    else setPairInput(plain(raw, pairDecimals));
  };

  if (!chain) return null;
  const lockUrl = result && lockBase ? `${lockBase}?chain=${chain.key}&token=${result.pool}` : null;

  if (result)
    return (
      <section
        data-testid="liquidity-added"
        className="flex flex-col gap-3 rounded-xl border border-low/40 bg-low/8 p-4 text-sm"
      >
        <p className="flex items-center gap-2 font-semibold text-low">
          <Check aria-hidden="true" className="size-4" />
          {s.done.title}
        </p>
        <p className="text-muted-foreground">{s.done.text}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {result.liquidity && (
            <>
              <dt className="text-muted-foreground">{s.done.lpReceived}</dt>
              <dd className="technical text-end">{formatAmount(result.liquidity, 18, locale, 6)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{s.done.pool}</dt>
          <dd className="technical text-end break-all" dir="ltr">
            {result.pool}
          </dd>
          <dt className="text-muted-foreground">{s.done.tx}</dt>
          <dd className="text-end">
            {chain.explorer ? (
              <a
                href={`${chain.explorer}/tx/${result.hash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="technical text-primary hover:underline"
                dir="ltr"
              >
                {shortenId(result.hash, 8, 6)}
              </a>
            ) : (
              <span className="technical">{shortenId(result.hash, 8, 6)}</span>
            )}
          </dd>
        </dl>
        {lockUrl && (
          <div className="flex flex-col gap-1">
            <Link href={lockUrl} prefetch={false} className={cn(buttonVariants({ size: "md" }), "self-start")}>
              <Lock aria-hidden="true" />
              {s.done.lock}
            </Link>
            <p className="text-xs text-muted-foreground">{s.done.lockText}</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setTokenInput("");
            setPairInput("");
            setRetry((n) => n + 1);
          }}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "self-start")}
        >
          {s.done.again}
        </button>
      </section>
    );

  const steps = [
    { id: "token", label: fill(s.steps.approve, { symbol: tokenSymbol }) },
    ...(pair === "native" ? [] : [{ id: "pair", label: fill(s.steps.approvePair, { symbol: pairSymbol }) }]),
    { id: "add", label: fill(s.steps.add, { exchange: dex?.name ?? "" }) },
  ];
  const statusText = busy ? fill(s.status[busy], { symbol: busy === "approvePair" ? pairSymbol : tokenSymbol }) : null;
  const canAdd = orderBase !== null && busy === null && checked !== null && checked.reason === null;

  return (
    <div data-testid="add-liquidity" className="flex flex-col gap-4 text-sm">
      {heading && (
        <div>
          <h3 className="font-semibold text-foreground">{s.title}</h3>
          <p className="text-muted-foreground">{s.intro}</p>
        </div>
      )}

      {!fixed && (
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{s.network}</span>
            <select
              value={chain.key}
              onChange={(e) => setChainKey(e.target.value as TcChainKey)}
              className={inputClass}
            >
              {chains.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{s.tokenLabel}</span>
            <input
              value={tokenText}
              onChange={(e) => setTokenText(e.target.value)}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              aria-invalid={tokenText.trim() !== "" && !validToken}
              data-testid="liquidity-token"
              className={cn(inputClass, "technical")}
            />
            <span className="text-xs text-muted-foreground">
              {tokenText.trim() !== "" && !validToken ? s.tokenInvalid : s.tokenHint}
            </span>
          </label>
        </div>
      )}

      {dexFromParent === undefined && dexes.length > 1 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 font-medium text-foreground">
            {s.exchange}
            <InfoTip id="al-help-dex" label={s.exchange} text={s.exchangeInfo} moreInfo={s.moreInfo} />
          </legend>
          <div className="flex flex-wrap gap-2">
            {dexes.map((d) => (
              <label
                key={d.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2",
                  dex?.id === d.id ? "border-primary bg-primary/8" : "border-border hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name="liquidity-dex"
                  checked={dex?.id === d.id}
                  onChange={() => setOwnDex(d.id)}
                  className="size-4"
                />
                {d.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {stables.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 font-medium text-foreground">
            {s.pairWith}
            <InfoTip id="al-help-pair" label={s.pairWith} text={s.pairInfo} moreInfo={s.moreInfo} />
          </legend>
          <div className="flex w-fit flex-wrap rounded-lg border border-border p-1">
            {[
              { id: "native", label: chain.nativeSymbol },
              ...stables.map((c) => ({ id: c.address, label: c.symbol })),
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={pair === option.id}
                onClick={() => setPairChoice(option.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium",
                  pair === option.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {!account ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3">
          <span className="text-muted-foreground">{s.connectText}</span>
          <button type="button" onClick={openWallet} className={buttonVariants({ size: "sm" })}>
            {s.connect}
          </button>
        </div>
      ) : !validToken ? null : load.status === "loading" || load.status === "idle" ? (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {s.loading}
        </p>
      ) : !st ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-critical/8 p-3">
          <span>
            {load.status === "done" && load.state.status === "not-a-token"
              ? s.notAToken
              : load.status === "done" && load.state.status === "unsupported"
                ? s.unsupported
                : s.unreachable}
          </span>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {s.retry}
          </button>
        </div>
      ) : (
        <>
          <div data-testid="liquidity-pool" className={cn("rounded-lg p-3", fresh ? "bg-primary/8" : "bg-muted")}>
            <p className="font-semibold text-foreground">{fresh ? s.newPool : s.existingPool}</p>
            <p className="text-muted-foreground">
              {fresh
                ? fill(s.newPoolText, { pair: `${tokenSymbol}/${pairSymbol}`, exchange: dex?.name ?? "" })
                : fill(s.existingPoolText, {
                    price: currentPrice ? number(currentPrice) : "—",
                    token: tokenSymbol,
                    coin: pairSymbol,
                  })}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <AmountField
              id="liquidity-amount-token"
              label={fill(s.amountToken, { symbol: tokenSymbol })}
              value={tokenShown}
              symbol={tokenSymbol}
              balance={tokenBalance === null ? null : formatAmount(String(tokenBalance), tokenDecimals, locale, 4)}
              s={s}
              locale={locale}
              filled={!fresh && edited === "pair"}
              onChange={(v) => {
                setEdited("token");
                setTokenInput(v);
              }}
              onShare={(p) => {
                const max = maxFor("token");
                if (max !== null) setSide("token", p === 100 ? max : percentOf(max, p));
              }}
            />
            <AmountField
              id="liquidity-amount-pair"
              label={fill(s.amountPair, { symbol: pairSymbol })}
              value={pairShown}
              symbol={pairSymbol}
              balance={pairBalance === null ? null : formatAmount(String(pairBalance), pairDecimals, locale, 6)}
              s={s}
              locale={locale}
              filled={!fresh && edited === "token"}
              onChange={(v) => {
                setEdited("pair");
                setPairInput(v);
              }}
              onShare={(p) => {
                const max = maxFor("pair");
                if (max !== null) setSide("pair", p === 100 ? max : percentOf(max, p));
              }}
            />
          </div>

          {!fresh ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground">
                {s.slippage}
                <InfoTip id="al-help-slippage" label={s.slippage} text={s.slippageInfo} moreInfo={s.moreInfo} />
              </span>
              {SLIPPAGES.map((bps) => (
                <button
                  key={bps}
                  type="button"
                  aria-pressed={slippage === bps}
                  onClick={() => setSlippage(bps)}
                  className={cn(buttonVariants({ variant: slippage === bps ? "default" : "outline", size: "sm" }))}
                >
                  {new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(bps / 10_000)}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{s.slippageNew}</p>
          )}

          {(blockedByRules || overMaxTx || taxed || notEnough || (fresh && dep) || small) && (
            <ul className="flex flex-col gap-2">
              {blockedByRules && <Warning tone="critical">{s.warnings.notExempt}</Warning>}
              {overMaxTx && <Warning tone="critical">{s.warnings.maxTx}</Warning>}
              {notEnough && <Warning tone="critical">{s.warnings.notEnough}</Warning>}
              {taxed && rules && (
                <Warning tone="high">
                  {fill(s.warnings.tax, {
                    percent: new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
                      rules.sellTaxBps / 10_000,
                    ),
                  })}
                </Warning>
              )}
              {fresh && dep && <Warning tone="high">{s.warnings.setsPrice}</Warning>}
              {small && <Warning tone="high">{s.warnings.small}</Warning>}
            </ul>
          )}

          {dep && (
            <section
              aria-labelledby="liquidity-preview"
              data-testid="liquidity-preview"
              className="rounded-xl border border-border bg-background p-3"
            >
              <h4 id="liquidity-preview" className="mb-2 font-semibold text-foreground">
                {s.preview.title}
              </h4>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                <dt className="text-muted-foreground">{fresh ? s.preview.startPrice : s.preview.currentPrice}</dt>
                <dd className="text-end" data-testid="liquidity-price">
                  <span className="technical" dir="ltr">
                    1 {tokenSymbol} = {price ? number(price) : "—"} {pairSymbol}
                  </span>
                  {priceUsd !== null && (
                    <span className="block text-xs text-muted-foreground">
                      {fill(s.preview.usd, { value: usd(priceUsd) })}
                    </span>
                  )}
                </dd>
                {fresh && marketCapUsd !== null && (
                  <>
                    <dt className="text-muted-foreground">{s.preview.marketCap}</dt>
                    <dd className="text-end tabular-nums">{usd(marketCapUsd)}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">{s.preview.share}</dt>
                <dd className="text-end tabular-nums">{percent(dep.sharePpm)}</dd>
                <dt className="text-muted-foreground">{s.preview.lpTokens}</dt>
                <dd className="technical text-end">{formatAmount(String(dep.liquidity), 18, locale, 6)}</dd>
                {!fresh && (
                  <>
                    <dt className="text-muted-foreground">{s.preview.minimums}</dt>
                    <dd className="technical text-end">
                      {formatAmount(String(dep.tokenMin), tokenDecimals, locale, 4)} {tokenSymbol} ·{" "}
                      {formatAmount(String(dep.pairMin), pairDecimals, locale, 6)} {pairSymbol}
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">{s.preview.deadline}</dt>
                <dd className="text-end">{fill(s.preview.deadlineValue, { minutes: DEADLINE_SECONDS / 60 })}</dd>
                {checked?.gasCost && (
                  <>
                    <dt className="text-muted-foreground">{s.preview.gas}</dt>
                    <dd className="technical text-end">
                      {formatAmount(checked.gasCost, 18, locale, 6)} {chain.nativeSymbol}
                    </dd>
                  </>
                )}
              </dl>
              <p className="mt-2 text-xs text-low">{s.preview.noFee}</p>
            </section>
          )}

          {orderBase && (
            <div className="flex flex-col gap-2">
              <h4 className="font-medium text-foreground">{s.steps.title}</h4>
              <ol className="flex flex-col gap-1">
                {steps.map((step, i) => {
                  const needs =
                    step.id === "add" || !checked || checked.approvals.includes(step.id as "token" | "pair");
                  return (
                    <li key={step.id} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
                      >
                        {needs ? i + 1 : <Check className="size-3 text-low" />}
                      </span>
                      <span>
                        {step.label}
                        <span className="block text-xs text-muted-foreground">
                          {step.id === "add" ? "" : needs ? s.steps.exact : s.steps.alreadyApproved}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
              {checked?.reason && (
                <p role="alert" className="text-critical">
                  {reasonText(checked.reason)}
                </p>
              )}
              <button
                type="button"
                disabled={!canAdd}
                onClick={() => void add()}
                data-testid="liquidity-add"
                className={cn(buttonVariants({ size: "lg" }), "self-start font-semibold")}
              >
                {busy || (orderBase && !checked) ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                {statusText ?? s.button}
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-critical">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Warning({ tone, children }: { tone: "critical" | "high"; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        "flex items-start gap-2 rounded-lg p-3",
        tone === "critical" ? "bg-critical/8 text-critical" : "bg-high/10 text-high",
      )}
    >
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </li>
  );
}

function AmountField({
  id,
  label,
  value,
  symbol,
  balance,
  filled,
  onChange,
  onShare,
  s,
  locale,
}: {
  id: string;
  label: string;
  value: string;
  symbol: string;
  balance: string | null;
  filled: boolean;
  onChange: (value: string) => void;
  onShare: (percent: number) => void;
  s: AddLiquidityStrings;
  locale: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="flex flex-wrap justify-between gap-2 font-medium text-foreground">
        <span>{label}</span>
        {balance !== null && (
          <span className="text-xs font-normal text-muted-foreground">
            {s.balance} <span className="technical">{balance}</span>
          </span>
        )}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          autoComplete="off"
          dir="ltr"
          className={cn(inputClass, "technical pe-24 text-lg font-semibold")}
        />
        <span className="technical pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-muted-foreground">
          {symbol}
        </span>
      </div>
      {filled && <span className="text-xs text-muted-foreground">{s.autoFilled}</span>}
      <div className="flex flex-wrap gap-1.5">
        {SHARES.map((share) => (
          <button
            key={share}
            type="button"
            disabled={balance === null}
            onClick={() => onShare(share)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {new Intl.NumberFormat(locale, { style: "percent" }).format(share / 100)}
          </button>
        ))}
        <button
          type="button"
          disabled={balance === null}
          onClick={() => onShare(100)}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {s.max}
        </button>
      </div>
    </div>
  );
}
