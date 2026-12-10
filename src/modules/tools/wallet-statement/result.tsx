"use client";

import { ChevronDown, ExternalLink, Lock, Plus, ShieldCheck, TriangleAlert } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { CopyButton } from "@/components/entity/copy-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { shortenId } from "@/lib/format/amount";
import { numberFormat } from "@/lib/format/intl";
import { checkText } from "@/lib/statement/check-text";
import { browserZone, edgeTimes, statementClock } from "@/lib/statement/clock";
import { amountDigits, fixedAmount, periodText, signed } from "@/lib/statement/present";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import type { StatementParty, StatementView, StatementViewRow } from "@/lib/statement/view";
import { cn } from "@/lib/utils";
import { labelOf } from "../address-book/book";
import { useBook } from "../address-book/store";
import { fill } from "../shared/ui";
import { BalanceChart } from "./chart";
import { Downloads } from "./downloads";
import type { StatementChain } from "./widget";

type Filter = "all" | "received" | "sent" | "fees";
type NameOf = (address: string | null, name: string | null) => string;
const STEP = 100;

const matchesFilter = (r: StatementViewRow, filter: Filter) =>
  filter === "all"
    ? !r.zero
    : filter === "received"
      ? r.in !== "0"
      : filter === "sent"
        ? r.out !== "0"
        : r.kind === "fee" || r.kind === "failed";

/** The finished statement as one document: details, summary and chart, the check, every movement, main other sides. */
export function StatementResultView({
  s,
  common,
  view,
  chain,
  locale,
  buyLinks,
  onNew,
}: {
  s: WalletStatementStrings;
  common: { copy: string; copied: string };
  view: StatementView;
  chain: StatementChain;
  locale: string;
  buyLinks: ReactNode;
  onNew: () => void;
}) {
  const book = useBook();
  const [filter, setFilter] = useState<Filter>("all");
  const [zero, setZero] = useState(false);
  const [shown, setShown] = useState(STEP);
  const native = view.token === null;
  const clock = useMemo(() => statementClock(view, locale, browserZone()), [view, locale]);
  const edges = edgeTimes(view);
  const digits = amountDigits(view);
  const amount = (raw: string) => fixedAmount(raw, view.decimals, locale, digits);
  const count = (n: number) => numberFormat(locale).format(n);
  const dollars = numberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  const usd = (n: number) => (n > 0 && n < 0.005 ? `<${dollars.format(0.01)}` : dollars.format(n));
  const balance = (raw: string | null) => (raw === null ? s.result.unknown : amount(raw));
  const icon = native
    ? `/chains/${chain.key}.svg`
    : chain.tokens.find((t) => t.address.toLowerCase() === view.token!.address.toLowerCase())?.icon;
  const check = checkText(view, s, locale, amount);

  const nameOf: NameOf = (address, name) => {
    if (!address) return s.newContract;
    const own = labelOf(book, address);
    return own ? fill(s.result.ownLabel, { name: own.label }) : (name ?? shortenId(address));
  };

  const rows = useMemo(
    () => view.rows.filter((r) => matchesFilter(r, filter) || (filter === "all" && zero && r.zero)),
    [view.rows, zero, filter],
  );
  const numbers = useMemo(() => {
    const of = (f: Filter) => view.rows.filter((r) => matchesFilter(r, f)).length;
    return {
      all: of("all"),
      received: of("received"),
      sent: of("sent"),
      fees: of("fees"),
      zero: view.rows.filter((r) => r.zero).length,
    };
  }, [view.rows]);
  const visible = rows.slice(0, shown);
  const filters = (
    native ? (["all", "received", "sent", "fees"] as const) : (["all", "received", "sent"] as const)
  ).filter((f) => f === "all" || numbers[f] > 0);
  const part = "border-t border-border px-4 py-4 sm:px-6";
  const numeric = "px-3 py-3 text-end tabular-nums whitespace-nowrap";

  const summary: [string, string][] = [
    [s.result.opening, balance(view.opening)],
    [s.result.totalIn, signed("+", view.totalIn, amount(view.totalIn))],
    [s.result.totalOut, signed("−", view.totalOut, amount(view.totalOut))],
    ...(native ? ([[s.result.feesPaid, signed("−", view.fees, amount(view.fees))]] as [string, string][]) : []),
  ];
  const when = (time: number | null) =>
    time !== null && (
      <time dateTime={new Date(time * 1000).toISOString()}>
        <span className="block">{clock.date(time)}</span>
        <span className="block text-xs font-normal text-muted-foreground">{clock.time(time)}</span>
      </time>
    );
  const edgeRow = (time: number, label: string, value: string | null) => (
    <tr className="border-b border-border bg-muted/60 font-semibold last:border-b-0">
      <td className="px-3 py-3 whitespace-nowrap">{when(time)}</td>
      <td className="px-3 py-3" colSpan={native ? 6 : 5}>
        {label}
      </td>
      <td className={numeric}>{balance(value)}</td>
      <td />
    </tr>
  );

  // Above the statement, where it is seen at once, and again after a long list of movements.
  const newButton = (
    <button
      type="button"
      onClick={onNew}
      className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
    >
      <Plus aria-hidden="true" />
      {s.result.newStatement}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {newButton}
      <section
        aria-labelledby="statement-title"
        className="overflow-hidden rounded-2xl border border-border bg-card"
        data-testid="statement-result"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            {icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={icon} width={44} height={44} alt="" className="size-11 shrink-0 rounded-full" />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold"
              >
                {view.symbol.slice(0, 3)}
              </span>
            )}
            <div className="min-w-0">
              <h2 id="statement-title" className="text-2xl font-bold break-words">
                {fill(s.result.title, { symbol: view.symbol })}
              </h2>
              <p className="text-muted-foreground">{periodText(view.from, view.coveredTo, locale)}</p>
            </div>
          </div>
          {view.full ? (
            <Downloads s={s} view={view} chain={chain} locale={locale} nameOf={nameOf} check={check} clock={clock} />
          ) : (
            <a
              href="#statement-full"
              className={buttonVariants({ variant: "outline", size: "md" })}
              data-testid="downloads-locked"
            >
              <Lock aria-hidden="true" />
              {s.download.locked}
            </a>
          )}
        </header>

        <dl className={cn(part, "grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4")}>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-muted-foreground">{s.result.wallet}</dt>
            <dd className="flex items-center gap-1">
              <span className="technical min-w-0 break-all">{view.wallet}</span>
              <CopyButton
                value={view.wallet}
                label={`${common.copy}: ${s.result.wallet}`}
                copiedLabel={common.copied}
              />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{s.result.network}</dt>
            <dd className="py-2.5 font-medium">{chain.name}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">{view.token ? s.result.contract : s.result.coin}</dt>
            {view.token ? (
              <dd className="flex items-center gap-1">
                <span className="technical" title={view.token.address}>
                  {shortenId(view.token.address)}
                </span>
                <CopyButton
                  value={view.token.address}
                  label={`${common.copy}: ${s.result.contract}`}
                  copiedLabel={common.copied}
                />
              </dd>
            ) : (
              <dd className="py-2.5 font-medium" translate="no">
                {view.symbol}
              </dd>
            )}
          </div>
        </dl>

        <div className={cn(part, "grid gap-8 lg:grid-cols-2")}>
          <div>
            <dl className="tabular-nums" data-testid="statement-summary">
              {summary.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-border py-2.5">
                  <dt>{label}</dt>
                  <dd className="text-end">{value}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-4 border-t-2 border-current py-3 text-lg font-bold">
                <dt>{s.result.closing}</dt>
                <dd className="text-end">{balance(view.closing)}</dd>
              </div>
            </dl>
            {!native && (view.fees !== "0" || view.feesUnread > 0) && (
              <p className="text-sm text-muted-foreground">
                {fill(s.result.feesSeparate, {
                  amount:
                    view.feesUnread > 0 ? s.result.unknown : `${fixedAmount(view.fees, 18, locale, 6)} ${chain.symbol}`,
                })}
              </p>
            )}
          </div>
          {view.chart.length > 1 && <BalanceChart s={s} view={view} locale={locale} amount={amount} />}
        </div>

        <div
          className={cn(part, "flex items-start gap-3", check.tone === "good" ? "bg-low/10" : "bg-medium/10")}
          data-testid="statement-check"
          data-status={view.status}
        >
          {check.tone === "good" ? (
            <ShieldCheck className="size-6 shrink-0 text-low" aria-hidden="true" />
          ) : (
            <TriangleAlert className="size-6 shrink-0 text-medium" aria-hidden="true" />
          )}
          <div>
            <h3 className={cn("font-sans font-semibold", check.tone === "good" ? "text-low" : "text-medium")}>
              {check.title}
            </h3>
            <p className="text-sm">{check.text}</p>
          </div>
        </div>

        <div className={part}>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label={s.result.filter}
              className="inline-flex flex-wrap rounded-xl border border-border p-1"
            >
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f);
                    setShown(STEP);
                  }}
                  className={cn(
                    "min-h-10 rounded-lg px-3 text-sm",
                    filter === f ? "bg-muted font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {fill(s.result[f], { count: count(numbers[f]) })}
                </button>
              ))}
            </div>
            {numbers.zero > 0 && (
              <p className="max-w-xl text-sm text-muted-foreground">
                {fill(s.result.zeroHidden, { count: count(numbers.zero) })}{" "}
                <button
                  type="button"
                  onClick={() => setZero(!zero)}
                  className="font-medium text-primary underline underline-offset-4"
                >
                  {zero ? s.result.hideZero : s.result.showZero}
                </button>
              </p>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">
              {filter === "all" ? s.result.noRows : s.result.noRowsFilter}
            </p>
          ) : (
            <>
              {/* Wide screens: the full table. Phones: two lines per movement, no sideways scrolling. */}
              <div
                className="hidden overflow-x-auto md:block"
                style={{ marginInline: "-0.75rem" }}
                tabIndex={0}
                role="group"
                aria-label={s.document.movements}
              >
                <table className="w-full text-sm" data-testid="statement-table">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      {(["date", "type", "who", "ref"] as const).map((c) => (
                        <th key={c} scope="col" className="px-3 py-2 text-start font-medium">
                          {s.cols[c]}
                        </th>
                      ))}
                      {(["in", "out", ...(native ? (["fee"] as const) : []), "balance", "value"] as const).map((c) => (
                        <th key={c} scope="col" className="px-3 py-2 text-end font-medium">
                          {s.cols[c]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filter === "all" &&
                      view.hiddenRows === 0 &&
                      edgeRow(edges.opening, s.result.opening, view.opening)}
                    {visible.map((r) => {
                      return (
                        <tr key={r.id} className={cn("border-b border-border", r.zero && "text-muted-foreground")}>
                          <td className="px-3 py-3 whitespace-nowrap">{when(r.time)}</td>
                          <td className="px-3 py-3">{s.kinds[r.kind]}</td>
                          <td className="max-w-56 truncate px-3 py-3" title={r.who ?? undefined}>
                            {nameOf(r.who, r.name)}
                          </td>
                          <td className="px-3 py-3">
                            <TxLink s={s} explorer={chain.explorer} hash={r.hash} />
                          </td>
                          <td className={cn(numeric, "text-low")}>{r.in !== "0" && amount(r.in)}</td>
                          <td className={numeric}>{r.out !== "0" && amount(r.out)}</td>
                          {native && <td className={cn(numeric, "text-muted-foreground")}>{r.fee && amount(r.fee)}</td>}
                          <td className={numeric}>{r.balance !== null && amount(r.balance)}</td>
                          <td className={cn(numeric, "text-muted-foreground")}>{r.usd !== null && usd(r.usd)}</td>
                        </tr>
                      );
                    })}
                    {filter === "all" &&
                      visible.length === rows.length &&
                      edgeRow(edges.closing, s.result.closing, view.closing)}
                  </tbody>
                </table>
              </div>
              <ul className="md:hidden" data-testid="statement-list">
                {visible.map((r) => {
                  const moved =
                    r.in !== "0"
                      ? `+${amount(r.in)}`
                      : r.out !== "0"
                        ? `−${amount(r.out)}`
                        : native && r.fee
                          ? `−${amount(r.fee)}`
                          : amount("0");
                  return (
                    <li key={r.id} className="flex justify-between gap-3 border-b border-border py-3 last:border-b-0">
                      <div className="min-w-0">
                        <p className="font-medium">{s.kinds[r.kind]}</p>
                        {r.time !== null && (
                          <p className="text-sm text-muted-foreground">
                            <time dateTime={new Date(r.time * 1000).toISOString()}>{clock.full(r.time)}</time>
                          </p>
                        )}
                        <p className="truncate text-sm text-muted-foreground">{nameOf(r.who, r.name)}</p>
                        <TxLink s={s} explorer={chain.explorer} hash={r.hash} />
                      </div>
                      <div className="shrink-0 text-end tabular-nums">
                        <p className={cn("font-medium", r.in !== "0" && "text-low")}>{moved}</p>
                        <p className="text-sm text-muted-foreground">{r.balance !== null && amount(r.balance)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {visible.length < rows.length && (
                <button
                  type="button"
                  onClick={() => setShown(shown + STEP * 2)}
                  className={cn(buttonVariants({ variant: "outline", size: "md" }), "mt-4 w-full")}
                >
                  <ChevronDown aria-hidden="true" />
                  {fill(s.result.showMore, { count: count(Math.min(STEP * 2, rows.length - visible.length)) })}
                </button>
              )}
              <p className="mt-4 text-xs text-muted-foreground" data-testid="statement-zone">
                {fill(s.result.zone, { zone: clock.zone })} {view.full && s.result.rounded}{" "}
                {view.daysWithoutPrice > 0 && s.result.noPrice}
              </p>
            </>
          )}
        </div>

        {!view.full && (
          <div
            id="statement-full"
            className={cn(part, "flex scroll-mt-24 flex-col items-start gap-3 bg-primary/5")}
            data-testid="statement-locked"
          >
            <h3 className="flex items-center gap-2 font-sans text-lg font-semibold">
              <Lock className="size-5 text-primary" aria-hidden="true" />
              {view.hiddenRows > 0 ? fill(s.locked.title, { count: count(view.hiddenRows) }) : s.locked.downloads}
            </h3>
            <p className="max-w-2xl text-sm text-muted-foreground">{s.locked.text}</p>
            {buyLinks}
          </div>
        )}

        <div className={cn(part, "grid gap-8 md:grid-cols-2")}>
          {(
            [
              [s.result.cameFrom, view.cameFrom, view.totalIn],
              [s.result.wentTo, view.wentTo, view.totalOut],
            ] as const
          ).map(([title, parties, total]) => (
            <Parties
              key={title}
              title={title}
              empty={s.result.nobody}
              parties={parties}
              total={total}
              amount={amount}
              nameOf={nameOf}
            />
          ))}
        </div>
      </section>
      {newButton}
    </div>
  );
}

function TxLink({ s, explorer, hash }: { s: WalletStatementStrings; explorer: string; hash: string }) {
  return (
    <a
      href={`${explorer}/tx/${hash}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={fill(s.result.viewTx, { hash: shortenId(hash) })}
      className="technical inline-flex items-center gap-1 text-sm whitespace-nowrap text-primary hover:underline"
    >
      {shortenId(hash)}
      <ExternalLink className="size-3.5" aria-hidden="true" />
    </a>
  );
}

function Parties({
  title,
  empty,
  parties,
  total,
  amount,
  nameOf,
}: {
  title: string;
  empty: string;
  parties: StatementParty[];
  total: string;
  amount: (raw: string) => string;
  nameOf: NameOf;
}) {
  const share = (raw: string) => (total === "0" ? 0 : Number((BigInt(raw) * 1000n) / BigInt(total)) / 10);
  return (
    <section aria-label={title}>
      <h3 className="mb-3 font-sans font-semibold">{title}</h3>
      {parties.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {parties.map((p) => (
            <li key={p.address}>
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate" title={p.address}>
                  {nameOf(p.address, p.name)}
                </span>
                <span className="tabular-nums">{amount(p.raw)}</span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-1.5 rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(1, share(p.raw))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
