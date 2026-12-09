"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { toEventSelector } from "viem";
import { buttonVariants } from "@/components/ui/button-variants";
import type { AbiField } from "@/lib/contracts/abi";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Panel, fill, inputClass } from "../shared/ui";
import type { ChainInfo, ContractReaderStrings, Loaded } from "./types";
import { AMOUNT_NAME, type AmountInfo, ValueView, formatUnits } from "./values";

interface Row {
  block: number;
  logIndex: number;
  tx: string;
  time: number | null;
  name: string | null;
  signature: string | null;
  topic0: string | null;
  fields: AbiField[];
}

interface Page {
  rows: Row[];
  from: number;
  to: number;
  cursor: string | null;
  gaps: number;
  full: boolean;
}

function short(value: string): string {
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function csvCell(text: string): string {
  // Spreadsheet formulas in third-party text are neutralised.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function plain(field: AbiField): string {
  const v = field.value;
  switch (v.kind) {
    case "address":
    case "bytes":
    case "string":
    case "number":
      return v.value;
    case "bool":
      return String(v.value);
    default:
      return JSON.stringify(v);
  }
}

/**
 * Events tab (design canvas "Events"): the contract's events decoded with its verified ABI, newest first. Free: the
 * newest 50 of the last 5,000 blocks, filtered by event type. Pro: an address filter, any block range, more pages
 * and CSV. Approval events link to the owner's approvals page.
 */
export default function EventsTab({
  loaded,
  chain,
  token,
  strings,
  locale,
}: {
  loaded: Loaded;
  chain: ChainInfo;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
}) {
  const e = strings.events;
  const id = useId();
  const options = useMemo(
    () =>
      loaded.events.flatMap((event) => {
        try {
          return [{ topic: toEventSelector(event), name: event.name }];
        } catch {
          return [];
        }
      }),
    [loaded.events],
  );
  const [topic, setTopic] = useState("");
  const [involving, setInvolving] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (cursor: string | null) => {
    setBusy(true);
    setError(null);
    const params = new URLSearchParams({ chain: loaded.chain, address: loaded.address });
    if (topic) params.set("event", topic);
    if (involving.trim()) params.set("involving", involving.trim());
    if (from.trim()) params.set("from", from.trim());
    if (to.trim()) params.set("to", to.trim());
    if (cursor) params.set("cursor", cursor);
    try {
      const response = await fetch(`/api/v1/contract/events?${params}`);
      const body = (await response.json()) as { ok: boolean; data?: Page; error?: { code?: string } };
      if (!body.ok || !body.data) {
        setError(body.error?.code === "FORBIDDEN" ? e.proNote : e.error);
        return;
      }
      const data = body.data;
      setPage((prev) => (cursor && prev ? { ...data, rows: [...prev.rows, ...data.rows] } : data));
    } catch {
      setError(e.error);
    } finally {
      setBusy(false);
    }
  };

  const valueStrings = {
    withDecimals: strings.withDecimals,
    raw: strings.cards.raw,
    contractTag: strings.cards.contractTag,
    walletTag: strings.cards.walletTag,
  };
  const full = page?.full ?? false;
  const date = (time: number | null) =>
    time
      ? new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "UTC" }).format(time * 1000)
      : "—";

  const exportCsv = () => {
    if (!page) return;
    const head = ["block", "log_index", "time_utc", "transaction", "event", "details"];
    const lines = page.rows.map((r) =>
      [
        String(r.block),
        String(r.logIndex),
        r.time ? new Date(r.time * 1000).toISOString() : "",
        r.tx,
        r.signature ?? r.topic0 ?? "",
        r.fields.map((f) => `${f.name}=${plain(f)}`).join("; "),
      ]
        .map(csvCell)
        .join(","),
    );
    const url = URL.createObjectURL(new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${loaded.address}-events.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return (
    <Panel className="flex flex-col gap-4" data-testid="events-tab">
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void search(null);
        }}
      >
        <div>
          <label htmlFor={`${id}-event`} className="mb-1.5 block text-sm font-medium">
            {e.event}
          </label>
          <select id={`${id}-event`} value={topic} onChange={(ev) => setTopic(ev.target.value)} className={inputClass}>
            <option value="">{fill(e.all, { count: options.length })}</option>
            {options.map((o) => (
              <option key={o.topic} value={o.topic}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-involving`} className="mb-1.5 flex items-center gap-2 text-sm font-medium">
            {e.involving}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {strings.toolbar.pro}
            </span>
          </label>
          <input
            id={`${id}-involving`}
            dir="ltr"
            autoComplete="off"
            placeholder="0x…"
            value={involving}
            onChange={(ev) => setInvolving(ev.target.value)}
            className={cn(inputClass, "technical text-sm")}
          />
        </div>
        <div className="sm:col-span-2">
          <p className="mb-1.5 flex items-center gap-2 text-sm font-medium">
            {e.blocks}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {strings.toolbar.pro}
            </span>
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              aria-label={e.from}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              placeholder={e.lastBlocks}
              value={from}
              onChange={(ev) => setFrom(ev.target.value)}
              className={cn(inputClass, "technical text-sm")}
            />
            <input
              aria-label={e.to}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              placeholder={e.to}
              value={to}
              onChange={(ev) => setTo(ev.target.value)}
              className={cn(inputClass, "technical text-sm")}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" disabled={busy} className={buttonVariants({ variant: "default", size: "md" })}>
            {busy ? e.loading : e.show}
          </button>
          <button
            type="button"
            disabled={!page || !full || page.rows.length === 0}
            onClick={exportCsv}
            className={buttonVariants({ variant: "outline", size: "md" })}
          >
            {e.csv}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {strings.toolbar.pro}
            </span>
          </button>
        </div>
      </form>
      <p className="text-xs text-muted-foreground">{e.freeNote}</p>
      <p role="alert" className="text-sm text-critical empty:hidden">
        {error ?? ""}
      </p>

      {page && page.rows.length === 0 && <p className="text-sm text-muted-foreground">{e.none}</p>}
      {page && page.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="events-table">
            <thead>
              <tr className="border-b text-start text-xs text-muted-foreground">
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {e.colEvent}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {e.colDetails}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {e.colBlock}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {e.colTime}
                </th>
                <th scope="col" className="py-2 text-start font-medium">
                  {e.colTx}
                </th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((r) => {
                const owner = r.name === "Approval" ? r.fields.find((f) => f.value.kind === "address") : undefined;
                return (
                  <tr key={`${r.block}-${r.logIndex}`} className="border-b align-top" data-testid="event-row">
                    <td className="py-2 pe-3">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                        {r.name ?? e.unknownEvent}
                      </span>
                    </td>
                    <td className="py-2 pe-3">
                      {r.name === null && r.topic0 && (
                        <span dir="ltr" className="technical text-xs break-all text-muted-foreground">
                          {r.topic0}
                        </span>
                      )}
                      <dl className="flex flex-col gap-0.5">
                        {r.fields.map((f, i) => {
                          const amount =
                            token && f.value.kind === "number" && /^uint/.test(f.type) && AMOUNT_NAME.test(f.name)
                              ? token
                              : null;
                          return (
                            <div key={i} className="flex flex-wrap items-baseline gap-x-2">
                              <dt dir="ltr" className="technical text-xs text-muted-foreground">
                                {f.name}
                              </dt>
                              <dd className="min-w-0">
                                {f.value.kind === "address" ? (
                                  <Link
                                    href={localePath(locale as never, `/address/${f.value.value}`)}
                                    prefetch={false}
                                    dir="ltr"
                                    className="technical text-primary hover:underline"
                                    title={f.value.value}
                                  >
                                    {short(f.value.value)}
                                  </Link>
                                ) : amount && f.value.kind === "number" ? (
                                  <span dir="ltr" className="technical">
                                    {formatUnits(f.value.value, amount.decimals, locale)} {amount.symbol}
                                  </span>
                                ) : (
                                  <ValueView field={f} locale={locale} strings={valueStrings} />
                                )}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                      {owner && owner.value.kind === "address" && (
                        <Link
                          href={localePath(locale as never, `/address/${owner.value.value}/approvals`)}
                          prefetch={false}
                          className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
                        >
                          {e.checkApproval}
                        </Link>
                      )}
                    </td>
                    <td className="technical py-2 pe-3">
                      <a
                        href={`${chain.explorer.url}/block/${r.block}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {r.block}
                      </a>
                    </td>
                    <td className="py-2 pe-3 whitespace-nowrap">{date(r.time)}</td>
                    <td className="py-2">
                      <Link
                        href={localePath(locale as never, `/tx/${r.tx}`)}
                        prefetch={false}
                        dir="ltr"
                        className="technical text-primary hover:underline"
                        title={r.tx}
                      >
                        {short(r.tx)}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {page && page.rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>{fill(e.showing, { shown: page.rows.length })}</span>
          {page.gaps > 0 && <span>{e.gaps}</span>}
          {page.cursor && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void search(page.cursor)}
              className={buttonVariants({ variant: "outline", size: "md" })}
            >
              {busy ? e.loading : e.loadMore}
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}
