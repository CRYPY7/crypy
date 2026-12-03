"use client";

import { useEffect, useState } from "react";
import { LIMITS, type Limits, type Tier } from "./plans";

export interface PlanState {
  tier: Tier;
  limits: Limits;
  signedIn: boolean;
  scanCredits: number;
  /** False until the server answered (visitor limits meanwhile). */
  loaded: boolean;
}

const visitor: PlanState = { tier: "visitor", limits: LIMITS.visitor, signedIn: false, scanCredits: 0, loaded: false };
let pending: Promise<PlanState> | null = null;

function fetchPlan(): Promise<PlanState> {
  pending ??= fetch("/api/v1/plan")
    .then((r) => r.json() as Promise<{ ok: boolean; data?: { tier: Tier; signedIn: boolean; scanCredits: number } }>)
    .then((body) =>
      body.ok && body.data
        ? {
            tier: body.data.tier,
            limits: LIMITS[body.data.tier],
            signedIn: body.data.signedIn,
            scanCredits: body.data.scanCredits,
            loaded: true,
          }
        : { ...visitor, loaded: true },
    )
    .catch(() => {
      pending = null;
      return { ...visitor, loaded: true };
    });
  return pending;
}

/** Forget the cached plan (after sign-in, sign-out or a purchase). */
export function refreshPlan() {
  pending = null;
}

/**
 * The visitor's plan and limits (lib/plans/plans.ts), read once per page load. Pages use it to show limits; the
 * server enforces them where it does the work.
 */
export function usePlan(): PlanState {
  const [plan, setPlan] = useState<PlanState>(visitor);
  useEffect(() => {
    let live = true;
    void fetchPlan().then((p) => live && setPlan(p));
    return () => {
      live = false;
    };
  }, []);
  return plan;
}
