"use client";

import { PenLine, Plus, Trash2 } from "lucide-react";
import { useId, useState, useSyncExternalStore } from "react";
import { formatUsd } from "@/lib/format/money";
import {
  MANUAL_KEY,
  type ManualEntry,
  checkManualEntry,
  manualTotal,
  parseManualEntries,
  serializeManualEntries,
} from "@/lib/portfolio/manual";
import { fill, inputClass } from "../shared/ui";
import type { PortfolioStrings } from "./widget";

/** A tiny external store over localStorage (same pattern as the saved wallets), so every tab stays in step. */
const listeners = new Set<() => void>();
let memoryCopy: string | null = null;
function read(): string | null {
  try {
    return window.localStorage.getItem(MANUAL_KEY) ?? memoryCopy;
  } catch {
    return memoryCopy;
  }
}
function write(entries: ManualEntry[]) {
  memoryCopy = serializeManualEntries(entries);
  try {
    window.localStorage.setItem(MANUAL_KEY, memoryCopy);
  } catch {
    // Storage blocked: the in-memory copy keeps this visit working.
  }
  for (const l of listeners) l();
}
function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === MANUAL_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** A new entry gets an id and the time it was saved (outside render: called from the Save click). */
function stamped(entry: Omit<ManualEntry, "id" | "updatedAt">): ManualEntry {
  const now = Date.now();
  return { id: `m${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, ...entry, updatedAt: now };
}

const button =
  "inline-flex h-9 items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";

/**
 * F-090: balances the visitor enters by hand (an exchange account), always labelled "entered by you", with their own
 * subtotal. The on-chain total is never changed; a separate, labelled line adds the two when both exist.
 */
export function ManualEntries({
  s,
  locale,
  onChainTotal,
}: {
  s: PortfolioStrings;
  locale: string;
  /** The wallets' on-chain total, or null when there is none to add to. */
  onChainTotal: number | null;
}) {
  const id = useId();
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const entries = parseManualEntries(raw);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ place: "", symbol: "", amount: "", value: "" });
  const [error, setError] = useState("");
  const total = manualTotal(entries);

  const add = () => {
    const checked = checkManualEntry(form, entries.length);
    if (!checked.ok) {
      setError(s[`manualError_${checked.error}`]!);
      return;
    }
    write([...entries, stamped(checked.entry)]);
    setForm({ place: "", symbol: "", amount: "", value: "" });
    setError("");
    setOpen(false);
  };

  const field = (key: keyof typeof form, label: string, mode?: "decimal") => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        value={form[key]}
        inputMode={mode}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${id}-error`}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className={inputClass}
      />
    </label>
  );

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-2xl border border-dashed border-border p-4"
      data-testid="manual-entries"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="flex items-center gap-2 text-base font-semibold">
          <PenLine className="size-4" aria-hidden="true" />
          {s.manualTitle}
        </h2>
        <button type="button" className={button} onClick={() => setOpen(!open)} aria-expanded={open}>
          <Plus className="size-4" aria-hidden="true" />
          {s.manualAdd}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{s.manualNote}</p>

      {open && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {field("place", s.manualPlace!)}
          {field("symbol", s.manualSymbol!)}
          {field("amount", s.manualAmount!, "decimal")}
          {field("value", s.manualValue!, "decimal")}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="button" className={button} onClick={add}>
              {s.manualSave}
            </button>
            <p id={`${id}-error`} role="alert" className="text-sm text-critical">
              {error}
            </p>
          </div>
        </div>
      )}

      {entries.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-border rounded-xl border">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="font-medium">{e.place}</span>
                <span className="tabular-nums">
                  {e.amount} {e.symbol}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {e.valueUsd !== null ? formatUsd(e.valueUsd, locale) : s.manualNoValue}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{s.manualBadge}</span>
                <button
                  type="button"
                  onClick={() => write(entries.filter((x) => x.id !== e.id))}
                  className="ms-auto text-muted-foreground hover:text-foreground"
                  aria-label={fill(s.manualRemove!, { name: `${e.place} ${e.symbol}` })}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm" data-testid="manual-total">
            {fill(s.manualTotal!, { total: formatUsd(total.totalUsd, locale) })}
            {total.withoutValue > 0 && ` ${fill(s.manualWithoutValue!, { count: total.withoutValue })}`}
          </p>
          {onChainTotal !== null && total.totalUsd > 0 && (
            <p className="text-sm text-muted-foreground" data-testid="manual-combined">
              {fill(s.manualCombined!, { total: formatUsd(onChainTotal + total.totalUsd, locale) })}
            </p>
          )}
        </>
      )}
    </section>
  );
}
