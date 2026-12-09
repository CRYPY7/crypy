"use client";

import { Calculator, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type enMessages from "@/../messages/en.json";
import { ProLockedLink } from "@/components/plans/pro-locked";
import { buttonVariants } from "@/components/ui/button-variants";
import { shortenId } from "@/lib/format/amount";
import { formatUsd } from "@/lib/format/money";
import { type ChainPnl, PNL_RANGES, PNL_RANGE_DAYS, type PnlRange, combinePnl } from "@/lib/portfolio/realized";
import { cn } from "@/lib/utils";
import { Panel, fill } from "../shared/ui";

export type RealizedStrings = (typeof enMessages)["utilities"]["realizedPnl"];

/** One wallet on one network. */
export interface PnlSource {
  wallet: string;
  chain: string;
}

type Answer =
  | ({ status: "ok"; pending: boolean } & ChainPnl)
  | { status: "no-index" | "no-archive" | "unsupported" | "locked" | "error" };

type View =
  | { kind: "idle" }
  /** Answers so far (rows stream in as each wallet and network is read); `busy` while some are still read. */
  | {
      kind: "done";
      range: PnlRange;
      answers: { source: PnlSource; answer: Answer }[];
      busy: boolean;
      done: number;
      total: number;
    };

const PARALLEL = 2;
const RETRIES = 6;
const RETRY_MS = 5_000;

async function ask(source: PnlSource, range: PnlRange, own: string[], extra: string | null): Promise<Answer> {
  try {
    const response = await fetch(`/api/v1/address/${source.wallet}/realized`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ chain: source.chain, range, own: own.filter((w) => w !== source.wallet), extra }),
    });
    const json = (await response.json()) as { ok: boolean; data?: Answer };
    return json.ok && json.data ? json.data : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

/**
 * Realized profit and loss (F-097): what the saved wallets bought and sold during a period and the profit or loss
 * already taken (average cost, daily closing prices). Started by a click; free plans see the last 7 days, Pro 30 and
 * 90 days. An estimate, not tax advice; every figure's method is shown.
 */
export function RealizedPnl({
  s,
  sources,
  wallets,
  locale,
  chainNames,
  maxDays,
  extra,
  proHref,
}: {
  s: RealizedStrings;
  sources: PnlSource[];
  /** Every saved wallet (transfers between them are moves). */
  wallets: string[];
  locale: string;
  chainNames: Record<string, string>;
  /** The plan's longest period (`realizedPnlDays`). */
  maxDays: number;
  extra: string | null;
  proHref: string;
}) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const [range, setRange] = useState<PnlRange>("7d");
  const run = useRef(0);
  useEffect(() => () => void (run.current += 1), []);

  const load = async (chosen: PnlRange) => {
    const id = ++run.current;
    setRange(chosen);
    const answers = new Map<PnlSource, Answer>();
    let done = 0;
    const show = (busy: boolean) =>
      id === run.current &&
      setView({
        kind: "done",
        range: chosen,
        answers: sources.flatMap((source) => (answers.has(source) ? [{ source, answer: answers.get(source)! }] : [])),
        busy,
        done,
        total: sources.length,
      });
    show(true);
    const queue = [...sources];
    const worker = async () => {
      while (queue.length) {
        const source = queue.shift()!;
        answers.set(source, await ask(source, chosen, wallets, extra));
        done++;
        show(true);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    show(false);
    // Older days' prices are worked out a few at a time on the server: ask again for those still waiting.
    for (let tryNo = 0; tryNo < RETRIES; tryNo++) {
      const waiting = sources.filter((src) => {
        const a = answers.get(src);
        return a?.status === "ok" && a.pending;
      });
      if (waiting.length === 0 || id !== run.current) return;
      await new Promise((r) => setTimeout(r, RETRY_MS));
      for (const src of waiting) answers.set(src, await ask(src, chosen, wallets, extra));
      show(false);
    }
  };

  const busy = view.kind === "done" && view.busy;
  return (
    <Panel className="flex flex-col gap-3" data-testid="realized-pnl">
      <div className="flex items-center gap-2">
        <Calculator className="size-[18px] text-primary" aria-hidden="true" />
        <h2 className="font-sans text-lg font-semibold">{s.title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{sources.length === 0 ? s.empty : s.intro}</p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={s.rangeLabel}>
        {PNL_RANGES.map((r) =>
          PNL_RANGE_DAYS[r] > maxDays ? (
            <ProLockedLink
              key={r}
              href={proHref}
              label={s.ranges[r]}
              badge={s.pro}
              testId={`pnl-locked-${r}`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
            />
          ) : (
            <button
              key={r}
              type="button"
              disabled={busy || sources.length === 0}
              aria-pressed={view.kind === "done" && !view.busy && range === r}
              onClick={() => void load(r)}
              className={cn(
                buttonVariants({ variant: view.kind === "done" && range === r ? "default" : "outline", size: "sm" }),
              )}
            >
              {s.ranges[r]}
            </button>
          ),
        )}
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {fill(s.reading, { done: view.done, total: view.total })}
          </span>
        )}
      </div>
      {maxDays < PNL_RANGE_DAYS["30d"] && <p className="text-xs text-muted-foreground">{s.preview}</p>}
      {view.kind === "done" && view.answers.length > 0 && (
        <Result s={s} view={view} locale={locale} chainNames={chainNames} />
      )}
    </Panel>
  );
}

function Result({
  s,
  view,
  locale,
  chainNames,
}: {
  s: RealizedStrings;
  view: Extract<View, { kind: "done" }>;
  locale: string;
  chainNames: Record<string, string>;
}) {
  const ok = view.answers.filter(
    (a): a is { source: PnlSource; answer: Extract<Answer, { status: "ok" }> } => a.answer.status === "ok",
  );
  const failed = view.answers.filter((a) => a.answer.status !== "ok");
  const all = combinePnl(ok.map((a) => a.answer));
  const pending = ok.some((a) => a.answer.pending);
  const usd = (v: number) => formatUsd(v, locale);
  const signed = (v: number) => `${v < 0 ? "−" : "+"}${usd(Math.abs(v))}`;
  const amount = (v: number) => new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(v);
  const traded = all.rows.filter((r) => r.bought > 0 || r.sold > 0);
  const liquidity = all.rows.filter((r) => r.liquidityIn > 0 || r.liquidityOut > 0 || r.minted > 0);
  const unknown = all.rows.filter((r) => r.costUnknown).length;
  // Sales that count in the total: a price on both sides and a known cost. Without any, there is no total to show.
  const sold = all.rows.filter((r) => r.sold > 0);
  const counted = sold.filter((r) => r.proceeds !== null && !r.costUnknown).length;
  const noPriceSales = sold.filter((r) => r.proceeds === null).length;

  return (
    <div className="flex flex-col gap-3" data-testid="pnl-result">
      <div className="flex flex-wrap items-baseline gap-x-3">
        {counted > 0 ? (
          <span
            className={cn("text-2xl font-bold tabular-nums", all.realized < 0 ? "text-critical" : "text-low")}
            data-testid="pnl-total"
          >
            {signed(all.realized)}
          </span>
        ) : (
          <span className="text-2xl font-bold text-muted-foreground" data-testid="pnl-total">
            {sold.length > 0 ? s.noPriceTotal : s.noSalesTotal}
          </span>
        )}
        <span className="text-sm text-muted-foreground">{fill(s.total, { swaps: all.swaps })}</span>
      </div>
      <p className="text-xs text-muted-foreground" data-testid="pnl-how">
        {fill(s.totalHow, { counted, noPrice: noPriceSales, unknown })}
        {(all.liquidityTxs > 0 || all.mints > 0) &&
          ` ${fill(s.keptApart, { liquidity: all.liquidityTxs, mints: all.mints })}`}
      </p>

      {pending && (
        <p role="status" className="text-xs text-muted-foreground">
          {s.pending}
        </p>
      )}
      {traded.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm" data-testid="pnl-table">
            <thead className="border-y border-border text-muted-foreground">
              <tr>
                <th className="px-2 py-2 text-start font-medium">{s.colToken}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colBought}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colSold}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colRealized}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {traded.slice(0, 20).map((r) => (
                <tr key={`${r.chain}:${r.token}`} data-testid="pnl-row">
                  <td className="px-2 py-2">
                    <bdi className="font-medium">
                      {r.token === "native" ? r.symbol : r.symbol || shortenId(r.token)}
                    </bdi>
                    <span className="block text-xs text-muted-foreground">{chainNames[r.chain] ?? r.chain}</span>
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {r.bought > 0 ? amount(r.bought) : "—"}
                    {r.bought > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {r.boughtCost === null ? s.noPrice : usd(r.boughtCost)}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {r.sold > 0 ? amount(r.sold) : "—"}
                    {r.sold > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {r.proceeds === null ? s.noPrice : usd(r.proceeds)}
                      </span>
                    )}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 text-end tabular-nums",
                      r.sold > 0 && r.proceeds !== null && (r.realized < 0 ? "text-critical" : "text-low"),
                    )}
                  >
                    {r.sold === 0 ? (
                      "—"
                    ) : r.proceeds === null ? (
                      <span className="text-muted-foreground">{s.noPrice}</span>
                    ) : (
                      signed(r.realized)
                    )}
                    {r.costUnknown && <span className="block text-xs text-muted-foreground">{s.costUnknown}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{s.noSwaps}</p>
      )}
      {liquidity.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="pnl-liquidity">
          <h3 className="text-sm font-semibold">{s.liquidityTitle}</h3>
          <p className="text-xs text-muted-foreground">{s.liquidityNote}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="border-y border-border text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 text-start font-medium">{s.colToken}</th>
                  <th className="px-2 py-2 text-end font-medium">{s.colAdded}</th>
                  <th className="px-2 py-2 text-end font-medium">{s.colRemoved}</th>
                  <th className="px-2 py-2 text-end font-medium">{s.colMinted}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {liquidity.slice(0, 20).map((r) => (
                  <tr key={`${r.chain}:${r.token}`}>
                    <td className="px-2 py-2">
                      <bdi className="font-medium">
                        {r.token === "native" ? r.symbol : r.symbol || shortenId(r.token)}
                      </bdi>
                      <span className="block text-xs text-muted-foreground">{chainNames[r.chain] ?? r.chain}</span>
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">
                      {r.liquidityIn > 0 ? amount(r.liquidityIn) : "—"}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">
                      {r.liquidityOut > 0 ? amount(r.liquidityOut) : "—"}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">{r.minted > 0 ? amount(r.minted) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
        <li>{s.method}</li>
        <li>{s.estimate}</li>
        {unknown > 0 && <li>{fill(s.unknownNote, { count: unknown })}</li>}
        {all.possibleSales.count > 0 && (
          <li data-testid="pnl-possible">
            {fill(s.possibleSales, { count: all.possibleSales.count, usd: usd(all.possibleSales.usd) })}
          </li>
        )}
        {all.unpricedLegs > 0 && <li>{fill(s.unpriced, { count: all.unpricedLegs })}</li>}
        {all.partial && <li>{s.partial}</li>}
        {failed.map(({ source, answer }) => (
          <li key={`${source.wallet}:${source.chain}`} className="text-high">
            {fill(answer.status === "no-archive" ? s.noArchive : answer.status === "no-index" ? s.noIndex : s.failed, {
              wallet: shortenId(source.wallet),
              chain: chainNames[source.chain] ?? source.chain,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}
