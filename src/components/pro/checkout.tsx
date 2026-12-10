"use client";

import { Check, CircleCheck, KeyRound, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { CopyButton } from "@/components/entity/copy-button";
import { PRO_PRODUCT_EVENT, type ChoosableProduct } from "@/components/pro/plan-cards";
import { buttonVariants } from "@/components/ui/button-variants";
import { QUOTE_MINUTES } from "@/config/payments";
import { formatAmount } from "@/lib/format/amount";
import { refreshPlan } from "@/lib/plans/use-plan";
import { inputClass } from "@/modules/tools/shared/ui";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { SignInWait } from "@/components/wallet/sign-in-wait";
import { useSignIn } from "@/wallets/use-sign-in";

export interface CheckoutStrings {
  loading: string;
  signInTitle: string;
  signInText: string;
  signIn: string;
  connectAndSignIn: string;
  signingIn: string;
  /** {tier} */
  current: string;
  /** {date} */
  proUntil: string;
  /** {count} */
  credits: string;
  tiers: Record<"visitor" | "free" | "pro", string>;
  product: string;
  /** The two kinds of purchase: the plan, or one thing without a plan. */
  kinds: { plan: string; planHint: string; once: string; onceHint: string };
  summaryKind: string;
  summaryPlan: string;
  summaryOnce: string;
  productNames: Record<ChoosableProduct, string>;
  /** Under each product's name; filled in by the page ({perMonth}, {percent}, {wallets} already replaced). */
  productNotes: Record<ChoosableProduct, string>;
  network: string;
  coin: string;
  summaryTitle: string;
  seeUsage: string;
  summaryItem: string;
  total: string;
  summaryNote: string;
  trust: string[];
  copy: string;
  copied: string;
  sendExactly: string;
  stepSent: string;
  stepConfirming: string;
  stepCredited: string;
  getQuote: string;
  quoting: string;
  /** {amount}, {network} */
  quoteLine: string;
  /** {address} */
  quoteTo: string;
  /** {minutes} */
  quoteValid: string;
  quoteNote: string;
  pay: string;
  paying: string;
  waiting: string;
  /** {days}, {credits} */
  paidPro: string;
  paidCredits: string;
  paidStatement: string;
  /** {count} */
  statements: string;
  openStatement: string;
  /** {note} */
  paidPartly: string;
  /** {note} */
  failed: string;
  viewTx: string;
  newPurchase: string;
  history: string;
  noHistory: string;
  statuses: Record<"submitted" | "paid" | "failed", string>;
  /** Payment notes from the server, by code. */
  notes: Record<"not-found" | "reverted" | "wrong-sender" | "no-payment" | "short" | "late", string>;
  /** The wallet paid but its answer (the hash) never reached the page: the person pastes the hash. */
  lostHash: { text: string; label: string; submit: string; invalid: string };
  errors: Record<
    | "signIn"
    | "rejected"
    | "wrongAccount"
    | "wrongAccountAs"
    | "connectToPay"
    | "connectedNow"
    | "wrongNetwork"
    | "sendFailed"
    | "price"
    | "tooMany"
    | "used"
    | "unavailable"
    | "rateLimited",
    string
  >;
}

interface Option {
  chain: string;
  coin: string;
  symbol: string;
  chainName: string;
  explorer: string;
}

interface Plan {
  tier: "visitor" | "free" | "pro";
  signedIn: boolean;
  address: string | null;
  planUntil: string | null;
  scanCredits: number;
  statementCredits?: number;
}

interface Payment {
  id: string;
  product: string;
  chain: string;
  coin: string;
  token: string | null;
  to: string;
  payer: string;
  amountRaw: string;
  decimals: number;
  status: string;
  txHash: string | null;
  expiresAt: string;
  creditedDays: number | null;
  creditedScans: number | null;
  creditedStatements?: number | null;
  note: string | null;
  createdAt: string;
}

type ApiAnswer<T> = { ok: boolean; data?: T; error?: { code: string } };

async function call<T>(url: string, init?: RequestInit): Promise<ApiAnswer<T>> {
  try {
    const response = await fetch(url, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
    return (await response.json()) as ApiAnswer<T>;
  } catch {
    return { ok: false, error: { code: "UPSTREAM_UNAVAILABLE" } };
  }
}

/** What each kind of purchase offers, in order; the first is chosen when the kind is picked. */
const KINDS: Record<"plan" | "once", readonly ChoosableProduct[]> = {
  plan: ["pro-year", "pro-month"],
  once: ["statement", "scan-credits"],
};
const kindOf = (product: ChoosableProduct) => (KINDS.plan.includes(product) ? "plan" : "once");

const fill = (t: string, v: Record<string, string | number>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

/**
 * Buying Pro or scan credits (X-26): sign in with the wallet, choose a network and coin, get the exact amount, pay
 * from the same wallet, then wait while CRYPY checks the payment on-chain. Nothing is sent until "Pay" is pressed and
 * confirmed in the wallet.
 */
export function ProCheckout({
  strings: s,
  locale,
  treasury,
  options,
  prices,
}: {
  strings: CheckoutStrings;
  locale: string;
  treasury: string;
  options: Option[];
  prices: Record<ChoosableProduct, number>;
}) {
  const { state, openWallet, closeWallet, actions } = useWallet();
  const { run: runSignIn, cancel: cancelSignIn, strings: signWait } = useSignIn();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [history, setHistory] = useState<Payment[]>([]);
  const [product, setProduct] = useState<keyof typeof prices>("pro-year");
  const chains = [...new Map(options.map((o) => [o.chain, o.chainName])).entries()];
  const [chain, setChain] = useState(chains.find(([c]) => c === "bsc")?.[0] ?? chains[0]?.[0] ?? "bsc");
  const [coin, setCoin] = useState("usdt");
  const [quote, setQuote] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<"" | "sign" | "quote" | "pay">("");
  const [error, setError] = useState<string | null>(null);
  const pendingSignIn = useRef(false);
  const pendingPay = useRef(false);
  const [info, setInfo] = useState<string | null>(null);
  const [askHash, setAskHash] = useState(false);
  const [hashText, setHashText] = useState("");
  const connected = state.status === "connected" && !!state.address;
  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: cents % 100 ? 2 : 0,
      maximumFractionDigits: cents % 100 ? 2 : 0,
    }).format(cents / 100);

  // The price cards above pre-select a product (plan-cards.tsx).
  useEffect(() => {
    const choose = (event: Event) => {
      const detail = (event as CustomEvent<ChoosableProduct>).detail;
      if (detail in prices) {
        setProduct(detail);
        setQuote((q) => (q?.status === "submitted" ? q : null));
      }
    };
    window.addEventListener(PRO_PRODUCT_EVENT, choose);
    // Links from a tool open the checkout with their product chosen (?product=statement).
    const linked = new URLSearchParams(window.location.search).get("product");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (linked && linked in prices) setProduct(linked as ChoosableProduct);
    return () => window.removeEventListener(PRO_PRODUCT_EVENT, choose);
  }, [prices]);

  const noteText = (note: string | null) => (note && note in s.notes ? s.notes[note as keyof typeof s.notes] : "");

  const loadPlan = useCallback(async () => {
    // Other parts of the page read the plan once; let them read it fresh.
    refreshPlan();
    const answer = await call<Plan>("/api/v1/plan");
    if (answer.ok && answer.data) setPlan(answer.data);
    else setPlan({ tier: "visitor", signedIn: false, address: null, planUntil: null, scanCredits: 0 });
    if (answer.data?.signedIn) {
      const list = await call<{ payments: Payment[] }>("/api/v1/payments");
      if (list.ok && list.data) setHistory(list.data.payments);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set only after the request answers
    void loadPlan();
  }, [loadPlan]);

  // The clock for "valid for N more minutes", ticking while a quote is open.
  const [now, setNow] = useState(0);
  const quoteOpen = quote?.status === "quoted";
  useEffect(() => {
    if (!quoteOpen) return;
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [quoteOpen]);

  const signIn = useCallback(async () => {
    if (!actions) return;
    setBusy("sign");
    setError(null);
    const outcome = await runSignIn();
    setBusy("");
    if (outcome.status === "signed-in") await loadPlan();
    else if (outcome.status === "no-answer") setError(signWait?.noAnswer ?? s.errors.signIn);
    else if (outcome.status !== "cancelled") setError(s.errors.signIn);
  }, [actions, loadPlan, s, runSignIn, signWait]);

  useEffect(() => {
    if (pendingSignIn.current && connected && actions) {
      pendingSignIn.current = false;
      closeWallet();
      void signIn();
    }
  }, [connected, actions, signIn, closeWallet]);

  // Follow a reported payment until it is credited or fails.
  useEffect(() => {
    if (!quote || quote.status !== "submitted") return;
    const timer = setInterval(async () => {
      const answer = await call<Payment>(`/api/v1/payments/${quote.id}`);
      if (answer.ok && answer.data) {
        setQuote(answer.data);
        if (answer.data.status !== "submitted") void loadPlan();
      }
    }, 6_000);
    return () => clearInterval(timer);
  }, [quote, loadPlan]);

  const coins = options.filter((o) => o.chain === chain);
  const option = coins.find((o) => o.coin === coin) ?? coins[0];

  const getQuote = async () => {
    setBusy("quote");
    setError(null);
    const answer = await call<Payment>("/api/v1/payments", {
      method: "POST",
      body: JSON.stringify({ product, chain, coin: option?.coin }),
    });
    setBusy("");
    if (answer.ok && answer.data) {
      setNow(new Date(answer.data.createdAt).getTime());
      return setQuote(answer.data);
    }
    const code = answer.error?.code;
    setError(
      code === "UPSTREAM_UNAVAILABLE"
        ? s.errors.price
        : code === "CONFLICT"
          ? s.errors.tooMany
          : code === "RATE_LIMITED"
            ? s.errors.rateLimited
            : code === "UNAUTHORIZED"
              ? s.errors.signIn
              : s.errors.unavailable,
    );
  };

  const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
  const wrongAccountText = (connectedAs: string | null) =>
    connectedAs
      ? fill(s.errors.wrongAccountAs, { connected: short(connectedAs), signedIn: short(quote?.payer ?? "") })
      : fill(s.errors.connectToPay, { address: short(quote?.payer ?? "") });

  // "Pay" with no wallet connected opens the wallet window. Once connected, the person presses Pay again: connecting
  // never sends anything by itself.
  useEffect(() => {
    if (!pendingPay.current || !connected) return;
    pendingPay.current = false;
    closeWallet();
    const same = !!quote && state.address?.toLowerCase() === quote.payer.toLowerCase();
    setError(same ? null : wrongAccountText(state.address ?? null));
    setInfo(same ? s.errors.connectedNow : null);
    // Runs when the wallet connects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  const pay = async () => {
    if (!quote) return;
    setInfo(null);
    if (!connected || !actions) {
      pendingPay.current = true;
      setError(null);
      setInfo(fill(s.errors.connectToPay, { address: short(quote.payer) }));
      openWallet();
      return;
    }
    setBusy("pay");
    setError(null);
    setAskHash(false);
    const outcome = await actions.pay(quote);
    if (outcome.status === "no-answer") {
      setBusy("");
      setAskHash(true);
      return;
    }
    if (outcome.status !== "sent") {
      setBusy("");
      if (outcome.status === "wrong-account" && !outcome.connected) {
        pendingPay.current = true;
        openWallet();
      }
      return setError(
        outcome.status === "rejected"
          ? s.errors.rejected
          : outcome.status === "wrong-account"
            ? wrongAccountText(outcome.connected)
            : outcome.status === "wrong-network"
              ? s.errors.wrongNetwork
              : s.errors.sendFailed,
      );
    }
    await report(outcome.hash);
  };

  /** Hands the payment's transaction hash to the server, which checks it on the chain. */
  const report = async (hash: string) => {
    if (!quote) return;
    setBusy("pay");
    const answer = await call<Payment>(`/api/v1/payments/${quote.id}`, {
      method: "POST",
      body: JSON.stringify({ txHash: hash }),
    });
    setBusy("");
    if (answer.ok && answer.data) setQuote(answer.data);
    else {
      // The transaction is sent; it is still checked by the server's own round every minute.
      setQuote({ ...quote, status: "submitted", txHash: hash });
      if (answer.error?.code === "CONFLICT") setError(s.errors.used);
    }
  };

  const hashValid = /^0x[0-9a-fA-F]{64}$/.test(hashText.trim());
  const optionOf = (p: Payment) => options.find((o) => o.chain === p.chain && o.coin === p.coin);
  const amountText = (p: Payment) => `${formatAmount(p.amountRaw, p.decimals, locale, 8)} ${optionOf(p)?.symbol ?? ""}`;
  const txLink = (p: Payment) => (p.txHash && optionOf(p)?.explorer ? `${optionOf(p)!.explorer}/tx/${p.txHash}` : null);
  const coinIcon = (o: Option) =>
    o.coin === "native" ? (
      <ChainIcon chain={o.symbol === "ETH" ? "ethereum" : o.chain} size={20} />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/coins/${o.coin}.svg`} width={20} height={20} alt="" aria-hidden="true" className="shrink-0" />
    );
  const choice = (selected: boolean) =>
    cn(
      "flex cursor-pointer items-center gap-3 rounded-xl border bg-background p-3 text-sm transition-colors hover:border-primary/60",
      selected && "border-primary bg-primary/5",
    );

  if (!plan) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {s.loading}
      </p>
    );
  }

  const until = plan.planUntil
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(plan.planUntil))
    : null;
  const stepTitle = (n: number, text: string) => (
    <span className="flex items-center gap-2 text-sm font-semibold">
      <span className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-xs text-primary">
        {n}
      </span>
      {text}
    </span>
  );

  const signInBox = (
    <div className="flex flex-col gap-3" data-testid="pro-signin">
      <p className="text-sm font-semibold">{s.signInTitle}</p>
      <p className="text-sm text-muted-foreground">{s.signInText}</p>
      <button
        type="button"
        className={cn(buttonVariants({ size: "xl" }), "w-full")}
        disabled={busy === "sign"}
        onClick={() => {
          if (connected && actions) void signIn();
          else {
            pendingSignIn.current = true;
            openWallet();
          }
        }}
      >
        {busy === "sign" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
        {busy === "sign" ? s.signingIn : connected ? s.signIn : s.connectAndSignIn}
      </button>
      {busy === "sign" && <SignInWait strings={signWait} onCancel={cancelSignIn} className="justify-center" />}
    </div>
  );

  const quoteMinutes =
    quote && now
      ? Math.max(0, Math.min(QUOTE_MINUTES, Math.ceil((new Date(quote.expiresAt).getTime() - now) / 60_000)))
      : QUOTE_MINUTES;
  const progress = !quote ? 0 : quote.status === "paid" ? 3 : quote.status === "submitted" ? 2 : 1;

  return (
    <div className="flex flex-col gap-6">
      {plan.signedIn && (
        <div
          className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border bg-card px-5 py-3 text-sm"
          data-testid="pro-plan"
        >
          <span className="font-semibold">{fill(s.current, { tier: s.tiers[plan.tier] })}</span>
          {plan.tier === "pro" && until && <span>{fill(s.proUntil, { date: until })}</span>}
          <span className="text-muted-foreground">
            {fill(s.credits, { count: new Intl.NumberFormat(locale).format(plan.scanCredits) })}
          </span>
          {!!plan.statementCredits && (
            <span className="text-muted-foreground">
              {fill(s.statements, { count: new Intl.NumberFormat(locale).format(plan.statementCredits) })}
            </span>
          )}
          <a href={`/${locale}/account`} className="ms-auto font-medium text-primary underline">
            {s.seeUsage}
          </a>
        </div>
      )}

      {!quote || quote.status === "expired" ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="flex flex-col gap-6 rounded-2xl border bg-card p-5 sm:p-6">
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3">{stepTitle(1, s.product)}</legend>
              <div
                role="group"
                aria-label={s.product}
                className="grid grid-cols-2 gap-1 rounded-xl border bg-background p-1"
              >
                {(["plan", "once"] as const).map((kind) => {
                  const on = kindOf(product) === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={on}
                      onClick={() => !on && setProduct(KINDS[kind][0]!)}
                      className={cn(
                        "flex flex-col items-center gap-0.5 rounded-lg px-3 py-2 text-center text-sm",
                        on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span className="font-semibold">{s.kinds[kind]}</span>
                      <span className="text-xs">{s.kinds[`${kind}Hint`]}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {KINDS[kindOf(product)].map((p) => (
                  <label key={p} className={cn(choice(product === p), "flex-col items-start gap-1")}>
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="font-semibold">{s.productNames[p]}</span>
                      <input
                        type="radio"
                        name="product"
                        checked={product === p}
                        onChange={() => setProduct(p)}
                        className="size-4 accent-primary"
                      />
                    </span>
                    <span className="text-xl font-bold">{usd(prices[p])}</span>
                    <span className="text-xs text-muted-foreground">{s.productNotes[p]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3">{stepTitle(2, s.network)}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {chains.map(([key, name]) => (
                  <label key={key} className={choice(chain === key)}>
                    <input
                      type="radio"
                      name="network"
                      checked={chain === key}
                      onChange={() => setChain(key)}
                      className="sr-only"
                    />
                    <ChainIcon chain={key} size={20} />
                    <span className="font-medium">{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3">{stepTitle(3, s.coin)}</legend>
              <div className="flex flex-wrap gap-3">
                {coins.map((o) => (
                  <label key={o.coin} className={cn(choice(option?.coin === o.coin), "min-w-28")}>
                    <input
                      type="radio"
                      name="coin"
                      checked={option?.coin === o.coin}
                      onChange={() => setCoin(o.coin)}
                      className="sr-only"
                    />
                    {coinIcon(o)}
                    <span className="font-medium">{o.symbol}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <aside
            className="flex flex-col gap-4 self-start rounded-2xl border bg-card p-5 lg:sticky lg:top-20"
            data-testid="pro-summary"
          >
            <h3 className="font-semibold">{s.summaryTitle}</h3>
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{s.summaryItem}</dt>
                <dd className="font-medium">{s.productNames[product]}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{s.summaryKind}</dt>
                <dd className="text-end font-medium">{kindOf(product) === "plan" ? s.summaryPlan : s.summaryOnce}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{s.network}</dt>
                <dd className="flex items-center gap-1.5 font-medium">
                  <ChainIcon chain={chain} size={16} />
                  {chains.find(([k]) => k === chain)?.[1]}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{s.coin}</dt>
                <dd className="font-medium">{option?.symbol}</dd>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-3 border-t pt-3">
                <dt className="font-semibold">{s.total}</dt>
                <dd className="text-2xl font-bold">{usd(prices[product])}</dd>
              </div>
            </dl>
            {plan.signedIn ? (
              <>
                <p className="text-xs text-muted-foreground">{s.summaryNote}</p>
                <button
                  type="button"
                  className={cn(buttonVariants({ size: "xl" }), "w-full")}
                  disabled={busy === "quote"}
                  onClick={() => void getQuote()}
                >
                  {busy === "quote" && <Loader2 className="animate-spin" aria-hidden="true" />}
                  {busy === "quote" ? s.quoting : s.getQuote}
                </button>
              </>
            ) : (
              signInBox
            )}
            {error && (
              <p role="alert" className="text-sm text-critical">
                {error}
              </p>
            )}
            <ul className="flex flex-col gap-1.5 border-t pt-3 text-xs text-muted-foreground">
              {s.trust.map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <ShieldCheck className="mt-px size-3.5 shrink-0 text-low" aria-hidden="true" />
                  {line}
                </li>
              ))}
            </ul>
          </aside>
        </div>
      ) : (
        <div
          className="mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-2xl border bg-card p-6"
          data-testid="pro-quote"
        >
          <ol className="grid grid-cols-3 gap-2 text-xs" aria-label={s.summaryTitle}>
            {[s.stepSent, s.stepConfirming, s.stepCredited].map((label, i) => (
              <li key={label} className="flex flex-col gap-1.5">
                <span className={cn("h-1.5 rounded-full", progress > i ? "bg-primary" : "bg-muted")} />
                <span className={progress > i ? "font-semibold" : "text-muted-foreground"}>{label}</span>
              </li>
            ))}
          </ol>
          <div>
            <p className="text-sm text-muted-foreground">{s.sendExactly}</p>
            <p className="mt-1 text-lg font-semibold" dir="auto">
              {fill(s.quoteLine, {
                amount: amountText(quote),
                network: optionOf(quote)?.chainName ?? quote.chain,
              })}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-xl border bg-background p-3">
            <p className="min-w-0 flex-1 font-mono text-sm break-all" dir="ltr">
              {fill(s.quoteTo, { address: treasury })}
            </p>
            <CopyButton value={treasury} label={s.copy} copiedLabel={s.copied} />
          </div>
          {quote.status === "quoted" && (
            <>
              <p className="text-sm text-muted-foreground">
                {fill(s.quoteValid, { minutes: quoteMinutes })} {s.quoteNote}
              </p>
              <button
                type="button"
                className={cn(buttonVariants({ size: "xl" }), "w-full sm:w-fit")}
                disabled={busy === "pay"}
                onClick={() => void pay()}
              >
                {busy === "pay" && <Loader2 className="animate-spin" aria-hidden="true" />}
                {busy === "pay" ? s.paying : s.pay}
              </button>
            </>
          )}
          {quote.status === "submitted" && (
            <p className="flex items-center gap-2 text-sm" aria-live="polite">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {s.waiting}
            </p>
          )}
          {quote.status === "paid" && (
            <p
              className="flex items-start gap-2 rounded-xl bg-low/10 p-3 text-sm text-low"
              role="status"
              data-testid="pro-paid"
            >
              <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {quote.note
                ? fill(s.paidPartly, { note: noteText(quote.note) })
                : quote.creditedScans
                  ? fill(s.paidCredits, { credits: new Intl.NumberFormat(locale).format(quote.creditedScans) })
                  : quote.creditedStatements
                    ? s.paidStatement
                    : fill(s.paidPro, { days: quote.creditedDays ?? 0 })}
              {!!quote.creditedStatements && (
                <a href={`/${locale}/tools/wallet-statement`} className="font-medium underline underline-offset-4">
                  {s.openStatement}
                </a>
              )}
            </p>
          )}
          {quote.status === "failed" && (
            <p className="flex items-start gap-2 text-sm text-critical" role="alert">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {fill(s.failed, { note: noteText(quote.note) })}
            </p>
          )}
          {askHash && quote.status !== "submitted" && quote.status !== "paid" && (
            <form
              data-testid="pay-lost-hash"
              className="flex flex-col gap-2 rounded-xl bg-muted p-3 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                if (!hashValid) return;
                setAskHash(false);
                void report(hashText.trim());
              }}
            >
              <p>{s.lostHash.text}</p>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium">{s.lostHash.label}</span>
                <input
                  value={hashText}
                  onChange={(e) => setHashText(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  dir="ltr"
                  className={cn(inputClass, "technical text-sm")}
                  placeholder="0x…"
                  aria-invalid={hashText.trim() !== "" && !hashValid}
                />
              </label>
              {hashText.trim() !== "" && !hashValid && <p className="text-critical">{s.lostHash.invalid}</p>}
              <button
                type="submit"
                disabled={!hashValid || busy !== ""}
                className={cn(buttonVariants({ variant: "outline" }), "self-start")}
              >
                {s.lostHash.submit}
              </button>
            </form>
          )}
          {info && !error && (
            <p role="status" className="text-sm" data-testid="pay-info">
              {info}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-critical">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {txLink(quote) && (
              <a href={txLink(quote)!} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                {s.viewTx}
              </a>
            )}
            {(quote.status === "paid" || quote.status === "failed") && (
              <button type="button" className="text-primary underline" onClick={() => setQuote(null)}>
                {s.newPurchase}
              </button>
            )}
          </div>
        </div>
      )}

      {plan.signedIn && (
        <div>
          <h3 className="font-semibold">{s.history}</h3>
          {history.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">{s.noHistory}</p>
          ) : (
            <ul className="mt-2 divide-y rounded-2xl border bg-card text-sm">
              {history.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <span className="font-medium">{s.productNames[p.product as keyof typeof prices] ?? p.product}</span>
                  <span dir="ltr">{amountText(p)}</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                      p.status === "paid"
                        ? "bg-low/10 text-low"
                        : p.status === "failed"
                          ? "bg-critical/10 text-critical"
                          : "bg-muted",
                    )}
                  >
                    {p.status === "paid" && <Check className="size-3" aria-hidden="true" />}
                    {s.statuses[p.status as "paid"] ?? p.status}
                  </span>
                  {txLink(p) && (
                    <a
                      href={txLink(p)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ms-auto text-primary underline"
                    >
                      {s.viewTx}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
