import type enMessages from "../../../messages/en.json";
import type { ChangeSummary, Schedule, Snapshot } from "@/lib/scan-lists/rules";

export type ScanListStrings = (typeof enMessages)["scanLists"];

export interface ListAssetView {
  key: string;
  symbol: string;
  name: string;
  chains: Record<string, { address: string; decimals: number }>;
}

/** GET /api/v1/scan-lists answer (server/scan-lists/service.ts ListView). */
export interface ListView {
  id: string;
  name: string;
  wallets: number;
  chains: string[];
  tokens: Record<string, string[]>;
  assets: ListAssetView[];
  schedule: Schedule;
  alerts: boolean;
  nextRunAt: string | null;
  running: boolean;
  lastRunAt: string | null;
  createdAt: string;
  last: { id: string; finishedAt: string; complete: boolean; changes: ChangeSummary | null } | null;
}

export interface ResultSummary {
  id: string;
  trigger: "manual" | "scheduled";
  complete: boolean;
  summary: ChangeSummary | null;
  startedAt: string;
  finishedAt: string;
}

export interface ResultView {
  id: string;
  trigger: "manual" | "scheduled";
  complete: boolean;
  snapshot: Snapshot;
  changes: {
    summary: ChangeSummary;
    changes: { index: number; chain: string; asset: string; before: string; after: string }[];
  } | null;
  startedAt: string;
  finishedAt: string;
}

/** A chain as the pages show it. */
export interface ListChain {
  key: string;
  name: string;
  nativeSymbol: string;
}

export type Answer<T> = { ok: true; data: T } | { ok: false; code: string };

/** JSON API call for the saved-list pages (same site; errors and non-JSON answers become `{ok: false}`). */
export async function api<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<Answer<T>> {
  try {
    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? undefined : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    const json = (await response.json().catch(() => null)) as {
      ok: boolean;
      data?: T;
      error?: { code: string };
    } | null;
    if (json?.ok && json.data !== undefined) return { ok: true, data: json.data };
    return { ok: false, code: json?.error?.code ?? `HTTP ${response.status}` };
  } catch {
    return { ok: false, code: "offline" };
  }
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in values ? String(values[k]) : `{${k}}`));
}
