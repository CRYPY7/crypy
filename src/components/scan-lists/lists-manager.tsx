"use client";

import { Loader2, Play, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { usePlan } from "@/lib/plans/use-plan";
import { MAX_LISTS, type Schedule, SCHEDULES, scheduleAllowed } from "@/lib/scan-lists/rules";
import { api, fill, type ListChain, type ListView, type ScanListStrings } from "./api";

/** When, in the visitor's own time, as a short date and time. */
export function when(iso: string | null, locale: string): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** The line under a list: its newest scan, and what changed. */
export function lastLine(list: ListView, s: ScanListStrings, locale: string): string {
  if (list.running) return s.running;
  if (!list.last) return s.never;
  const number = new Intl.NumberFormat(locale);
  const c = list.last.changes;
  const changes = !c
    ? s.firstScan
    : c.wallets === 0
      ? s.noChanges
      : fill(s.summary, { wallets: number.format(c.wallets), up: number.format(c.up), down: number.format(c.down) });
  return `${when(list.last.finishedAt, locale)} · ${changes}${list.last.complete ? "" : ` · ${s.incomplete}`}`;
}

export function nextLine(list: ListView, s: ScanListStrings, locale: string, now: number): string {
  if (list.running) return s.running;
  if (!list.nextRunAt) return "—";
  return new Date(list.nextRunAt).getTime() <= now ? s.due : when(list.nextRunAt, locale);
}

/** /account/lists: a Pro member's saved lists, their schedules and newest results (Bulk scan Pro, X-28). */
export function ScanListsManager({
  s,
  locale,
  chains,
  scannerHref,
  proHref,
  listsHref,
}: {
  s: ScanListStrings;
  locale: string;
  chains: ListChain[];
  scannerHref: string;
  proHref: string;
  listsHref: string;
}) {
  const plan = usePlan();
  const [lists, setLists] = useState<ListView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [now, setNow] = useState(0);
  const number = new Intl.NumberFormat(locale);

  const load = useCallback(async () => {
    setFailed(false);
    const answer = await api<{ lists: ListView[] }>("/api/v1/scan-lists");
    if (answer.ok) setLists(answer.data.lists);
    else setFailed(true);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (!plan.loaded || !plan.signedIn) return;
    void load(); // eslint-disable-line react-hooks/set-state-in-effect -- reads the lists once signed in
  }, [plan.loaded, plan.signedIn, load]);

  // While a scan is running or due, look again every 20 seconds.
  useEffect(() => {
    if (!lists?.some((l) => l.running || (l.nextRunAt && new Date(l.nextRunAt).getTime() <= now))) return;
    const timer = setTimeout(() => void load(), 20_000);
    return () => clearTimeout(timer);
  }, [lists, now, load]);

  if (!plan.loaded) return <p className="text-muted-foreground">{s.loading}</p>;
  if (!plan.signedIn) return <p className="rounded-xl border px-4 py-3">{s.signIn}</p>;

  const chainNames = (keys: string[]) => keys.map((k) => chains.find((c) => c.key === k)?.name ?? k).join(", ");
  const note = (id: string, text: string) => setNotes((n) => ({ ...n, [id]: text }));

  async function change(list: ListView, body: { schedule?: Schedule; alerts?: boolean }) {
    const answer = await api<{ list?: ListView; refused?: string }>(`/api/v1/scan-lists/${list.id}`, {
      method: "PATCH",
      body,
    });
    if (answer.ok && answer.data.list) {
      const next = answer.data.list;
      setLists((all) => all?.map((l) => (l.id === next.id ? next : l)) ?? null);
      note(list.id, s.saved);
    } else note(list.id, s.error);
  }

  async function scanNow(list: ListView) {
    const answer = await api<{ queued?: boolean; refused?: string }>(`/api/v1/scan-lists/${list.id}/run`, {
      method: "POST",
    });
    if (!answer.ok) return note(list.id, s.error);
    const refused = answer.data.refused;
    note(
      list.id,
      refused === "too-soon"
        ? s.tooSoon
        : refused === "running"
          ? s.alreadyRunning
          : refused === "not-pro"
            ? s.proOnly
            : s.scanQueued,
    );
    void load();
  }

  async function remove(list: ListView) {
    if (!window.confirm(fill(s.deleteConfirm, { name: list.name }))) return;
    const answer = await api(`/api/v1/scan-lists/${list.id}`, { method: "DELETE" });
    if (answer.ok) setLists((all) => all?.filter((l) => l.id !== list.id) ?? null);
    else note(list.id, s.error);
  }

  const pro = plan.tier === "pro";
  const button =
    "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:border-primary disabled:opacity-50";

  return (
    <div className="flex flex-col gap-4" data-testid="scan-lists">
      {!pro && (
        <p className="rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm">
          {s.proOnly}{" "}
          <a href={proHref} className="font-semibold text-primary underline">
            {s.seePro}
          </a>
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm text-high">
          {s.error}{" "}
          <button type="button" className="underline" onClick={() => void load()}>
            {s.tryAgain}
          </button>
        </p>
      )}
      {lists === null ? (
        !failed && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {s.loading}
          </p>
        )
      ) : lists.length === 0 ? (
        <p className="rounded-xl border px-4 py-6 text-center">
          {s.empty}{" "}
          <a href={scannerHref} className="font-semibold text-primary underline">
            {s.openScanner}
          </a>
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {fill(s.count, { count: number.format(lists.length), max: MAX_LISTS })}
          </p>
          <ul className="flex flex-col gap-3">
            {lists.map((list) => (
              <li key={list.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4" data-testid="scan-list">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="me-auto min-w-0">
                    <a href={`${listsHref}/${list.id}`} className="text-lg font-semibold hover:underline">
                      {list.name}
                    </a>
                    <p className="text-sm text-muted-foreground">
                      {fill(s.wallets, { count: number.format(list.wallets), chains: chainNames(list.chains) })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={button}
                      disabled={!pro || list.running}
                      onClick={() => void scanNow(list)}
                    >
                      <Play className="size-4" aria-hidden="true" />
                      {s.scanNow}
                    </button>
                    <a href={`${scannerHref}?list=${list.id}`} className={button}>
                      {s.load}
                    </a>
                    <button
                      type="button"
                      className={button}
                      onClick={() => void remove(list)}
                      aria-label={`${s.delete}: ${list.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      {s.delete}
                    </button>
                  </div>
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="text-muted-foreground">{s.columns.last}</dt>
                  <dd>{lastLine(list, s, locale)}</dd>
                  <dt className="text-muted-foreground">{s.columns.next}</dt>
                  <dd>{nextLine(list, s, locale, now)}</dd>
                  <dt className="text-muted-foreground">{s.columns.schedule}</dt>
                  <dd className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label={`${s.columns.schedule}: ${list.name}`}
                      value={list.schedule}
                      disabled={!pro}
                      onChange={(e) => void change(list, { schedule: e.target.value as Schedule })}
                      className="h-9 rounded-lg border bg-background px-2"
                    >
                      {SCHEDULES.map((v) => (
                        <option key={v} value={v} disabled={!scheduleAllowed(v, list.wallets)}>
                          {s.schedules[v]}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={list.alerts}
                        disabled={!pro}
                        onChange={(e) => void change(list, { alerts: e.target.checked })}
                        className="size-4 accent-primary"
                      />
                      {s.alerts}
                    </label>
                  </dd>
                </dl>
                {notes[list.id] && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {notes[list.id]}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{s.alertsNeedTelegram}</p>
        </>
      )}
    </div>
  );
}
