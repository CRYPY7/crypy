"use client";

import { Coins, CreditCard, Download, Gauge, KeyRound, Loader2, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatAmount } from "@/lib/format/amount";
import { LIMITS, type Limits } from "@/lib/plans/plans";
import { refreshPlan, usePlan } from "@/lib/plans/use-plan";
import { useTimeLeft } from "@/lib/plans/use-time-left";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { SignInWait } from "@/components/wallet/sign-in-wait";
import { useSignIn } from "@/wallets/use-sign-in";

export interface PlanUsageStrings {
  loading: string;
  signInTitle: string;
  signInText: string;
  signIn: string;
  connectAndSignIn: string;
  signingIn: string;
  signInFailed: string;
  planTitle: string;
  tiers: Record<"visitor" | "free" | "pro", string>;
  /** {date} */
  proUntil: string;
  /** {days} */
  proDaysLeft: string;
  freeNote: string;
  getPro: string;
  renew: string;
  creditsTitle: string;
  creditsNote: string;
  buyCredits: string;
  todayTitle: string;
  /** {used}, {perDay} */
  scansToday: string;
  /** {hours}, {minutes} */
  resetsIn: string;
  limitsTitle: string;
  limits: Record<
    | "serverScanWallets"
    | "serverScansPerDay"
    | "browserScanWallets"
    | "savedLists"
    | "portfolioWallets"
    | "watchItems"
    | "richExports",
    string
  >;
  included: string;
  notIncluded: string;
  unlimited: string;
  historyTitle: string;
  historyEmpty: string;
  historyHead: Record<"when" | "what" | "size" | "cost", string>;
  /** Batch revoke rows (X-27). */
  sizeRevokes: string;
  revokeIncluded: string;
  revokeFee: string;
  kinds: Record<string, string>;
  /** {wallets}, {chains} */
  size: string;
  freeScan: string;
  /** {credits} */
  creditsUsed: string;
  /** {credits} */
  freeScanPlusCredits: string;
  paymentsTitle: string;
  paymentsEmpty: string;
  paymentsHead: Record<"when" | "what" | "amount" | "status", string>;
  productNames: Record<string, string>;
  statuses: Record<"submitted" | "paid" | "failed", string>;
  viewTx: string;
  receipt: string;
  receiptDoc: ReceiptStrings;
  loadFailed: string;
}

export interface ReceiptStrings {
  title: string;
  number: string;
  date: string;
  billedTo: string;
  product: string;
  price: string;
  paid: string;
  network: string;
  paidTo: string;
  transaction: string;
  credited: string;
  /** {days} */
  creditedDays: string;
  /** {credits} */
  creditedCredits: string;
  footer: string;
}

interface Option {
  chain: string;
  coin: string;
  symbol: string;
  chainName: string;
  explorer: string;
}

interface UsageEvent {
  kind: string;
  wallets: number;
  chains: number;
  freeUse: boolean;
  credits: number;
  at: string;
}

interface Payment {
  id: string;
  product: string;
  chain: string;
  coin: string;
  to: string;
  payer: string;
  amountRaw: string;
  decimals: number;
  cents: number;
  status: string;
  txHash: string | null;
  createdAt: string;
  paidAt: string | null;
  creditedDays: number | null;
  creditedScans: number | null;
}

const fill = (t: string, v: Record<string, string | number>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const LIMIT_ROWS: (keyof PlanUsageStrings["limits"] & keyof Limits)[] = [
  "serverScanWallets",
  "serverScansPerDay",
  "browserScanWallets",
  "savedLists",
  "portfolioWallets",
  "watchItems",
  "richExports",
];

/**
 * "Plan and usage" (owner request 2026-12-03): the signed-in person's plan and when it ends, today's free scans,
 * credits left, what used them, and payments with downloadable receipts. Everything shown comes from the server's own
 * records (/api/v1/plan, /api/v1/usage).
 */
export function PlanUsage({ s, locale, options }: { s: PlanUsageStrings; locale: string; options: Option[] }) {
  const plan = usePlan();
  const { state, openWallet, closeWallet, actions } = useWallet();
  const { run: runSignIn, cancel: cancelSignIn, strings: signWait } = useSignIn();
  const connected = state.status === "connected" && !!state.address;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{ events: UsageEvent[]; payments: Payment[] } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const pendingSignIn = useRef(false);
  const number = new Intl.NumberFormat(locale);
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(cents / 100);
  const resetsIn = useTimeLeft(plan.today.resetsAt);
  const untilLeft = useTimeLeft(plan.tier === "pro" ? plan.planUntil : null);

  useEffect(() => {
    if (!plan.signedIn) return;
    let live = true;
    fetch("/api/v1/usage")
      .then((r) => r.json() as Promise<{ ok: boolean; data?: { events: UsageEvent[]; payments: Payment[] } }>)
      .then((body) => {
        if (!live) return;
        if (body.ok && body.data) setData(body.data);
        else setLoadError(true);
      })
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [plan.signedIn, plan.scanCredits]);

  const signIn = useCallback(async () => {
    if (!actions) return;
    setBusy(true);
    setError(null);
    const outcome = await runSignIn();
    setBusy(false);
    if (outcome.status === "signed-in") await refreshPlan();
    else if (outcome.status === "no-answer") setError(signWait?.noAnswer ?? s.signInFailed);
    else if (outcome.status !== "cancelled") setError(s.signInFailed);
  }, [actions, s, runSignIn, signWait]);

  useEffect(() => {
    if (pendingSignIn.current && connected && actions) {
      pendingSignIn.current = false;
      closeWallet();
      void signIn();
    }
  }, [connected, actions, signIn, closeWallet]);

  if (!plan.loaded) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {s.loading}
      </p>
    );
  }

  if (!plan.signedIn) {
    return (
      <div
        className="mx-auto flex max-w-md flex-col gap-3 rounded-2xl border bg-card p-6 text-center"
        data-testid="account-signin"
      >
        <KeyRound className="mx-auto size-8 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-semibold">{s.signInTitle}</h2>
        <p className="text-sm text-muted-foreground">{s.signInText}</p>
        <button
          type="button"
          className={cn(buttonVariants({ size: "xl" }), "w-full")}
          disabled={busy}
          onClick={() => {
            if (connected && actions) void signIn();
            else {
              pendingSignIn.current = true;
              openWallet();
            }
          }}
        >
          {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          {busy ? s.signingIn : connected ? s.signIn : s.connectAndSignIn}
        </button>
        {busy && <SignInWait strings={signWait} onCancel={cancelSignIn} className="justify-center" />}
        {error && (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
      </div>
    );
  }

  const perDay = plan.limits.serverScansPerDay;
  const used = Math.min(plan.today.serverScans ?? 0, perDay);
  const optionOf = (p: Payment) => options.find((o) => o.chain === p.chain && o.coin === p.coin);
  const amountText = (p: Payment) => `${formatAmount(p.amountRaw, p.decimals, locale, 8)} ${optionOf(p)?.symbol ?? ""}`;
  const txLink = (p: Payment) => (p.txHash && optionOf(p)?.explorer ? `${optionOf(p)!.explorer}/tx/${p.txHash}` : null);
  const limitValue = (row: (typeof LIMIT_ROWS)[number]) => {
    const v = LIMITS[plan.tier][row];
    if (typeof v === "boolean") return v ? s.included : s.notIncluded;
    if (v === Infinity) return s.unlimited;
    return number.format(v);
  };

  const downloadReceipt = (p: Payment) => {
    const r = s.receiptDoc;
    const option = optionOf(p);
    const credited = [
      p.creditedDays ? fill(r.creditedDays, { days: p.creditedDays }) : "",
      p.creditedScans ? fill(r.creditedCredits, { credits: number.format(p.creditedScans) }) : "",
    ]
      .filter(Boolean)
      .join(", ");
    const rows: [string, string][] = [
      [r.number, p.id],
      [r.date, dateTime.format(new Date(p.paidAt ?? p.createdAt))],
      [r.billedTo, p.payer],
      [r.product, s.productNames[p.product] ?? p.product],
      [r.price, usd(p.cents)],
      [r.paid, amountText(p)],
      [r.network, option?.chainName ?? p.chain],
      [r.paidTo, p.to],
      [r.transaction, p.txHash ?? ""],
      [r.credited, credited],
    ];
    const link = txLink(p);
    const html = `<!DOCTYPE html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><title>${escapeHtml(
      r.title,
    )}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#111}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:8px 0;border-bottom:1px solid #ddd;vertical-align:top}td:first-child{color:#555;width:38%}td:last-child{word-break:break-all}p{color:#555;font-size:13px;margin-top:24px}</style></head><body><h1>CRYPY · ${escapeHtml(
      r.title,
    )}</h1><table>${rows
      .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`)
      .join("")}</table>${link ? `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` : ""}<p>${escapeHtml(
      r.footer,
    )}</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `crypy-receipt-${(p.paidAt ?? p.createdAt).slice(0, 10)}-${p.id.slice(0, 8)}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const card = "flex flex-col gap-2 rounded-2xl border bg-card p-5";
  const iconBox = "flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary";

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-4 md:grid-cols-3">
        <section className={cn(card, plan.tier === "pro" && "border-primary")} data-testid="account-plan">
          <span className={iconBox}>
            <Sparkles className="size-5" aria-hidden="true" />
          </span>
          <h2 className="text-sm text-muted-foreground">{s.planTitle}</h2>
          <p className="text-2xl font-bold">{s.tiers[plan.tier]}</p>
          {plan.tier === "pro" && plan.planUntil ? (
            <p className="text-sm">
              {fill(s.proUntil, { date: date.format(new Date(plan.planUntil)) })}
              {untilLeft && (
                <span className={cn("block text-muted-foreground", untilLeft.days < 7 && "font-semibold text-high")}>
                  {fill(s.proDaysLeft, { days: untilLeft.days })}
                </span>
              )}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{s.freeNote}</p>
          )}
          <a href={`/${locale}/pro#buy`} className={cn(buttonVariants({ size: "md" }), "mt-auto w-fit")}>
            {plan.tier === "pro" ? s.renew : s.getPro}
          </a>
        </section>

        <section className={card} data-testid="account-credits">
          <span className={iconBox}>
            <Coins className="size-5" aria-hidden="true" />
          </span>
          <h2 className="text-sm text-muted-foreground">{s.creditsTitle}</h2>
          <p className="text-2xl font-bold">{number.format(plan.scanCredits)}</p>
          <p className="text-sm text-muted-foreground">{s.creditsNote}</p>
          <a
            href={`/${locale}/pro#buy`}
            className={cn(buttonVariants({ variant: "outline", size: "md" }), "mt-auto w-fit")}
          >
            {s.buyCredits}
          </a>
        </section>

        <section className={card} data-testid="account-today">
          <span className={iconBox}>
            <Gauge className="size-5" aria-hidden="true" />
          </span>
          <h2 className="text-sm text-muted-foreground">{s.todayTitle}</h2>
          <p className="text-2xl font-bold">
            {number.format(used)}{" "}
            <span className="text-base font-normal text-muted-foreground">/ {number.format(perDay)}</span>
          </p>
          <p className="text-sm">{fill(s.scansToday, { used: number.format(used), perDay: number.format(perDay) })}</p>
          <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <span
              className={cn("block h-full rounded-full", used >= perDay ? "bg-high" : "bg-primary")}
              style={{ width: `${perDay > 0 ? Math.round((used / perDay) * 100) : 100}%` }}
            />
          </span>
          {resetsIn && (
            <p className="text-xs text-muted-foreground">
              {fill(s.resetsIn, { hours: resetsIn.hours, minutes: resetsIn.minutes })}
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="limits-title">
        <h2 id="limits-title" className="text-lg font-semibold">
          {s.limitsTitle}
        </h2>
        <dl className="mt-3 grid gap-x-8 rounded-2xl border bg-card px-5 py-2 text-sm sm:grid-cols-2">
          {LIMIT_ROWS.map((row) => (
            <div
              key={row}
              className="flex justify-between gap-4 border-b py-2.5 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
            >
              <dt className="text-muted-foreground">{s.limits[row]}</dt>
              <dd className="font-medium">{limitValue(row)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {loadError && (
        <p role="alert" className="text-sm text-critical">
          {s.loadFailed}
        </p>
      )}

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="text-lg font-semibold">
          {s.historyTitle}
        </h2>
        {!data ? (
          !loadError && <Loader2 className="mt-3 size-4 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : data.events.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{s.historyEmpty}</p>
        ) : (
          <div
            className="mt-3 overflow-x-auto rounded-2xl border bg-card"
            tabIndex={0}
            role="group"
            aria-labelledby="history-title"
          >
            <table className="w-full text-sm" data-testid="usage-history">
              <thead className="border-b text-start text-muted-foreground">
                <tr>
                  {(["when", "what", "size", "cost"] as const).map((k) => (
                    <th key={k} scope="col" className="px-4 py-2.5 text-start font-medium">
                      {s.historyHead[k]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.events.map((e) => (
                  <tr key={e.at + e.kind}>
                    <td className="px-4 py-2.5 whitespace-nowrap">{dateTime.format(new Date(e.at))}</td>
                    <td className="px-4 py-2.5">{s.kinds[e.kind] ?? e.kind}</td>
                    <td className="px-4 py-2.5">
                      {e.kind === "batch-revoke"
                        ? fill(s.sizeRevokes, { count: number.format(e.wallets) })
                        : fill(s.size, { wallets: number.format(e.wallets), chains: number.format(e.chains) })}
                    </td>
                    <td className="px-4 py-2.5">
                      {e.kind === "batch-revoke"
                        ? e.freeUse
                          ? s.revokeIncluded
                          : s.revokeFee
                        : e.credits === 0
                          ? s.freeScan
                          : e.freeUse
                            ? fill(s.freeScanPlusCredits, { credits: number.format(e.credits) })
                            : fill(s.creditsUsed, { credits: number.format(e.credits) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="payments-title">
        <h2 id="payments-title" className="flex items-center gap-2 text-lg font-semibold">
          <CreditCard className="size-5 text-muted-foreground" aria-hidden="true" />
          {s.paymentsTitle}
        </h2>
        {!data ? null : data.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{s.paymentsEmpty}</p>
        ) : (
          <div
            className="mt-3 overflow-x-auto rounded-2xl border bg-card"
            tabIndex={0}
            role="group"
            aria-labelledby="payments-title"
          >
            <table className="w-full text-sm" data-testid="payments-list">
              <thead className="border-b text-muted-foreground">
                <tr>
                  {(["when", "what", "amount", "status"] as const).map((k) => (
                    <th key={k} scope="col" className="px-4 py-2.5 text-start font-medium">
                      {s.paymentsHead[k]}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">{s.receipt}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap">{date.format(new Date(p.paidAt ?? p.createdAt))}</td>
                    <td className="px-4 py-2.5">{s.productNames[p.product] ?? p.product}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap" dir="ltr">
                      {amountText(p)}
                      <span className="block text-xs text-muted-foreground">{optionOf(p)?.chainName ?? p.chain}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          p.status === "paid"
                            ? "bg-low/10 text-low"
                            : p.status === "failed"
                              ? "bg-critical/10 text-critical"
                              : "bg-muted",
                        )}
                      >
                        {s.statuses[p.status as "paid"] ?? p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-end whitespace-nowrap">
                      {txLink(p) && (
                        <a
                          href={txLink(p)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="me-4 text-primary underline"
                        >
                          {s.viewTx}
                        </a>
                      )}
                      {p.status === "paid" && (
                        <button
                          type="button"
                          onClick={() => downloadReceipt(p)}
                          className="inline-flex items-center gap-1 text-primary underline"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          {s.receipt}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
