"use client";

import { Coins, Gauge } from "lucide-react";
import { type ScanCost, scanCost } from "@/lib/plans/plans";
import type { PlanState } from "@/lib/plans/use-plan";
import { useTimeLeft } from "@/lib/plans/use-time-left";
import { fill } from "@/modules/tools/shared/ui";
import { cn } from "@/lib/utils";

export interface UsageStrings {
  scansToday: string;
  resetsIn: string;
  perScan: string;
  credits: string;
  costFree: string;
  costFreeCredits: string;
  costCredits: string;
  needPlan: string;
  needPlanVisitor: string;
  needDaily: string;
  needDailyVisitor: string;
  buyCredits: string;
  seeUsage: string;
}

/** What a server scan of `wallets` wallets will cost now (lib/plans/plans.ts scanCost, the server's own rule). */
export function costOf(plan: PlanState, wallets: number): ScanCost {
  return scanCost({
    limits: plan.limits,
    signedIn: plan.signedIn,
    usedToday: plan.today.serverScans ?? 0,
    credits: plan.scanCredits,
    wallets,
  });
}

/** Today's free server scans, when they start again, and the credits left (shown under "On CRYPY's servers"). */
export function ServerUsage({ plan, u, locale }: { plan: PlanState; u: UsageStrings; locale: string }) {
  const number = new Intl.NumberFormat(locale);
  const left = useTimeLeft(plan.today.resetsAt);
  const perDay = plan.limits.serverScansPerDay;
  const used = Math.min(plan.today.serverScans ?? 0, perDay);
  const share = perDay > 0 ? used / perDay : 1;
  return (
    <span className="mt-1 flex flex-col gap-1.5" data-testid="scan-usage">
      <span className="flex flex-wrap items-center justify-between gap-x-3 text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Gauge className="size-3.5" aria-hidden="true" />
          {fill(u.scansToday, { used: number.format(used), perDay: number.format(perDay) })}
        </span>
        {left && used > 0 && (
          <span className="text-xs">{fill(u.resetsIn, { hours: left.hours, minutes: left.minutes })}</span>
        )}
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className={cn("block h-full rounded-full", share >= 1 ? "bg-high" : "bg-primary")}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </span>
      <span className="flex flex-wrap gap-x-4 text-muted-foreground">
        <span>{fill(u.perScan, { max: number.format(plan.limits.serverScanWallets) })}</span>
        {plan.signedIn && (
          <span className="flex items-center gap-1.5">
            <Coins className="size-3.5" aria-hidden="true" />
            {fill(u.credits, { credits: number.format(plan.scanCredits) })}
          </span>
        )}
      </span>
    </span>
  );
}

/** One line before the Scan button: what this scan will use, or why it can't run and what to do. */
export function CostLine({
  plan,
  cost,
  u,
  locale,
}: {
  plan: PlanState;
  cost: ScanCost;
  u: UsageStrings;
  locale: string;
}) {
  const number = new Intl.NumberFormat(locale);
  const left = useTimeLeft(plan.today.resetsAt);
  const time = left ? fill(u.resetsIn, { hours: left.hours, minutes: left.minutes }) : "";
  const perDay = plan.limits.serverScansPerDay;
  const freeLeft = Math.max(0, perDay - (plan.today.serverScans ?? 0) - 1);
  let text: string;
  if (cost.ok) {
    const creditsLeft = number.format(plan.scanCredits - cost.credits);
    text =
      cost.credits === 0
        ? fill(u.costFree, { left: number.format(freeLeft) })
        : cost.freeUse
          ? fill(u.costFreeCredits, {
              credits: number.format(cost.credits),
              max: number.format(plan.limits.serverScanWallets),
              left: creditsLeft,
            })
          : fill(u.costCredits, { credits: number.format(cost.credits), left: creditsLeft });
  } else if (cost.reason === "plan-limit") {
    text = plan.signedIn
      ? fill(u.needPlan, {
          max: number.format(plan.limits.serverScanWallets),
          need: number.format(cost.creditsNeeded),
          have: number.format(plan.scanCredits),
        })
      : fill(u.needPlanVisitor, { max: number.format(plan.limits.serverScanWallets) });
  } else {
    text = plan.signedIn
      ? fill(u.needDaily, {
          perDay: number.format(perDay),
          need: number.format(cost.creditsNeeded),
          have: number.format(plan.scanCredits),
          time,
        })
      : fill(u.needDailyVisitor, { perDay: number.format(perDay), time });
  }
  return (
    <p
      className={cn("text-sm", cost.ok ? "text-muted-foreground" : "font-medium text-high")}
      data-testid="scan-cost"
      role={cost.ok ? undefined : "status"}
    >
      {text}{" "}
      {!cost.ok && (
        <a href={`/${locale}/pro#buy`} className="font-semibold text-primary underline">
          {plan.signedIn ? u.buyCredits : u.seeUsage}
        </a>
      )}
    </p>
  );
}
