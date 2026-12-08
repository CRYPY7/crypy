"use client";

import { Check, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey } from "@/config/token-creator";
import { formatAmount, shortenId } from "@/lib/format/amount";
import {
  DEADLINE_SECONDS,
  DEFAULT_SLIPPAGE_BPS,
  type PoolNow,
  decimalMark,
  groupMark,
  parseUnits,
  percentOf,
  significant,
  withdrawal,
} from "@/lib/liquidity/v2";
import { STABLE_PAIR_COINS, liquidityDexes } from "@/lib/token-creator/onchain";
import { cn } from "@/lib/utils";
import type { RemovalOrder, RemovalOutcome, RemovalPreview, RemovalState, RemovalStep } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill, inputClass } from "../shared/ui";
import { InfoTip } from "../token-creator/info-tip";
import type { LiquidityChain } from "./panel";
import { PoolPicker, Warning } from "./pool-picker";
import type { AddLiquidityStrings, RemoveLiquidityStrings } from "./strings";
import { type WaitIssue, WaitNotice, waitIssueOf } from "../shared/wait-notice";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const SHARES = [25, 50, 75] as const;
const SLIPPAGES = [50, 100, 200] as const;
/** v2 LP tokens always have 18 decimals. */
const LP_DECIMALS = 18;

function deadlineFromNow(): number {
  return Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;
}

type Load = { status: "idle" | "loading" } | { status: "done"; state: RemovalState } | { status: "error" };

/**
 * Remove liquidity inside CRYPY (TC-3 part 2): the person's wallet returns LP tokens to the exchange's own v2 router
 * (from the checked configuration), after an exact LP approval. The pool, the wallet's LP tokens and the LP it keeps in
 * CRYPY's lock are read from the network; the removal is tested with a read-only call before the wallet opens. CRYPY
 * takes no fee here and never holds the coins.
 */
export function RemoveLiquidityPanel({
  chains,
  initial,
  strings: s,
  add: a,
  locale,
  locksUrl,
  onChainChange,
}: {
  chains: readonly LiquidityChain[];
  initial: { chain: TcChainKey | null; token: string; dexId?: string; pair?: string } | null;
  strings: RemoveLiquidityStrings;
  /** Words shared with the add panel (network, exchange, errors…). */
  add: AddLiquidityStrings;
  locale: string;
  /** The wallet's locks page, where locked LP is withdrawn; null where the lock isn't offered. */
  locksUrl: string | null;
  /** Told when the person picks another network (the standalone page shows the test-network note from it). */
  onChainChange?: (key: TcChainKey) => void;
}) {
  const { state: wallet, actions, openWallet } = useWallet();
  const account = wallet.status === "connected" ? wallet.address : null;
  const [chainKey, setChainKey] = useState<TcChainKey>(
    chains.some((c) => c.key === initial?.chain) ? initial!.chain! : (chains[0]?.key ?? "bsc"),
  );
  const chain = chains.find((c) => c.key === chainKey) ?? chains[0];
  const [tokenText, setTokenText] = useState(initial?.token ?? "");
  const token = tokenText.trim();
  const validToken = ADDRESS.test(token);
  const dexes = chain ? liquidityDexes(chain.key) : [];
  const [ownDex, setOwnDex] = useState(initial?.dexId ?? "");
  const dex = dexes.find((d) => d.id === ownDex) ?? dexes[0];
  const stables = chain ? (STABLE_PAIR_COINS[chain.key] ?? []) : [];
  const [pairChoice, setPairChoice] = useState(initial?.pair ?? "native");
  const pair = pairChoice === "native" || stables.some((c) => c.address === pairChoice) ? pairChoice : "native";

  const [amountInput, setAmountInput] = useState("");
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [busy, setBusy] = useState<RemovalStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<RemovalOutcome, { status: "removed" }> | null>(null);
  const [retry, setRetry] = useState(0);
  const [waitIssue, setWaitIssue] = useState<WaitIssue | null>(null);
  // Switched on when the plain removal fails on the token's transfer: the router's fee-on-transfer form is then used.
  const [feeForm, setFeeForm] = useState<string>("");

  // ---- the pool, the wallet's LP tokens and its locked LP (read through the wallet's network; nothing signed) ----
  const stateKey =
    actions && chain && dex && validToken && account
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
    const request = JSON.parse(stateKey) as Parameters<typeof actions.removalState>[0];
    void actions.removalState(request).then(
      (state) => active && setLoad({ status: "done", state }),
      () => active && setLoad({ status: "error" }),
    );
    return () => {
      active = false;
    };
  }, [stateKey, actions]);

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
  const lpBalance = st?.lp ? BigInt(st.lp.balance) : null;
  const locked = st?.lp ? BigInt(st.lp.locked) : 0n;
  const lockedNow = st?.lp ? BigInt(st.lp.withdrawable) : 0n;
  const holding = lpBalance !== null && pool ? withdrawal(pool, lpBalance, 0) : null;

  const group = groupMark(locale);
  const typed = parseUnits(amountInput, LP_DECIMALS, group);
  const overBalance = typed !== null && lpBalance !== null && typed > lpBalance;
  const out = typed && pool && !overBalance ? withdrawal(pool, typed, slippage) : null;

  const rules = st?.rules ?? null;
  const notOpen = rules !== null && !rules.exempt && !rules.tradingOpen;
  const taxed = rules !== null && !rules.exempt && rules.sellTaxBps > 0;
  const orderKey = JSON.stringify({ chainId: chain?.evmChainId, dexId: dex?.id, token, pair });
  // The network's coin pool of a token with transfer rules uses the fee-on-transfer form from the start.
  const feeOnTransfer = pair === "native" && (rules !== null || feeForm === orderKey);

  const percent = (ppm: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 4 }).format(ppm / 1_000_000);
  const lpText = (raw: bigint) => formatAmount(String(raw), LP_DECIMALS, locale, 6);

  // ---- the exact order, and a read-only check of it (no signature) ----
  const orderBase: Omit<RemovalOrder, "deadline"> | null =
    account && chain && dex && st && out && typed
      ? {
          chainId: chain.evmChainId,
          dexId: dex.id,
          account,
          token,
          pair,
          liquidity: String(typed),
          tokenMin: String(out.tokenMin),
          pairMin: String(out.pairMin),
          feeOnTransfer,
        }
      : null;
  const previewKey = orderBase && actions && !result ? `${JSON.stringify(orderBase)}|${retry}` : "";
  const [preview, setPreview] = useState<{ key: string; result: RemovalPreview | null }>({ key: "", result: null });
  useEffect(() => {
    if (!previewKey || !actions) return;
    let active = true;
    const base = JSON.parse(previewKey.slice(0, previewKey.lastIndexOf("|"))) as Omit<RemovalOrder, "deadline">;
    const timer = setTimeout(() => {
      void actions.previewRemoveLiquidity({ ...base, deadline: deadlineFromNow() }).then((r) => {
        if (!active) return;
        // A token that takes a fee on transfers fails the plain coin removal: switch to the router's fee form.
        if (r.reason === "transfer-failed" && base.pair === "native" && !base.feeOnTransfer)
          setFeeForm(JSON.stringify({ chainId: base.chainId, dexId: base.dexId, token: base.token, pair: base.pair }));
        else setPreview({ key: previewKey, result: r });
      });
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [previewKey, actions]);
  const checked = preview.key === previewKey ? preview.result : null;

  const reasonText = (reason: string | null | undefined) =>
    (reason && (s.reasons[reason] ?? a.errors.reasons[reason])) || a.errors.failed;

  async function remove() {
    if (!actions || !orderBase) return;
    setError(null);
    setWaitIssue(null);
    setBusy("checking");
    const outcome = await actions.removeLiquidity({ ...orderBase, deadline: deadlineFromNow() }, setBusy);
    setBusy(null);
    if (outcome.status === "removed") {
      setResult(outcome);
      return;
    }
    if (outcome.status === "sent") {
      setError(a.errors.sent);
      return;
    }
    const issue = waitIssueOf(outcome);
    if (issue) {
      setWaitIssue(issue);
      setRetry((n) => n + 1);
      return;
    }
    setError(
      outcome.status === "rejected"
        ? a.errors.rejected
        : outcome.status === "wrong-account"
          ? a.errors.wrongAccount
          : outcome.status === "wrong-network"
            ? fill(a.errors.wrongNetwork, { network: chain?.name ?? "" })
            : outcome.status === "insufficient-funds"
              ? fill(a.errors.insufficientFunds, { symbol: chain?.nativeSymbol ?? "" })
              : outcome.status === "reverted"
                ? a.errors.reverted
                : reasonText(outcome.reason),
    );
    setRetry((n) => n + 1);
  }

  if (!chain) return null;

  if (result)
    return (
      <section
        data-testid="liquidity-removed"
        className="flex flex-col gap-3 rounded-xl border border-low/40 bg-low/8 p-4 text-sm"
      >
        <p className="flex items-center gap-2 font-semibold text-low">
          <Check aria-hidden="true" className="size-4" />
          {s.done.title}
        </p>
        <p className="text-muted-foreground">{s.done.text}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {result.token && result.pair && (
            <>
              <dt className="text-muted-foreground">{s.done.received}</dt>
              <dd className="technical text-end">
                {formatAmount(result.token, tokenDecimals, locale, 4)} {tokenSymbol} ·{" "}
                {formatAmount(result.pair, pairDecimals, locale, 6)} {pairSymbol}
                {taxed && <span className="block text-xs text-muted-foreground">{s.done.taxNote}</span>}
              </dd>
            </>
          )}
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
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setAmountInput("");
            setRetry((n) => n + 1);
          }}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "self-start")}
        >
          {s.done.again}
        </button>
      </section>
    );

  const statusText = busy ? s.status[busy] : null;
  const canRemove = orderBase !== null && busy === null && checked !== null && checked.reason === null;

  return (
    <div data-testid="remove-liquidity" className="flex flex-col gap-4 text-sm">
      <PoolPicker
        chains={chains}
        chain={chain}
        onChain={(key) => {
          setChainKey(key);
          onChainChange?.(key);
        }}
        tokenText={tokenText}
        onToken={setTokenText}
        showToken
        dexes={dexes}
        dexId={dex?.id}
        onDex={setOwnDex}
        stables={stables}
        pair={pair}
        onPair={setPairChoice}
        idPrefix="remove"
        s={a}
      />

      {!account ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3">
          <span className="text-muted-foreground">{s.connectText}</span>
          <button type="button" onClick={openWallet} className={buttonVariants({ size: "sm" })}>
            {a.connect}
          </button>
        </div>
      ) : !validToken ? null : load.status === "loading" || load.status === "idle" ? (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {a.loading}
        </p>
      ) : !st ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-critical/8 p-3">
          <span>
            {load.status === "done" && load.state.status === "not-a-token"
              ? a.notAToken
              : load.status === "done" && load.state.status === "unsupported"
                ? a.unsupported
                : a.unreachable}
          </span>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {a.retry}
          </button>
        </div>
      ) : !st.exists ? (
        <p className="rounded-lg bg-muted p-3 text-muted-foreground">
          {fill(s.noPool, { pair: `${tokenSymbol}/${pairSymbol}`, exchange: dex?.name ?? "" })}
        </p>
      ) : (
        <>
          <div data-testid="remove-position" className="rounded-lg bg-muted p-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-muted-foreground">{s.yourLp}</dt>
              <dd className="technical text-end">{lpBalance !== null ? lpText(lpBalance) : "—"}</dd>
              {holding && (
                <>
                  <dt className="text-muted-foreground">{s.share}</dt>
                  <dd className="text-end tabular-nums">{percent(holding.sharePpm)}</dd>
                  <dt className="text-muted-foreground">{s.worth}</dt>
                  <dd className="technical text-end">
                    {formatAmount(String(holding.token), tokenDecimals, locale, 4)} {tokenSymbol} ·{" "}
                    {formatAmount(String(holding.pair), pairDecimals, locale, 6)} {pairSymbol}
                  </dd>
                </>
              )}
            </dl>
            {lpBalance === 0n && <p className="mt-2 text-muted-foreground">{s.noLp}</p>}
          </div>

          {locked > 0n && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
              <Lock aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <p className="min-w-0 flex-1">
                {fill(s.locked, { amount: lpText(locked) })}
                {lockedNow > 0n && <> {fill(s.withdrawable, { amount: lpText(lockedNow) })}</>}
              </p>
              {locksUrl && (
                <Link href={locksUrl} prefetch={false} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {s.openLocks}
                </Link>
              )}
            </div>
          )}

          {lpBalance !== null && lpBalance > 0n && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="remove-amount" className="font-medium text-foreground">
                  {s.amount}
                  <InfoTip id="remove-help-amount" label={s.amount} text={s.amountInfo} moreInfo={a.moreInfo} />
                </label>
                <div className="relative">
                  <input
                    id="remove-amount"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0"
                    autoComplete="off"
                    dir="ltr"
                    aria-invalid={overBalance || (amountInput.trim() !== "" && typed === null)}
                    className={cn(inputClass, "technical pe-24 text-lg font-semibold")}
                  />
                  <span className="technical pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                    LP
                  </span>
                </div>
                {(overBalance || (amountInput.trim() !== "" && typed === null)) && (
                  <span className="text-xs text-critical">{s.amountInvalid}</span>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {[...SHARES, 100].map((share) => (
                    <button
                      key={share}
                      type="button"
                      onClick={() =>
                        setAmountInput(
                          significant(share === 100 ? lpBalance : percentOf(lpBalance, share), LP_DECIMALS, 40).replace(
                            ".",
                            decimalMark(locale),
                          ),
                        )
                      }
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      {share === 100 ? a.max : new Intl.NumberFormat(locale, { style: "percent" }).format(share / 100)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">
                  {a.slippage}
                  <InfoTip id="remove-help-slippage" label={a.slippage} text={a.slippageInfo} moreInfo={a.moreInfo} />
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
            </>
          )}

          {(notOpen || taxed || (feeOnTransfer && !taxed)) && (
            <ul className="flex flex-col gap-2">
              {notOpen && <Warning tone="critical">{s.warnings.notOpen}</Warning>}
              {taxed && <Warning tone="high">{fill(s.warnings.tax, { symbol: tokenSymbol })}</Warning>}
              {feeOnTransfer && !taxed && <Warning tone="high">{s.warnings.feeForm}</Warning>}
            </ul>
          )}

          {out && (
            <section
              aria-labelledby="remove-preview"
              data-testid="remove-preview"
              className="rounded-xl border border-border bg-background p-3"
            >
              <h4 id="remove-preview" className="mb-2 font-semibold text-foreground">
                {s.preview.title}
              </h4>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                <dt className="text-muted-foreground">{s.preview.receive}</dt>
                <dd className="technical text-end" data-testid="remove-receive">
                  {formatAmount(String(out.token), tokenDecimals, locale, 4)} {tokenSymbol} ·{" "}
                  {formatAmount(String(out.pair), pairDecimals, locale, 6)} {pairSymbol}
                </dd>
                <dt className="text-muted-foreground">{s.preview.minimums}</dt>
                <dd className="technical text-end">
                  {formatAmount(String(out.tokenMin), tokenDecimals, locale, 4)} {tokenSymbol} ·{" "}
                  {formatAmount(String(out.pairMin), pairDecimals, locale, 6)} {pairSymbol}
                </dd>
                <dt className="text-muted-foreground">{s.preview.share}</dt>
                <dd className="text-end tabular-nums">{percent(out.sharePpm)}</dd>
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
                {[
                  { id: "approve", label: s.steps.approve },
                  { id: "remove", label: fill(s.steps.remove, { exchange: dex?.name ?? "" }) },
                ].map((step, i) => {
                  const needs = step.id === "remove" || !checked || checked.approve;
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
                          {step.id === "remove" ? "" : needs ? s.steps.exact : s.steps.alreadyApproved}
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
                disabled={!canRemove}
                onClick={() => void remove()}
                data-testid="liquidity-remove"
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
          {waitIssue && !busy && (
            <WaitNotice
              issue={waitIssue}
              strings={a.wait}
              explorer={chain?.explorer ?? null}
              onCheck={() => {
                setWaitIssue(null);
                setRetry((n) => n + 1);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
