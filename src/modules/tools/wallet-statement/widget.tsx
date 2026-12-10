"use client";

import { Check, Loader2, Lock } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { buttonVariants } from "@/components/ui/button-variants";
import { numberFormat } from "@/lib/format/intl";
import { LIMITS, STATEMENT_MAX_ROWS } from "@/lib/plans/plans";
import { refreshPlan, usePlan } from "@/lib/plans/use-plan";
import { isDay, utcDay } from "@/lib/prices/days";
import { type Period, type PeriodPreset, periodDays, presetPeriod } from "@/lib/statement/periods";
import { dateText, fixedAmount, periodText } from "@/lib/statement/present";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import { STATEMENT_STEPS, type StatementJobAnswer, type StatementView } from "@/lib/statement/view";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { useBook } from "../address-book/store";
import { FieldError, Panel, fill, inputClass } from "../shared/ui";
import { StatementLimitReached, StatementPlanCard } from "./plan-card";
import { StatementResultView } from "./result";

export interface StatementChain {
  key: string;
  name: string;
  symbol: string;
  explorer: string;
  tokens: { symbol: string; address: string; decimals: number; icon: string }[];
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const STORE = "crypy:wallet-statement";
const KEEP_MS = 24 * 3_600_000;
const POLL_MS = 1_200;
const PRESETS: readonly PeriodPreset[] = ["lastMonth", "last30", "lastQuarter", "last12", "custom"];
const NATIVE = "native";
const OTHER = "other";

type Answer<T> = { ok: true; data: T } | { ok: false; code: string };

async function api<T>(url: string, init?: RequestInit): Promise<Answer<T>> {
  try {
    const response = await fetch(url, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
    const json = (await response.json()) as { ok: boolean; data?: T; error?: { code: string } };
    return json.ok && json.data ? { ok: true, data: json.data } : { ok: false, code: json.error?.code ?? "network" };
  } catch {
    return { ok: false, code: "network" };
  }
}

/** The running or finished statement, remembered for 24 hours in this browser (only its random id and its title). */
function remember(id: string | null, title = "") {
  try {
    if (id) window.localStorage.setItem(STORE, JSON.stringify({ id, title, at: Date.now() }));
    else window.localStorage.removeItem(STORE);
  } catch {
    // Storage blocked: the statement still shows in this tab.
  }
}

function remembered(): { id: string; title: string } | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE) ?? "null") as {
      id?: unknown;
      title?: unknown;
      at?: unknown;
    } | null;
    if (!saved || typeof saved.id !== "string" || !/^[0-9a-f]{32}$/.test(saved.id)) return null;
    if (typeof saved.at !== "number" || Date.now() - saved.at > KEEP_MS) return null;
    return { id: saved.id, title: typeof saved.title === "string" ? saved.title.slice(0, 200) : "" };
  } catch {
    return null;
  }
}

/** "Nov 1 – Nov 30"; a period over two years by its months: "Dec 2025 – Dec 2026". */
function rangeText(range: Period, locale: string): string {
  if (range.from.slice(0, 4) === range.to.slice(0, 4))
    return `${dateText(range.from, locale, "short")} – ${dateText(range.to, locale, "short")}`;
  const month = new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "short", year: "numeric" });
  return `${month.format(Date.parse(range.from))} – ${month.format(Date.parse(range.to))}`;
}

type View =
  | { kind: "form" }
  | { kind: "running"; title: string; job: StatementJobAnswer | null }
  | { kind: "problem"; job: StatementJobAnswer }
  | { kind: "done"; view: StatementView };

/**
 * Wallet Statement: form, progress and the finished statement. The server makes it as a job (a few seconds, up to a
 * minute), which goes on when the tab closes; this page follows it and comes back to it for 24 hours.
 */
export function WalletStatementWidget({
  s,
  common,
  chains,
  locale,
  proHref,
  prices,
}: {
  s: WalletStatementStrings;
  common: { copy: string; copied: string };
  chains: StatementChain[];
  locale: string;
  proHref: string;
  prices: { pro: string; single: string };
}) {
  const id = useId();
  const plan = usePlan();
  const book = useBook();
  const { state: walletState, openWallet } = useWallet();
  const [wallet, setWallet] = useState("");
  const [chainKey, setChainKey] = useState(chains[0]!.key);
  const [asset, setAsset] = useState<string>(chains[0]!.tokens[0]?.address ?? NATIVE);
  const [contract, setContract] = useState("");
  const [lookup, setLookup] = useState<{ key: string; name: string | null; symbol: string | null } | null>(null);
  const [held, setHeld] = useState<{ key: string; amounts: Record<string, string> } | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [preset, setPreset] = useState<PeriodPreset>("lastMonth");
  const [custom, setCustom] = useState<Period>({ from: "", to: "" });
  const [single, setSingle] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errors, setErrors] = useState<{ wallet?: string; token?: string; period?: string; form?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "form" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const wantsConnected = useRef(false);

  const chain = chains.find((c) => c.key === chainKey) ?? chains[0]!;
  const connected = walletState.status === "connected" ? (walletState.address ?? null) : null;
  const walletValue = wallet.trim();
  const walletOk = ADDRESS.test(walletValue);
  const contractOk = ADDRESS.test(contract.trim());
  const count = (n: number) => numberFormat(locale).format(n);

  // ---- Following a statement
  const follow = useCallback(
    (jobId: string, title: string) => {
      if (timer.current) clearTimeout(timer.current);
      setView({ kind: "running", title, job: null });
      const tick = async () => {
        const answer = await api<StatementJobAnswer>(`/api/v1/wallet-statements/${jobId}`);
        if (!answer.ok) {
          if (answer.code === "NOT_FOUND") {
            remember(null);
            setErrors({ form: s.errors.lost });
            setView({ kind: "form" });
          } else timer.current = setTimeout(tick, POLL_MS * 3);
          return;
        }
        const job = answer.data;
        if (job.status === "queued" || job.status === "running") {
          setView({ kind: "running", title, job });
          timer.current = setTimeout(tick, POLL_MS);
          return;
        }
        void refreshPlan();
        if (job.status === "done" && job.view) return setView({ kind: "done", view: job.view });
        remember(null);
        if (job.status === "cancelled") {
          setNotice(s.cancelled);
          setView({ kind: "form" });
        } else setView({ kind: "problem", job });
      };
      void tick();
    },
    [s],
  );

  useEffect(() => {
    // Read once on arrival: the day, a link's details (after "?", or after "#" as in the PDF), and a statement started earlier.

    setToday(utcDay(Date.now()));
    const query = new URLSearchParams(window.location.search);
    const params = query.has("wallet") ? query : new URLSearchParams(window.location.hash.slice(1));
    const linked = { wallet: params.get("wallet"), chain: params.get("chain"), token: params.get("token") };
    const linkedChain = chains.find((c) => c.key === linked.chain);
    if (linkedChain) {
      setChainKey(linkedChain.key);
      setAsset(linkedChain.tokens[0]?.address ?? NATIVE);
    }
    if (linked.wallet && ADDRESS.test(linked.wallet)) setWallet(linked.wallet);
    if (linked.token && ADDRESS.test(linked.token)) {
      const wanted = linked.token.toLowerCase();
      const known = (linkedChain ?? chains[0]!).tokens.find((t) => t.address.toLowerCase() === wanted);
      setAsset(known?.address ?? OTHER);
      if (!known) setContract(linked.token);
    }
    if (linked.token === NATIVE) setAsset(NATIVE);
    const [from, to] = [params.get("from") ?? "", params.get("to") ?? ""];
    if (isDay(from) && isDay(to)) {
      setPreset("custom");
      setCustom({ from, to });
    }
    const saved = linked.wallet ? null : remembered();
    if (saved) follow(saved.id, saved.title);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [chains, follow]);

  // Connecting never signs anything: it only fills in the address the person asked to use.
  useEffect(() => {
    if (!wantsConnected.current || !connected) return;
    wantsConnected.current = false;

    setWallet(connected);
  }, [connected]);

  // ---- What the wallet holds now, next to each choice (a help, so a failed read shows nothing)
  const heldKey = walletOk ? `${chainKey}:${walletValue.toLowerCase()}` : null;
  useEffect(() => {
    if (!heldKey) return;
    let current = true;
    const wait = setTimeout(async () => {
      const answer = await api<{ rows: { native: string | null; tokens: (string | null)[] }[] }>(
        "/api/v1/batch-balances",
        {
          method: "POST",
          body: JSON.stringify({
            chain: chain.key,
            addresses: [walletValue],
            tokens: chain.tokens.map((t) => t.address),
          }),
        },
      );
      const row = answer.ok ? answer.data.rows?.[0] : undefined;
      if (!current || !row) return;
      const amounts: Record<string, string> = {};
      if (row.native) amounts[NATIVE] = row.native;
      chain.tokens.forEach((t, i) => {
        if (row.tokens[i]) amounts[t.address] = row.tokens[i]!;
      });
      setHeld({ key: heldKey, amounts });
    }, 500);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [heldKey, chain, walletValue]);

  // ---- The pasted token's name
  const lookupKey = asset === OTHER && contractOk ? `${chainKey}:${contract.trim().toLowerCase()}` : null;
  useEffect(() => {
    if (!lookupKey) return;
    let current = true;
    const wait = setTimeout(async () => {
      const answer = await api<{ token: { name: string | null; symbol: string | null } | null }>(
        `/api/v1/token-info?chain=${chainKey}&address=${contract.trim()}`,
      );
      if (!current) return;
      const token = answer.ok ? answer.data.token : null;
      setLookup({ key: lookupKey, name: token?.name ?? null, symbol: token?.symbol ?? null });
      setErrors((e) => ({ ...e, token: answer.ok && !token ? s.problems["not-token"] : undefined }));
    }, 400);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [lookupKey, chainKey, contract, s]);

  // ---- Period and plan
  const period: Period | null = today ? (preset === "custom" ? custom : presetPeriod(preset, today)) : null;
  const yesterday = today ? utcDay(Date.parse(`${today}T00:00:00Z`) - 86_400_000) : "";
  const periodOk =
    !!period && isDay(period.from) && isDay(period.to) && period.from <= period.to && period.to <= yesterday;
  const isPro = plan.tier === "pro";
  const useSingle = single && !isPro && plan.statementCredits > 0;
  const maxDays = useSingle ? LIMITS.pro.statementDays : plan.limits.statementDays;
  const tooLong = periodOk && periodDays(period) > maxDays;

  const assetSymbol = () => {
    if (asset === NATIVE) return chain.symbol;
    if (asset !== OTHER) return chain.tokens.find((t) => t.address === asset)?.symbol ?? "";
    return (lookup?.key === lookupKey && lookup?.symbol) || s.tokenLabel;
  };

  const start = async () => {
    setNotice(null);
    const next: typeof errors = {};
    if (!walletOk) next.wallet = s.errors.wallet;
    if (asset === OTHER && !contractOk) next.token = s.errors.token;
    if (!periodOk) next.period = s.errors.dates;
    setErrors(next);
    if (Object.keys(next).length > 0 || !period) return;
    setStarting(true);
    const answer = await api<{
      id?: string;
      refused?: string;
      days?: number;
      perDay?: number;
      rows?: number;
      resetsAt?: string;
    }>("/api/v1/wallet-statements", {
      method: "POST",
      body: JSON.stringify({
        chain: chain.key,
        wallet: walletValue,
        token: asset === NATIVE ? null : asset === OTHER ? contract.trim() : asset,
        ...period,
        single: useSingle,
      }),
    });
    setStarting(false);
    if (!answer.ok)
      return setErrors({ form: answer.code === "RATE_LIMITED" ? s.errors.rateLimited : s.errors.network });
    const { id: jobId, refused } = answer.data;
    if (jobId && (!refused || refused === "active")) {
      // An earlier one still running is shown instead, under its own title.
      const title = refused
        ? (remembered()?.title ?? "")
        : `${assetSymbol()}, ${chain.name}, ${periodText(period.from, period.to, locale)}`;
      remember(jobId, title);
      follow(jobId, title);
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const template = s.errors[refused as keyof typeof s.errors] ?? s.errors.network;
    setErrors({
      form: fill(template, {
        days: answer.data.days ?? 0,
        perDay: answer.data.perDay ?? 0,
        rows: count(answer.data.rows ?? 0),
        time: answer.data.resetsAt?.slice(11, 16) ?? "00:00",
      }),
    });
    void refreshPlan();
  };

  const backToForm = () => {
    remember(null);
    setErrors({});
    setView({ kind: "form" });
  };

  /** "New statement": the same wallet and coin stay filled in, so changing one thing is enough. */
  const startAnother = (last: StatementView) => {
    const address = last.token?.address.toLowerCase();
    const known = chains.find((c) => c.key === last.chain)?.tokens.find((t) => t.address.toLowerCase() === address);
    setWallet(last.wallet);
    setChainKey(last.chain);
    setAsset(address ? (known?.address ?? OTHER) : NATIVE);
    setContract(address && !known ? last.token!.address : "");
    backToForm();
    // The form is much shorter than a statement: without this the page would stay at its end.
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  };

  const singleHref = `${proHref}?product=statement#buy`;
  const buyLinks = (
    <div className="flex flex-wrap gap-2">
      <a href={proHref} className={buttonVariants({ size: "md" })}>
        {fill(s.getPro, { price: prices.pro })}
      </a>
      <a href={singleHref} className={buttonVariants({ variant: "outline", size: "md" })}>
        {fill(s.buySingle, { price: prices.single })}
      </a>
    </div>
  );

  // Today's statements are used: the next steps take the button's place (the server refuses another one anyway).
  const usedUp = plan.loaded && !useSingle && (plan.today.statements ?? 0) >= plan.limits.statementsPerDay;
  const planCard = (
    <StatementPlanCard s={s} plan={plan} proHref={proHref} singleHref={singleHref} prices={prices} locale={locale} />
  );

  const choice = (on: boolean) =>
    cn(
      "flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-start text-sm transition-colors",
      on ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
    );
  const stepTitle = (n: number, text: string, hint?: string) => (
    <div className="mb-3 flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
      >
        {n}
      </span>
      <h2 className="font-sans text-lg font-semibold">{text}</h2>
      {hint && <span className="ms-auto text-sm text-muted-foreground">{hint}</span>}
    </div>
  );

  const form = () => {
    const amounts = held?.key === heldKey ? held?.amounts : undefined;
    const saved = book.entries.filter((e) => ADDRESS.test(e.address));
    const assets = [
      ...chain.tokens.map((t) => ({ key: t.address, symbol: t.symbol, icon: t.icon, decimals: t.decimals })),
      { key: NATIVE, symbol: chain.symbol, icon: `/chains/${chain.key}.svg`, decimals: 18 },
    ];
    return (
      <form
        className="flex flex-col gap-4"
        data-testid="statement-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        {notice && (
          <p role="status" className="rounded-xl border bg-muted px-4 py-3 text-sm">
            {notice}
          </p>
        )}
        <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Panel>
            {stepTitle(1, s.steps.wallet, s.anyAddress)}
            <input
              value={wallet}
              onChange={(e) => {
                setWallet(e.target.value);
                setErrors((old) => ({ ...old, wallet: undefined }));
              }}
              placeholder={s.walletPlaceholder}
              aria-label={s.walletLabel}
              aria-invalid={!!errors.wallet || undefined}
              aria-describedby={`${id}-wallet-error`}
              spellCheck={false}
              autoComplete="off"
              dir="ltr"
              className={cn(inputClass, "technical text-sm sm:text-base")}
            />
            <FieldError id={`${id}-wallet-error`}>{errors.wallet}</FieldError>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={buttonVariants({ variant: "outline", size: "md" })}
                onClick={() => {
                  if (connected) return setWallet(connected);
                  wantsConnected.current = true;
                  openWallet();
                }}
              >
                {s.useConnected}
              </button>
              {saved.length > 0 && (
                <select
                  aria-label={s.savedWallets}
                  value=""
                  onChange={(e) => e.target.value && setWallet(e.target.value)}
                  className="h-11 max-w-full rounded-lg border border-border bg-background px-3 text-sm font-medium"
                >
                  <option value="">{s.savedWallets}</option>
                  {saved.map((e) => (
                    <option key={e.address} value={e.address}>
                      {e.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="mt-6">{stepTitle(2, s.steps.asset)}</div>
            <div role="group" aria-label={s.network} className="mb-3 flex flex-wrap gap-2">
              {chains.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={c.key === chainKey}
                  onClick={() => {
                    setChainKey(c.key);
                    if (asset === NATIVE || asset === OTHER) return;
                    const symbol = chain.tokens.find((t) => t.address === asset)?.symbol;
                    setAsset(c.tokens.find((t) => t.symbol === symbol)?.address ?? NATIVE);
                  }}
                  className={cn(choice(c.key === chainKey), "w-auto font-semibold")}
                >
                  <ChainIcon chain={c.key} size={22} />
                  {c.name}
                </button>
              ))}
            </div>
            <div role="group" aria-label={s.steps.asset} className="flex flex-col gap-2">
              {assets.map((t) => {
                const raw = amounts?.[t.key];
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={asset === t.key}
                    onClick={() => setAsset(t.key)}
                    className={choice(asset === t.key)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={t.icon} width={24} height={24} alt="" className="size-6 rounded-full" />
                    <span className="font-semibold" translate="no">
                      {t.symbol}
                    </span>
                    {raw && (
                      <span className="ms-auto text-muted-foreground tabular-nums">
                        {fill(s.held, {
                          amount: fixedAmount(raw, t.decimals, locale, raw === "0" ? 0 : t.key === NATIVE ? 4 : 2),
                        })}
                      </span>
                    )}
                  </button>
                );
              })}
              <input
                value={contract}
                onFocus={() => setAsset(OTHER)}
                onChange={(e) => {
                  setContract(e.target.value);
                  setAsset(OTHER);
                  setErrors((old) => ({ ...old, token: undefined }));
                }}
                placeholder={s.tokenPlaceholder}
                aria-label={s.tokenLabel}
                aria-invalid={(asset === OTHER && !!errors.token) || undefined}
                aria-describedby={`${id}-token-note`}
                spellCheck={false}
                autoComplete="off"
                dir="ltr"
                className={cn(inputClass, "technical text-sm", asset === OTHER && "border-primary")}
              />
              <div id={`${id}-token-note`} className="text-sm text-muted-foreground empty:hidden" aria-live="polite">
                {asset !== OTHER ? null : errors.token ? (
                  <span className="text-critical">{errors.token}</span>
                ) : lookupKey && lookup?.key !== lookupKey ? (
                  s.tokenChecking
                ) : lookupKey && lookup?.symbol ? (
                  fill(s.tokenFound, { name: lookup.name ?? lookup.symbol, symbol: lookup.symbol })
                ) : null}
              </div>
            </div>
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel>
              {stepTitle(3, s.steps.period, s.utcDays)}
              <div role="group" aria-label={s.steps.period} className="flex flex-col gap-2">
                {PRESETS.map((p) => {
                  const range = p !== "custom" && today ? presetPeriod(p, today) : null;
                  const needsPro = range !== null && periodDays(range) > maxDays;
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={preset === p}
                      onClick={() => {
                        if (p === "custom" && period && !custom.from) setCustom(period);
                        setPreset(p);
                        setErrors((old) => ({ ...old, period: undefined }));
                      }}
                      className={choice(preset === p)}
                    >
                      <span className="font-semibold">{s.presets[p]}</span>
                      {needsPro ? (
                        <span className="ms-auto inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                          <Lock className="size-3" aria-hidden="true" />
                          {s.pro}
                        </span>
                      ) : (
                        <span className="ms-auto text-end text-muted-foreground">
                          {range ? rangeText(range, locale) : p === "custom" && s.customHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {preset === "custom" && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {(["from", "to"] as const).map((end) => (
                    <label key={end} className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
                      {s[end]}
                      <input
                        type="date"
                        value={custom[end]}
                        max={yesterday}
                        onChange={(e) => {
                          setCustom((old) => ({ ...old, [end]: e.target.value }));
                          setErrors((old) => ({ ...old, period: undefined }));
                        }}
                        className={cn(inputClass, "min-w-0 px-3 text-sm")}
                      />
                    </label>
                  ))}
                </div>
              )}
              <FieldError id={`${id}-period-error`}>{errors.period}</FieldError>
            </Panel>
            <Panel className="flex flex-col gap-3">
              {!isPro && plan.statementCredits > 0 && (
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={single}
                    onChange={(e) => setSingle(e.target.checked)}
                    className="size-5 accent-primary"
                  />
                  {fill(s.singlesLeft, { count: plan.statementCredits })}
                </label>
              )}
              {tooLong ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-4"
                  data-testid="statement-needs-full"
                  role="status"
                >
                  <div className="max-w-xl">
                    <p className="font-semibold">{s.longPeriod.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {fill(s.longPeriod.text, { days: plan.limits.statementDays })}
                    </p>
                  </div>
                  {!isPro && buyLinks}
                </div>
              ) : usedUp ? (
                <StatementLimitReached s={s} plan={plan} proHref={proHref} singleHref={singleHref} prices={prices} />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-muted-foreground">{s.timeHint}</p>
                  <button
                    type="submit"
                    // Off until the page's code runs (a moment on slow phones): a press before that would do nothing.
                    disabled={starting || !today}
                    className={cn(buttonVariants({ size: "xl" }), "w-full")}
                  >
                    {starting && <Loader2 className="animate-spin" aria-hidden="true" />}
                    {starting ? s.starting : s.create}
                  </button>
                </div>
              )}
              <FieldError id={`${id}-form-error`}>{errors.form}</FieldError>
            </Panel>
          </div>
        </div>
        {planCard}
      </form>
    );
  };

  const problem = (job: StatementJobAnswer) => {
    const busyForPro = (job.transactions ?? 0) > STATEMENT_MAX_ROWS.full;
    // The details are gone after a reload: then only "Change the details" makes sense.
    const canRetry = (job.problem === "no-data" || job.problem === "error") && walletOk && periodOk;
    const key = job.problem === "too-large" && busyForPro ? "too-large-full" : (job.problem ?? "error");
    return (
      <Panel className="flex flex-col items-start gap-3" data-testid="statement-problem">
        <h2 className="font-sans text-lg font-semibold">{s.problems.title}</h2>
        <p role="alert">{fill(s.problems[key], { count: count(job.transactions ?? 0) })}</p>
        <p className="text-sm text-muted-foreground">{s.problems.notCounted}</p>
        <div className="flex flex-wrap gap-2">
          {canRetry && (
            <button
              type="button"
              onClick={() => {
                backToForm();
                void start();
              }}
              className={buttonVariants({ size: "md" })}
            >
              {s.problems.retry}
            </button>
          )}
          <button
            type="button"
            onClick={backToForm}
            className={buttonVariants({ size: "md", variant: canRetry ? "outline" : "default" })}
          >
            {s.problems.back}
          </button>
          {key === "too-large" && !isPro && (
            <a href={singleHref} className={buttonVariants({ variant: "outline", size: "md" })}>
              {fill(s.buySingle, { price: prices.single })}
            </a>
          )}
        </div>
      </Panel>
    );
  };

  return (
    <div ref={top} className="scroll-mt-24" data-testid="wallet-statement">
      {view.kind === "done" ? (
        <StatementResultView
          s={s}
          common={common}
          view={view.view}
          chain={chains.find((c) => c.key === view.view.chain) ?? chain}
          locale={locale}
          buyLinks={buyLinks}
          onNew={() => startAnother(view.view)}
        />
      ) : view.kind === "running" ? (
        <Progress s={s} title={view.title} job={view.job} count={count} />
      ) : view.kind === "problem" ? (
        problem(view.job)
      ) : (
        form()
      )}
    </div>
  );
}

function Progress({
  s,
  title,
  job,
  count,
}: {
  s: WalletStatementStrings;
  title: string;
  job: StatementJobAnswer | null;
  count: (n: number) => string;
}) {
  const [cancelling, setCancelling] = useState(false);
  const at = job ? (STATEMENT_STEPS as readonly string[]).indexOf(job.step) : -1;
  return (
    <Panel className="flex flex-col gap-5" data-testid="statement-progress">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-lg font-semibold">{title || s.starting}</h2>
        <button
          type="button"
          disabled={cancelling || !job}
          onClick={async () => {
            setCancelling(true);
            const answer = await api(`/api/v1/wallet-statements/${job!.id}`, { method: "DELETE" });
            if (!answer.ok) setCancelling(false);
          }}
          className={buttonVariants({ variant: "outline", size: "md" })}
        >
          {s.progress.cancel}
        </button>
      </div>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${Math.max(4, ((at + 0.5) / STATEMENT_STEPS.length) * 100)}%` }}
        />
      </div>
      {job?.status === "queued" ? (
        <p role="status">{fill(s.progress.queued, { position: job.position ?? 1 })}</p>
      ) : (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {STATEMENT_STEPS.map((step, i) => (
            <li
              key={step}
              aria-current={i === at ? "step" : undefined}
              className={cn("flex items-center gap-3 text-sm", i > at && "text-muted-foreground")}
            >
              {i < at ? (
                <Check className="size-5 text-low" aria-hidden="true" />
              ) : i === at ? (
                <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
              ) : (
                <span aria-hidden="true" className="grid size-5 place-items-center">
                  <span className="size-2 rounded-full bg-border" />
                </span>
              )}
              {i === 0 && job?.found != null ? fill(s.progress.found, { count: count(job.found) }) : s.progress[step]}
            </li>
          ))}
        </ol>
      )}
      <p className="text-sm text-muted-foreground">{s.progress.keeps}</p>
    </Panel>
  );
}
