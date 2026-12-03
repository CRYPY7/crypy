"use client";

import { Bookmark, FolderOpen, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { DAILY_MAX_WALLETS, MAX_LISTS, type Schedule, SCHEDULES, scheduleAllowed } from "@/lib/scan-lists/rules";
import { usePlan } from "@/lib/plans/use-plan";
import { cn } from "@/lib/utils";
import { api, fill, type ListAssetView, type ListView, type ScanListStrings } from "./api";

export interface LoadedList {
  name: string;
  addresses: string[];
  chains: string[];
  assets: ListAssetView[];
}

/**
 * Bulk scan Pro (X-28) in the Batch Balance Scanner: save the current list (addresses, chains, tokens; labels stay in
 * the browser) with a re-scan schedule, or load a saved one. Pro only; others see one line about Pro.
 */
export function SaveListBar({
  s,
  locale,
  addresses,
  chains,
  assets,
  listsHref,
  proHref,
  onLoad,
}: {
  s: ScanListStrings;
  locale: string;
  addresses: string[];
  chains: string[];
  /** Tokens of the scan (not the native coin). */
  assets: ListAssetView[];
  listsHref: string;
  proHref: string;
  onLoad: (list: LoadedList) => void;
}) {
  const b = s.bar;
  const plan = usePlan();
  const [open, setOpen] = useState<"save" | "load" | null>(null);
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState<Schedule>("weekly");
  const [alerts, setAlerts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; href?: string; tone?: "error" } | null>(null);
  const [lists, setLists] = useState<ListView[] | null>(null);
  const number = new Intl.NumberFormat(locale);

  const pro = plan.loaded && plan.tier === "pro";
  // A list too big for daily re-scans gets weekly instead.
  const allowed = SCHEDULES.filter((v) => scheduleAllowed(v, addresses.length));
  const chosen = allowed.includes(schedule) ? schedule : "weekly";

  useEffect(() => {
    if (open !== "load" || lists !== null) return;
    let cancelled = false;
    void api<{ lists: ListView[] }>("/api/v1/scan-lists").then((answer) => {
      if (cancelled) return;
      if (answer.ok) setLists(answer.data.lists);
      else setMessage({ text: b.loadFailed, tone: "error" });
    });
    return () => {
      cancelled = true;
    };
  }, [open, lists, b.loadFailed]);

  async function save() {
    setBusy(true);
    setMessage(null);
    const answer = await api<{ list?: ListView; refused?: string }>("/api/v1/scan-lists", {
      method: "POST",
      body: { name, addresses, chains, tokens: tokensOf(assets, chains), assets, schedule: chosen, alerts },
    });
    setBusy(false);
    if (answer.ok && answer.data.list) {
      setMessage({
        text: fill(b.savedAs, { name: answer.data.list.name }),
        href: `${listsHref}/${answer.data.list.id}`,
      });
      setOpen(null);
      setLists(null);
      setName("");
    } else if (answer.ok && answer.data.refused === "too-many")
      setMessage({ text: fill(b.tooMany, { max: MAX_LISTS }), tone: "error" });
    else setMessage({ text: b.failed, tone: "error" });
  }

  async function load(id: string) {
    setBusy(true);
    setMessage(null);
    const answer = await api<{ list: ListView & { addresses: string[] } }>(`/api/v1/scan-lists/${id}`);
    setBusy(false);
    if (!answer.ok) return setMessage({ text: b.loadFailed, tone: "error" });
    const list = answer.data.list;
    onLoad({ name: list.name, addresses: list.addresses, chains: list.chains, assets: list.assets });
    setMessage({ text: fill(b.loaded, { name: list.name, count: number.format(list.wallets) }) });
    setOpen(null);
  }

  // "Load in scanner" from a saved list's page opens this page with ?list=<id>.
  const [fromLink, setFromLink] = useState(true);
  useEffect(() => {
    if (!fromLink || !plan.loaded) return;
    setFromLink(false); // eslint-disable-line react-hooks/set-state-in-effect -- runs once, after the plan is known
    const id = new URLSearchParams(window.location.search).get("list");
    if (id && /^[0-9a-f-]{36}$/.test(id) && plan.signedIn) void load(id);
    // load() only uses state setters and props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromLink, plan.loaded, plan.signedIn]);

  if (!plan.loaded || !plan.signedIn) return null;
  if (!pro)
    return (
      <p className="flex flex-wrap items-center gap-x-2 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
        <Bookmark className="size-4" aria-hidden="true" />
        {b.proHint}{" "}
        <a href={proHref} className="font-semibold text-primary underline">
          {s.seePro}
        </a>
      </p>
    );

  const button =
    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:border-primary disabled:opacity-50";
  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
      aria-label={b.title}
      data-testid="save-list"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto flex items-center gap-2 font-semibold">
          <Bookmark className="size-4 text-primary" aria-hidden="true" />
          {b.title}
        </h2>
        <button
          type="button"
          className={button}
          disabled={addresses.length === 0 || chains.length === 0}
          aria-expanded={open === "save"}
          onClick={() => setOpen(open === "save" ? null : "save")}
        >
          <ListChecks className="size-4" aria-hidden="true" />
          {b.save}
        </button>
        <button
          type="button"
          className={button}
          aria-expanded={open === "load"}
          onClick={() => setOpen(open === "load" ? null : "load")}
        >
          <FolderOpen className="size-4" aria-hidden="true" />
          {b.load}
        </button>
        <a href={listsHref} className="text-sm text-primary underline">
          {b.manage}
        </a>
      </div>

      {open === "save" && (
        <form
          className="flex flex-col gap-3 border-t pt-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex flex-1 flex-col gap-1">
              <span className="font-medium">{b.name}</span>
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={b.namePlaceholder}
                className="h-10 rounded-lg border bg-background px-3"
              />
            </label>
            <label className="flex flex-col gap-1 sm:w-56">
              <span className="font-medium">{b.schedule}</span>
              <select
                value={chosen}
                onChange={(e) => setSchedule(e.target.value as Schedule)}
                className="h-10 rounded-lg border bg-background px-2"
              >
                {SCHEDULES.map((v) => (
                  <option key={v} value={v} disabled={!allowed.includes(v)}>
                    {s.schedules[v]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {addresses.length > DAILY_MAX_WALLETS && (
            <p className="text-xs text-muted-foreground">
              {fill(s.dailyTooBig, { max: number.format(DAILY_MAX_WALLETS) })}
            </p>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={alerts}
              onChange={(e) => setAlerts(e.target.checked)}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              {s.alerts}
              <span className="block text-xs text-muted-foreground">{s.alertsNeedTelegram}</span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">{b.labelsNote}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setOpen(null)}>
              {s.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? b.saving : b.saveButton}
            </button>
          </div>
        </form>
      )}

      {open === "load" && (
        <div className="border-t pt-3 text-sm">
          {lists === null ? (
            <p className="text-muted-foreground">{s.loading}</p>
          ) : lists.length === 0 ? (
            <p className="text-muted-foreground">{b.none}</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {lists.map((list) => (
                <li key={list.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <span className="font-medium">{list.name}</span>{" "}
                    <span className="text-muted-foreground">· {number.format(list.wallets)}</span>
                  </span>
                  <button type="button" className={button} disabled={busy} onClick={() => void load(list.id)}>
                    {s.load}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {message && (
        <p role="status" className={cn("text-sm", message.tone === "error" ? "text-high" : "text-muted-foreground")}>
          {message.text}{" "}
          {message.href && (
            <a href={message.href} className="font-semibold text-primary underline">
              {b.viewList}
            </a>
          )}
        </p>
      )}
    </section>
  );
}

/** Token contracts per chain, from the scan's tokens. */
function tokensOf(assets: ListAssetView[], chains: string[]): Record<string, string[]> {
  return Object.fromEntries(
    chains.map((c) => [c, assets.map((a) => a.chains[c]?.address).filter((x): x is string => !!x)]),
  );
}
