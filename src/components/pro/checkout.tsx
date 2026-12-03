"use client";

import { QUOTE_MINUTES } from "@/config/payments";
import { refreshPlan } from "@/lib/plans/use-plan";
import { CircleCheck, KeyRound, Loader2, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatAmount } from "@/lib/format/amount";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";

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
  /** {price} */
  products: Record<"pro-month" | "pro-year" | "scan-credits", string>;
  productNames: Record<"pro-month" | "pro-year" | "scan-credits", string>;
  network: string;
  coin: string;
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
  errors: Record<
    | "signIn"
    | "rejected"
    | "wrongAccount"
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

const fill = (t: string, v: Record<string, string | number>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

const primary =
  "inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60";
const select =
  "h-11 w-full rounded-xl border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25";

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
  prices: Record<"pro-month" | "pro-year" | "scan-credits", number>;
}) {
  const { state, openWallet, closeWallet, actions } = useWallet();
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
  const connected = state.status === "connected" && !!state.address;
  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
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
    const outcome = await actions.signIn();
    setBusy("");
    if (outcome.status === "signed-in") await loadPlan();
    else setError(s.errors.signIn);
  }, [actions, loadPlan, s]);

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

  const pay = async () => {
    if (!quote || !actions) return;
    setBusy("pay");
    setError(null);
    const outcome = await actions.pay(quote);
    if (outcome.status !== "sent") {
      setBusy("");
      return setError(
        outcome.status === "rejected"
          ? s.errors.rejected
          : outcome.status === "wrong-account"
            ? s.errors.wrongAccount
            : outcome.status === "wrong-network"
              ? s.errors.wrongNetwork
              : s.errors.sendFailed,
      );
    }
    const answer = await call<Payment>(`/api/v1/payments/${quote.id}`, {
      method: "POST",
      body: JSON.stringify({ txHash: outcome.hash }),
    });
    setBusy("");
    if (answer.ok && answer.data) setQuote(answer.data);
    else {
      // The transaction is sent; it is still checked by the server's own round every minute.
      setQuote({ ...quote, status: "submitted", txHash: outcome.hash });
      if (answer.error?.code === "CONFLICT") setError(s.errors.used);
    }
  };

  if (!plan) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {s.loading}
      </p>
    );
  }

  const optionOf = (p: Payment) => options.find((o) => o.chain === p.chain && o.coin === p.coin);
  const amountText = (p: Payment) => `${formatAmount(p.amountRaw, p.decimals, locale, 8)} ${optionOf(p)?.symbol ?? ""}`;
  const txLink = (p: Payment) => (p.txHash && optionOf(p)?.explorer ? `${optionOf(p)!.explorer}/tx/${p.txHash}` : null);

  if (!plan.signedIn) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid="pro-signin">
        <h3 className="font-semibold">{s.signInTitle}</h3>
        <p className="text-sm text-muted-foreground">{s.signInText}</p>
        <button
          type="button"
          className={cn(primary, "w-fit")}
          disabled={busy === "sign"}
          onClick={() => {
            if (connected && actions) void signIn();
            else {
              pendingSignIn.current = true;
              openWallet();
            }
          }}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          {busy === "sign" ? s.signingIn : connected ? s.signIn : s.connectAndSignIn}
        </button>
        {error && (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
      </div>
    );
  }

  const until = plan.planUntil
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(plan.planUntil))
    : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border bg-card p-4 text-sm" data-testid="pro-plan">
        <span className="font-semibold">{fill(s.current, { tier: s.tiers[plan.tier] })}</span>
        {plan.tier === "pro" && until && <span>{fill(s.proUntil, { date: until })}</span>}
        <span>{fill(s.credits, { count: new Intl.NumberFormat(locale).format(plan.scanCredits) })}</span>
      </div>

      {!quote || quote.status === "expired" ? (
        <div className="grid gap-4 rounded-2xl border bg-card p-5 md:grid-cols-3">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{s.product}</legend>
            {(Object.keys(prices) as (keyof typeof prices)[]).map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="product"
                  checked={product === p}
                  onChange={() => setProduct(p)}
                  className="size-4 accent-primary"
                />
                {fill(s.products[p], { price: usd(prices[p]) })}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pay-network" className="text-sm font-medium">
              {s.network}
            </label>
            <select id="pay-network" value={chain} onChange={(e) => setChain(e.target.value)} className={select}>
              {chains.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{s.coin}</legend>
            {coins.map((o) => (
              <label key={o.coin} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="coin"
                  checked={option?.coin === o.coin}
                  onChange={() => setCoin(o.coin)}
                  className="size-4 accent-primary"
                />
                {o.symbol}
              </label>
            ))}
          </fieldset>
          <div className="md:col-span-3">
            <button type="button" className={primary} disabled={busy === "quote"} onClick={() => void getQuote()}>
              {busy === "quote" ? s.quoting : s.getQuote}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid="pro-quote">
          <p className="text-lg font-semibold" dir="auto">
            {fill(s.quoteLine, {
              amount: amountText(quote),
              network: optionOf(quote)?.chainName ?? quote.chain,
            })}
          </p>
          <p className="text-sm break-all">{fill(s.quoteTo, { address: treasury })}</p>
          {quote.status === "quoted" && (
            <>
              <p className="text-sm text-muted-foreground">
                {fill(s.quoteValid, {
                  minutes: now
                    ? Math.max(
                        0,
                        Math.min(QUOTE_MINUTES, Math.ceil((new Date(quote.expiresAt).getTime() - now) / 60_000)),
                      )
                    : QUOTE_MINUTES,
                })}{" "}
                {s.quoteNote}
              </p>
              <button
                type="button"
                className={cn(primary, "w-fit")}
                disabled={busy === "pay"}
                onClick={() => void pay()}
              >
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
            <p className="flex items-start gap-2 text-sm text-low" role="status" data-testid="pro-paid">
              <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {quote.note
                ? fill(s.paidPartly, { note: noteText(quote.note) })
                : quote.creditedScans
                  ? fill(s.paidCredits, { credits: new Intl.NumberFormat(locale).format(quote.creditedScans) })
                  : fill(s.paidPro, { days: quote.creditedDays ?? 0 })}
            </p>
          )}
          {quote.status === "failed" && (
            <p className="flex items-start gap-2 text-sm text-critical" role="alert">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {fill(s.failed, { note: noteText(quote.note) })}
            </p>
          )}
          {txLink(quote) && (
            <a
              href={txLink(quote)!}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary underline"
            >
              {s.viewTx}
            </a>
          )}
          {(quote.status === "paid" || quote.status === "failed") && (
            <button type="button" className="w-fit text-sm text-primary underline" onClick={() => setQuote(null)}>
              {s.newPurchase}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-critical">
          {error}
        </p>
      )}

      <div>
        <h3 className="font-semibold">{s.history}</h3>
        {history.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">{s.noHistory}</p>
        ) : (
          <ul className="mt-2 divide-y rounded-2xl border bg-card text-sm">
            {history.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
                <span className="font-medium">{s.productNames[p.product as keyof typeof prices] ?? p.product}</span>
                <span dir="ltr">{amountText(p)}</span>
                <span className="text-muted-foreground">{s.statuses[p.status as "paid"] ?? p.status}</span>
                {txLink(p) && (
                  <a href={txLink(p)!} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                    {s.viewTx}
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
