"use client";

import { Check, Loader2, Minus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SignInWait } from "@/components/wallet/sign-in-wait";
import { buttonVariants } from "@/components/ui/button-variants";
import { numberFormat } from "@/lib/format/intl";
import { LIMITS } from "@/lib/plans/plans";
import { type PlanState, refreshPlan } from "@/lib/plans/use-plan";
import { useTimeLeft } from "@/lib/plans/use-time-left";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import { cn } from "@/lib/utils";
import { useSignIn } from "@/wallets/use-sign-in";
import { useWallet } from "@/wallets/wallet-root";
import { Panel, fill } from "../shared/ui";

interface Links {
  s: WalletStatementStrings;
  plan: PlanState;
  proHref: string;
  singleHref: string;
  prices: { pro: string; single: string };
}

/** "Sign in free": connects first when needed; the wallet is asked for a message only after this press. */
function SignInButton({ s, primary }: { s: WalletStatementStrings; primary?: boolean }) {
  const { state, actions, openWallet, closeWallet } = useWallet();
  const { run, cancel, waiting, strings } = useSignIn();
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const connected = state.status === "connected" && !!state.address;

  const signIn = useCallback(async () => {
    setFailed(false);
    const outcome = await run();
    if (outcome.status === "signed-in") void refreshPlan();
    else if (outcome.status !== "cancelled") setFailed(true);
  }, [run]);

  useEffect(() => {
    if (!pending.current || !connected || !actions) return;
    pending.current = false;
    closeWallet();
    void signIn();
  }, [connected, actions, closeWallet, signIn]);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={waiting}
        className={buttonVariants({ size: "md", variant: primary ? "default" : "outline" })}
        onClick={() => {
          if (connected && actions) return void signIn();
          pending.current = true;
          openWallet();
        }}
      >
        {waiting && <Loader2 className="animate-spin" aria-hidden="true" />}
        {waiting ? s.plan.signingIn : s.plan.signIn}
      </button>
      {waiting && <SignInWait strings={strings} onCancel={cancel} />}
      {failed && (
        <p role="alert" className="text-sm text-critical">
          {s.plan.signInFailed}
        </p>
      )}
    </div>
  );
}

/**
 * What the person's plan gives for statements, and the two ways to more: a free wallet sign-in, then Pro (owner
 * request 2026-12-10). Every number comes from LIMITS. Pro sees its own allowance and nothing to buy.
 */
export function StatementPlanCard({ s, plan, proHref, singleHref, prices, locale }: Links & { locale: string }) {
  const number = numberFormat(locale);
  const left = useTimeLeft(plan.today.resetsAt);
  if (!plan.loaded) return null;
  const { statementsPerDay: max, statementDays: days, statementRows: rows } = plan.limits;
  const used = Math.min(plan.today.statements ?? 0, max);
  const isPro = plan.tier === "pro";
  const option = "flex flex-col gap-2 rounded-xl border bg-background p-4 text-sm";
  const line = (text: string, included = true) => (
    <li className={cn("flex items-start gap-2", !included && "text-muted-foreground")}>
      {included ? (
        <Check className="mt-0.5 size-4 shrink-0 text-low" aria-hidden="true" />
      ) : (
        <Minus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      {text}
    </li>
  );
  return (
    <Panel
      data-testid="statement-plan"
      className={cn("grid gap-6", isPro ? "" : plan.signedIn ? "md:grid-cols-2" : "md:grid-cols-3")}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-sans font-semibold">{s.plan.title}</h2>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-semibold",
              isPro ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {s.plan[plan.tier]}
          </span>
        </div>
        <p className="mt-3 flex flex-wrap justify-between gap-x-3 text-sm">
          <span>{fill(s.perDay, { used: number.format(used), max: number.format(max) })}</span>
          {left && used > 0 && (
            <span className="text-muted-foreground">
              {fill(s.plan.resets, { hours: left.hours, minutes: left.minutes })}
            </span>
          )}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div
            className={cn("h-full rounded-full", used >= max ? "bg-high" : "bg-primary")}
            style={{ width: `${Math.round((used / max) * 100)}%` }}
          />
        </div>
        <ul className="mt-4 flex flex-col gap-2 text-sm">
          {line(fill(s.plan.days, { days: number.format(days) }))}
          {line(fill(isPro ? s.plan.allRows : s.plan.rows, { rows: number.format(rows) }))}
          {line(isPro ? s.plan.files : s.plan.noFiles, isPro)}
        </ul>
      </div>
      {!isPro && !plan.signedIn && (
        <div className={option}>
          <h3 className="font-sans font-semibold">{s.plan.signInTitle}</h3>
          <p className="flex-1 text-muted-foreground">
            {fill(s.plan.signInText, {
              max: number.format(LIMITS.free.statementsPerDay),
              rows: number.format(LIMITS.free.statementRows),
            })}
          </p>
          <SignInButton s={s} />
        </div>
      )}
      {!isPro && (
        <div className={option}>
          <h3 className="font-sans font-semibold">{fill(s.plan.proTitle, { price: prices.pro })}</h3>
          <p className="flex-1 text-muted-foreground">
            {fill(s.plan.proText, { max: number.format(LIMITS.pro.statementsPerDay) })}
          </p>
          <a href={singleHref} className="font-medium text-primary underline underline-offset-4">
            {fill(s.plan.once, { price: prices.single })}
          </a>
          <a href={proHref} className={buttonVariants({ size: "md" })}>
            {s.plan.seePro}
          </a>
        </div>
      )}
    </Panel>
  );
}

/** In place of "Create statement" once the day's statements are used: when new ones come, and how to go on now. */
export function StatementLimitReached({ s, plan, proHref, singleHref, prices }: Links) {
  const left = useTimeLeft(plan.today.resetsAt);
  const isPro = plan.tier === "pro";
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-4"
      data-testid="statement-limit-reached"
      role="status"
    >
      <div className="max-w-xl">
        <p className="font-semibold">{s.plan.usedTitle}</p>
        {left && (
          <p className="text-sm text-muted-foreground">
            {fill(isPro ? s.plan.resets : s.plan.usedText, { hours: left.hours, minutes: left.minutes })}
          </p>
        )}
      </div>
      {!isPro && (
        <div className="flex flex-wrap gap-2">
          {!plan.signedIn && <SignInButton s={s} primary />}
          <a href={proHref} className={buttonVariants({ size: "md", variant: plan.signedIn ? "default" : "outline" })}>
            {fill(s.getPro, { price: prices.pro })}
          </a>
          <a href={singleHref} className={buttonVariants({ variant: "outline", size: "md" })}>
            {fill(s.buySingle, { price: prices.single })}
          </a>
        </div>
      )}
    </div>
  );
}
