"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LIMITS, type Limits, type Tier } from "./plans";

export interface PlanState {
  tier: Tier;
  limits: Limits;
  signedIn: boolean;
  address: string | null;
  planUntil: string | null;
  scanCredits: number;
  /** Single full wallet statements bought and not used. */
  statementCredits: number;
  /** Today's use of the daily limits (null when the server couldn't count) and when they start again. */
  today: { serverScans: number | null; statements: number | null; resetsAt: string | null };
  /** False until the server answered (visitor limits meanwhile). */
  loaded: boolean;
}

interface PlanAnswer {
  tier: Tier;
  signedIn: boolean;
  address: string | null;
  planUntil: string | null;
  scanCredits: number;
  statementCredits?: number;
  today?: { serverScans: number | null; statements?: number | null; resetsAt: string };
}

const visitor: PlanState = {
  tier: "visitor",
  limits: LIMITS.visitor,
  signedIn: false,
  address: null,
  planUntil: null,
  scanCredits: 0,
  statementCredits: 0,
  today: { serverScans: null, statements: null, resetsAt: null },
  loaded: false,
};

/** One shared copy per page: every part of the page sees the same plan, and a refresh updates all of them. */
let current: PlanState = visitor;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: PlanState) {
  current = next;
  for (const listener of listeners) listener();
}

function load(): Promise<void> {
  pending ??= fetch("/api/v1/plan")
    .then((r) => r.json() as Promise<{ ok: boolean; data?: PlanAnswer }>)
    .then((body) =>
      publish(
        body.ok && body.data
          ? {
              tier: body.data.tier,
              limits: LIMITS[body.data.tier],
              signedIn: body.data.signedIn,
              address: body.data.address,
              planUntil: body.data.planUntil,
              scanCredits: body.data.scanCredits,
              statementCredits: body.data.statementCredits ?? 0,
              today: {
                serverScans: body.data.today?.serverScans ?? null,
                statements: body.data.today?.statements ?? null,
                resetsAt: body.data.today?.resetsAt ?? null,
              },
              loaded: true,
            }
          : { ...visitor, loaded: true },
      ),
    )
    .catch(() => {
      pending = null;
      publish({ ...visitor, loaded: true });
    });
  return pending;
}

/** Read the plan again (after sign-in, sign-out, a purchase or a scan); every part of the page updates. */
export function refreshPlan(): Promise<void> {
  pending = null;
  return load();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The visitor's plan, limits, credits and today's use (lib/plans/plans.ts), read once per page load and shared.
 * Pages use it to show limits and costs before anything starts; the server enforces them where it does the work.
 */
export function usePlan(): PlanState {
  const plan = useSyncExternalStore(
    subscribe,
    () => current,
    () => visitor,
  );
  useEffect(() => {
    void load();
  }, []);
  return plan;
}
