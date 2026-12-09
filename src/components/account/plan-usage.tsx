"use client";

import {
  BellRing,
  ChartLine,
  CircleCheck,
  CreditCard,
  Crown,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  History,
  KeyRound,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  MonitorSmartphone,
  Receipt,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/i18n/locales";
import { formatAmount } from "@/lib/format/amount";
import { LIMITS, type Limits } from "@/lib/plans/plans";
import { meter, proPeriodDays, relativeTime, TODAY_COUNTERS, type TodayKey, totalPaidCents } from "@/lib/plans/today";
import { refreshPlan, usePlan } from "@/lib/plans/use-plan";
import { useTimeLeft } from "@/lib/plans/use-time-left";
import { localePath, toolPath } from "@/lib/routes";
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
  renew: string;
  creditsTitle: string;
  buyCredits: string;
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
  /** The plan card at the top. */
  hero: {
    freePlan: string;
    active: string;
    ended: string;
    /** {date} */
    activeUntil: string;
    /** {days} */
    daysLeft: string;
    noRenew: string;
    /** {date} */
    endedOn: string;
    renewPro: string;
    upgrade: string;
    includes: string;
    benefits: string[];
  };
  todayHeading: string;
  todayKinds: Record<TodayKey, string>;
  todayPartial: string;
  creditsShort: string;
  noLimit: string;
  proOnly: string;
  proTools: {
    title: string;
    items: Record<
      | "holderSnapshot"
      | "portfolioHistory"
      | "topHolders"
      | "batchScanner"
      | "largeTransfers"
      | "approvalHistory"
      | "exports"
      | "savedLists",
      string
    >;
  };
  connections: {
    title: string;
    manage: string;
    telegram: string;
    /** {name} */
    telegramAs: string;
    push: string;
    watchItems: string;
    activeAlerts: string;
    on: string;
    off: string;
  };
  /** {count} */
  showMore: string;
  showLess: string;
  paymentsTitle: string;
  totalPaid: string;
  invoiceNote: string;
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

interface Connections {
  telegram: { connected: boolean; username: string | null } | null;
  browsers: number | null;
  watchItems: number | null;
  activeAlerts: number | null;
}

interface UsageData {
  events: UsageEvent[];
  payments: Payment[];
  /** Today's count per usage_counts feature; null when they couldn't be read. */
  today: Record<string, number> | null;
  connections: Connections;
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
 * "Plan and usage" (owner request 2026-12-03; dashboard layout 2026-12-09): the signed-in person's plan and when it ends, today's free scans,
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
  const [data, setData] = useState<UsageData | null>(null);
  const [showAll, setShowAll] = useState(false);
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
      .then((r) => r.json() as Promise<{ ok: boolean; data?: UsageData }>)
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

  const counter0Missing = data !== null && data.today === null;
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

  const card = "rounded-2xl border bg-card p-5";
  const iconBox = "flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary";
  const subtle = "inline-flex items-center gap-1 text-muted-foreground hover:text-foreground";
  const isPro = plan.tier === "pro";
  const ended = !isPro && plan.planUntil ? plan.planUntil : null;
  const period = isPro && plan.planUntil && data ? proPeriodDays(plan.planUntil, data.payments) : null;
  const left = isPro && untilLeft && period ? Math.min(1, untilLeft.days / period) : null;
  const pro = (path: string) => localePath(locale as Locale, path);
  const tools: { key: keyof PlanUsageStrings["proTools"]["items"]; href: string; Icon: typeof Users }[] = [
    { key: "holderSnapshot", href: toolPath(locale as Locale, "holder-snapshot"), Icon: Users },
    { key: "portfolioHistory", href: toolPath(locale as Locale, "portfolio"), Icon: ChartLine },
    { key: "topHolders", href: toolPath(locale as Locale, "token-security"), Icon: ShieldAlert },
    { key: "batchScanner", href: toolPath(locale as Locale, "batch-balance"), Icon: Layers },
    { key: "largeTransfers", href: toolPath(locale as Locale, "watchlist"), Icon: BellRing },
    { key: "approvalHistory", href: toolPath(locale as Locale, "approval-checker"), Icon: KeyRound },
    { key: "exports", href: pro("/pro#compare"), Icon: FileDown },
    { key: "savedLists", href: pro("/account/lists"), Icon: ListChecks },
  ];
  const kindIcon = (kind: string) =>
    kind === "batch-revoke"
      ? KeyRound
      : kind === "holder-snapshot"
        ? Users
        : kind === "saved-scan"
          ? ListChecks
          : Layers;
  const events = data ? (showAll ? data.events : data.events.slice(0, 10)) : [];
  const c = data?.connections;
  const connectionRows = c
    ? (
        [
          c.telegram && {
            key: "telegram",
            Icon: Send,
            label: s.connections.telegram,
            value: c.telegram.connected
              ? c.telegram.username
                ? fill(s.connections.telegramAs, { name: c.telegram.username })
                : s.connections.on
              : s.connections.off,
            on: c.telegram.connected,
          },
          c.browsers !== null && {
            key: "push",
            Icon: MonitorSmartphone,
            label: s.connections.push,
            value: c.browsers > 0 ? number.format(c.browsers) : s.connections.off,
            on: c.browsers > 0,
          },
          c.watchItems !== null && {
            key: "watch",
            Icon: Eye,
            label: s.connections.watchItems,
            value: `${number.format(c.watchItems)} / ${number.format(plan.limits.watchItems)}`,
            on: c.watchItems > 0,
          },
          c.activeAlerts !== null && {
            key: "alerts",
            Icon: BellRing,
            label: s.connections.activeAlerts,
            value: number.format(c.activeAlerts),
            on: c.activeAlerts > 0,
          },
        ] as const
      ).filter((r) => r !== null && r !== false)
    : [];

  return (
    <div className="flex flex-col gap-8">
      <section
        className={cn(
          card,
          "flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between",
          isPro && "border-primary",
        )}
        data-testid="account-plan"
        aria-labelledby="plan-title"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={iconBox}>
              {isPro ? (
                <Crown className="size-5" aria-hidden="true" />
              ) : (
                <Sparkles className="size-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 id="plan-title" className="text-sm text-muted-foreground">
                {s.planTitle}
              </h2>
              <p className="text-2xl font-bold">{isPro ? s.tiers.pro : s.hero.freePlan}</p>
            </div>
            {isPro && (
              <span className="rounded-full bg-low/10 px-2 py-0.5 text-xs font-medium text-low">{s.hero.active}</span>
            )}
            {ended && (
              <span className="rounded-full bg-high/10 px-2 py-0.5 text-xs font-medium text-high">{s.hero.ended}</span>
            )}
          </div>
          {isPro && plan.planUntil ? (
            <div className="flex max-w-md flex-col gap-1.5 text-sm">
              <p className="flex flex-wrap justify-between gap-x-4">
                <span>{fill(s.hero.activeUntil, { date: date.format(new Date(plan.planUntil)) })}</span>
                {untilLeft && (
                  <span
                    className={cn("font-medium", untilLeft.days < 7 && "text-high")}
                    data-testid="account-days-left"
                  >
                    {fill(s.hero.daysLeft, { days: number.format(untilLeft.days) })}
                  </span>
                )}
              </p>
              {left !== null && (
                <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      untilLeft && untilLeft.days < 7 ? "bg-high" : "bg-primary",
                    )}
                    style={{ width: `${Math.max(2, Math.round(left * 100))}%` }}
                  />
                </span>
              )}
              <p className="text-muted-foreground">{s.hero.noRenew}</p>
            </div>
          ) : ended ? (
            <p className="text-sm text-muted-foreground">
              {fill(s.hero.endedOn, { date: date.format(new Date(ended)) })}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {s.hero.benefits.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {b}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end">
          <a href={pro("/pro#buy")} className={buttonVariants({ size: "md" })}>
            {isPro ? s.renew : ended ? s.hero.renewPro : s.hero.upgrade}
          </a>
          <a href={pro("/pro")} className={cn(subtle, "text-sm")}>
            {s.hero.includes}
          </a>
        </div>
      </section>

      <section aria-labelledby="today-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="today-title" className="text-lg font-semibold">
            {s.todayHeading}
          </h2>
          {resetsIn && (
            <p className="text-xs text-muted-foreground">
              {fill(s.resetsIn, { hours: resetsIn.hours, minutes: resetsIn.minutes })}
            </p>
          )}
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="account-today">
          <li className={cn(card, "flex flex-col gap-2 p-4")} data-testid="account-credits">
            <span className="text-sm text-muted-foreground">{s.creditsTitle}</span>
            <span className="text-2xl font-bold">{number.format(plan.scanCredits)}</span>
            <span className="text-xs text-muted-foreground">{s.creditsShort}</span>
            <a href={pro("/pro#buy")} className={cn(subtle, "mt-auto text-xs font-medium")}>
              {s.buyCredits}
            </a>
          </li>
          {TODAY_COUNTERS.map((counter) => {
            const fromList = data?.today?.[counter.feature];
            const used = counter.key === "serverScans" ? (plan.today.serverScans ?? fromList) : fromList;
            // A counter we couldn't read is left out, never shown as 0.
            if (used === undefined || used === null) return null;
            const m = meter(used, plan.limits[counter.limit]);
            return (
              <li
                key={counter.key}
                className={cn(card, "flex flex-col gap-2 p-4")}
                data-testid={`today-${counter.key}`}
              >
                <span className="text-sm text-muted-foreground">{s.todayKinds[counter.key]}</span>
                {m.kind === "not-included" ? (
                  <>
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
                      {s.proOnly}
                    </span>
                    <a href={pro("/pro")} className={cn(subtle, "mt-auto text-xs font-medium")}>
                      {s.hero.includes}
                    </a>
                  </>
                ) : (
                  <>
                    <span className="text-2xl font-bold">
                      {number.format(m.used)}
                      {m.kind === "limited" && (
                        <span className="text-base font-normal text-muted-foreground"> / {number.format(m.max)}</span>
                      )}
                    </span>
                    {m.kind === "limited" ? (
                      <span className="mt-auto h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span
                          className={cn("block h-full rounded-full", m.ratio >= 1 ? "bg-high" : "bg-primary")}
                          style={{ width: `${Math.round(m.ratio * 100)}%` }}
                        />
                      </span>
                    ) : (
                      <span className="mt-auto text-xs text-muted-foreground">{s.noLimit}</span>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {counter0Missing && <p className="mt-2 text-xs text-muted-foreground">{s.todayPartial}</p>}
      </section>

      <section aria-labelledby="tools-title">
        <h2 id="tools-title" className="text-lg font-semibold">
          {s.proTools.title}
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tools.map(({ key, href, Icon }) => (
            <li key={key}>
              <a
                href={href}
                className="flex h-full items-center gap-3 rounded-xl border bg-card p-3 text-sm font-medium hover:border-primary"
              >
                <span className={iconBox}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">{s.proTools.items[key]}</span>
                {!isPro && <Lock className="size-4 shrink-0 text-muted-foreground" aria-label={s.proOnly} />}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="connections-title">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="connections-title" className="text-lg font-semibold">
              {s.connections.title}
            </h2>
            <a href={toolPath(locale as Locale, "watchlist")} className={cn(subtle, "text-sm font-medium")}>
              {s.connections.manage}
            </a>
          </div>
          {!data ? (
            !loadError && <Loader2 className="mt-3 size-4 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : (
            <dl className={cn(card, "mt-3 divide-y px-5 py-1 text-sm")} data-testid="account-connections">
              {connectionRows.map((r) => (
                <div key={r.key} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="flex items-center gap-2 text-muted-foreground">
                    <r.Icon className="size-4" aria-hidden="true" />
                    {r.label}
                  </dt>
                  <dd className={cn("flex items-center gap-1.5 font-medium", !r.on && "text-muted-foreground")}>
                    <span className={cn("size-2 rounded-full", r.on ? "bg-low" : "bg-muted")} aria-hidden="true" />
                    {r.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section aria-labelledby="limits-title">
          <h2 id="limits-title" className="text-lg font-semibold">
            {s.limitsTitle}
          </h2>
          <dl className={cn(card, "mt-3 divide-y px-5 py-1 text-sm")}>
            {LIMIT_ROWS.map((row) => (
              <div key={row} className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">{s.limits[row]}</dt>
                <dd className="font-medium">{limitValue(row)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {loadError && (
        <p role="alert" className="text-sm text-critical">
          {s.loadFailed}
        </p>
      )}

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="flex items-center gap-2 text-lg font-semibold">
          <History className="size-5 text-muted-foreground" aria-hidden="true" />
          {s.historyTitle}
        </h2>
        {!data ? (
          !loadError && <Loader2 className="mt-3 size-4 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : data.events.length === 0 ? (
          <p className={cn(card, "mt-3 text-sm text-muted-foreground")}>{s.historyEmpty}</p>
        ) : (
          <>
            <div
              className="mt-3 overflow-x-auto rounded-2xl border bg-card"
              tabIndex={0}
              role="group"
              aria-labelledby="history-title"
            >
              <table className="w-full text-sm" data-testid="usage-history">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    {(["what", "size", "cost", "when"] as const).map((k) => (
                      <th
                        key={k}
                        scope="col"
                        className={cn("px-4 py-2.5 font-medium", k === "when" ? "text-end" : "text-start")}
                      >
                        {s.historyHead[k]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {events.map((e) => {
                    const Icon = kindIcon(e.kind);
                    return (
                      <tr key={e.at + e.kind}>
                        <td className="px-4 py-2.5">
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            {s.kinds[e.kind] ?? e.kind}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {e.kind === "batch-revoke"
                            ? fill(s.sizeRevokes, { count: number.format(e.wallets) })
                            : fill(s.size, { wallets: number.format(e.wallets), chains: number.format(e.chains) })}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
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
                        <td className="px-4 py-2.5 text-end whitespace-nowrap text-muted-foreground">
                          <time dateTime={e.at} title={dateTime.format(new Date(e.at))}>
                            {relativeTime(e.at, locale)}
                          </time>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.events.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className={cn(buttonVariants({ variant: "outline", size: "md" }), "mt-3")}
                aria-expanded={showAll}
              >
                {showAll ? s.showLess : fill(s.showMore, { count: number.format(data.events.length - 10) })}
              </button>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="payments-title">
        <h2 id="payments-title" className="flex items-center gap-2 text-lg font-semibold">
          <CreditCard className="size-5 text-muted-foreground" aria-hidden="true" />
          {s.paymentsTitle}
        </h2>
        {!data ? null : data.payments.length === 0 ? (
          <p className={cn(card, "mt-3 text-sm text-muted-foreground")}>{s.paymentsEmpty}</p>
        ) : (
          <>
            <div
              className="mt-3 overflow-x-auto rounded-2xl border bg-card"
              tabIndex={0}
              role="group"
              aria-labelledby="payments-title"
            >
              <table className="w-full text-sm" data-testid="payments-list">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    {(["when", "what", "status", "amount"] as const).map((k) => (
                      <th
                        key={k}
                        scope="col"
                        className={cn("px-4 py-2.5 font-medium", k === "amount" ? "text-end" : "text-start")}
                      >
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
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {date.format(new Date(p.paidAt ?? p.createdAt))}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{s.productNames[p.product] ?? p.product}</td>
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
                        <span className="font-medium" dir="ltr">
                          {amountText(p)}
                        </span>
                        <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                          <ChainIcon chain={p.chain} size={12} />
                          {optionOf(p)?.chainName ?? p.chain}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap">
                        <span className="inline-flex items-center gap-4">
                          {txLink(p) && (
                            <a href={txLink(p)!} target="_blank" rel="noopener noreferrer" className={subtle}>
                              {s.viewTx}
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                            </a>
                          )}
                          {p.status === "paid" && (
                            <button type="button" onClick={() => downloadReceipt(p)} className={subtle}>
                              <Download className="size-3.5" aria-hidden="true" />
                              {s.receipt}
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-sm">
              <p className="flex items-center gap-1.5 text-muted-foreground">
                <Receipt className="size-4" aria-hidden="true" />
                {s.invoiceNote}
              </p>
              <p data-testid="payments-total">
                {s.totalPaid} <span className="font-semibold">{usd(totalPaidCents(data.payments))}</span>
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
