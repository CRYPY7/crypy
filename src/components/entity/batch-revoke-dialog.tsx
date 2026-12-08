"use client";

import { CircleCheck, CircleAlert, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TREASURY_ADDRESS } from "@/config/payments";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { refreshPlan, usePlan } from "@/lib/plans/use-plan";
import { cn } from "@/lib/utils";
import type { PayQuote } from "@/wallets/evm/payment";
import type { BatchRevokeOutcome, RevokeStep } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { type ApprovalsStrings, fill } from "./approvals-shared";
import type { RevokeTarget } from "./revoke-dialog";

interface FeeQuote extends PayQuote {
  decimals: number;
  expiresAt: string;
}

type ApiAnswer<T> = { ok: boolean; data?: T; error?: { code: string } };

async function call<T>(url: string, body: unknown): Promise<ApiAnswer<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as ApiAnswer<T>;
  } catch {
    return { ok: false, error: { code: "UPSTREAM_UNAVAILABLE" } };
  }
}

type Phase =
  | { name: "preparing" }
  | { name: "unsupported" }
  | { name: "fee-failed" }
  | { name: "ready" }
  | { name: "running"; step: RevokeStep }
  | { name: "outcome"; outcome: BatchRevokeOutcome };

/**
 * X-27 batch revoke: several approvals on ONE network removed in one wallet confirmation (EIP-5792, atomic: all or
 * nothing). $1 in the network's coin, added as the last action of the same batch, or free with Pro. Every revoke is
 * tested first; nothing is sent until the user clicks and confirms in their own wallet. Wallets that can't batch get
 * the free one-at-a-time flow instead.
 */
export function BatchRevokeDialog({
  targets,
  strings: s,
  locale,
  onRevoked,
  onOneByOne,
  onClose,
}: {
  /** 2–20 approvals, all on the same network and owner. */
  targets: RevokeTarget[];
  strings: ApprovalsStrings;
  locale: string;
  onRevoked: (id: string) => void;
  onOneByOne: () => void;
  onClose: () => void;
}) {
  const { actions } = useWallet();
  const plan = usePlan();
  const pro = plan.loaded && plan.limits.freeBatchRevoke;
  const chain = targets[0]!.chain;
  const owner = targets[0]!.request.owner;
  const [phase, setPhase] = useState<Phase>({ name: "preparing" });
  const [tested, setTested] = useState<boolean[] | null>(null);
  const [fee, setFee] = useState<FeeQuote | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [feeNote, setFeeNote] = useState<"" | "reported" | "not-reported">("");

  // Can this wallet batch on this network? Then test each revoke and, unless Pro, get the exact fee.
  useEffect(() => {
    if (!actions || !plan.loaded) return;
    let cancelled = false;
    (async () => {
      const support = await actions.batchSupport(chain.id).catch(() => "none" as const);
      if (cancelled) return;
      if (support !== "atomic") {
        setPhase({ name: "unsupported" });
        return;
      }
      const checks = await Promise.all(
        targets.map((t) =>
          actions
            .previewRevoke(t.request)
            .then((p) => p.tested)
            .catch(() => false),
        ),
      );
      if (cancelled) return;
      setTested(checks);
      if (!pro) {
        const answer = await call<FeeQuote>("/api/v1/batch-fee", { chain: chain.key, payer: owner });
        if (cancelled) return;
        if (!answer.ok || !answer.data) {
          setPhase({ name: "fee-failed" });
          return;
        }
        setFee(answer.data);
      } else setFee(null);
      setPhase({ name: "ready" });
    })();
    return () => {
      cancelled = true;
    };
  }, [actions, plan.loaded, pro, chain.id, chain.key, owner, targets, attempt]);

  const allTested = tested !== null && tested.every(Boolean);
  const feeText = fee ? `${formatAmount(fee.amountRaw, fee.decimals, locale, 6)} ${chain.coin}` : "";

  const run = async () => {
    if (!actions) return;
    // A quote is valid 15 minutes: an older one is replaced before the wallet opens.
    if (fee && new Date(fee.expiresAt).getTime() <= Date.now() + 30_000) {
      setPhase({ name: "preparing" });
      setAttempt((n) => n + 1);
      return;
    }
    setPhase({ name: "running", step: "checking" });
    const outcome = await actions
      .batchRevoke(
        targets.map((t) => t.request),
        fee,
        (step) => setPhase({ name: "running", step }),
      )
      .catch((): BatchRevokeOutcome => ({ status: "failed" }));
    if (outcome.status === "revoked") {
      targets.forEach((t, i) => outcome.cleared[i] && onRevoked(t.id));
      if (fee) {
        // Without the hash (the wallet's answer never arrived) the fee can't be recorded; nothing more is needed.
        const report = outcome.hash
          ? await call(`/api/v1/batch-fee/${fee.id}`, { txHash: outcome.hash, revokes: targets.length })
          : { ok: false };
        setFeeNote(report.ok ? "reported" : "not-reported");
      } else if (plan.signedIn) {
        await call("/api/v1/usage", { kind: "batch-revoke", revokes: targets.length });
        refreshPlan();
      }
    }
    setPhase({ name: "outcome", outcome });
  };

  const busy = phase.name === "running";
  const stepText: Record<RevokeStep, string | undefined> = {
    checking: s.stepChecking,
    switching: s.stepSwitching,
    testing: s.batchTesting,
    confirm: s.stepConfirm,
    pending: s.stepPending,
    verifying: s.stepVerifying,
  };

  const outcome = phase.name === "outcome" ? phase.outcome : null;
  const clearedCount = outcome?.status === "revoked" ? outcome.cleared.filter(Boolean).length : 0;
  const title = outcome
    ? outcome.status === "revoked"
      ? clearedCount === targets.length
        ? fill(s.batchDoneAll!, { total: targets.length })
        : fill(s.batchDoneSome!, { cleared: clearedCount, total: targets.length })
      : outcome.status === "wrong-account"
        ? s.wrongAccountTitle
        : outcome.status === "wrong-network"
          ? s.wrongNetworkTitle
          : s.failTitle
    : fill(s.batchTitle!, { count: targets.length });

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg" showCloseButton={!busy} data-testid="batch-revoke-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{fill(s.batchOn!, { chain: chain.name })}</DialogDescription>

        <ol className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-lg border p-2 text-xs">
          {targets.map((t, i) => {
            const cleared = outcome?.status === "revoked" ? outcome.cleared[i] : undefined;
            const test = tested?.[i];
            return (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span>
                  {fill(s.batchActionRevoke!, {
                    token: t.approval.token.symbol,
                    spender: shortenId(t.approval.spender.address),
                  })}
                </span>
                {cleared !== undefined ? (
                  <span className={cleared ? "text-low" : "text-high"}>
                    {cleared ? s.batchRowCleared : s.batchRowNotCleared}
                  </span>
                ) : (
                  test === false && <span className="text-high">{s.batchRowNotTested}</span>
                )}
              </li>
            );
          })}
          {(fee || pro) && !outcome && (
            <li className="flex justify-between gap-2 border-t pt-1 font-semibold">
              <span>
                {fee
                  ? fill(s.batchActionFee!, { amount: feeText, treasury: shortenId(TREASURY_ADDRESS) })
                  : s.batchFeePro}
              </span>
            </li>
          )}
        </ol>

        {phase.name === "preparing" && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            {s.batchPreparing}
          </p>
        )}

        {phase.name === "unsupported" && (
          <div className="flex flex-col gap-3 text-sm" data-testid="batch-unsupported">
            <p>{fill(s.batchUnsupported!, { chain: chain.name })}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onClose} className={buttonVariants({ variant: "outline" })}>
                {s.close}
              </button>
              <button type="button" onClick={onOneByOne} className={buttonVariants()}>
                {s.batchOneByOne}
              </button>
            </div>
          </div>
        )}

        {phase.name === "fee-failed" && (
          <div className="flex flex-col gap-3 text-sm">
            <p>{s.batchFeeFailed}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onOneByOne} className={buttonVariants({ variant: "outline" })}>
                {s.batchOneByOne}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase({ name: "preparing" });
                  setAttempt((n) => n + 1);
                }}
                className={buttonVariants()}
              >
                {s.tryAgain}
              </button>
            </div>
          </div>
        )}

        {phase.name === "ready" && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">{s.batchFee}</dt>
              <dd className="font-semibold">{fee ? fill(s.batchFeeValue!, { amount: feeText }) : s.batchFeePro}</dd>
            </dl>
            <p className="rounded-lg bg-muted p-3 text-xs">
              {fill(s.batchWalletShows!, { count: targets.length + (fee ? 1 : 0) })}
            </p>
            <p className={cn("rounded-lg px-3 py-2 text-xs", allTested ? "bg-low/14" : "bg-high/14")}>
              {allTested ? s.batchTested : s.batchNotTested}
            </p>
            <p className="text-xs text-muted-foreground">{s.batchAllOrNothing}</p>
            <button
              type="button"
              disabled={!allTested}
              onClick={run}
              className={cn(buttonVariants({ size: "lg" }), "w-full")}
            >
              {s.dialogOpen}
            </button>
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <button type="button" onClick={onOneByOne} className="text-muted-foreground underline">
                {s.batchOneByOne}
              </button>
              {!pro && (
                <Link href={`/${locale}/pro`} className="underline">
                  {s.batchSeePro}
                </Link>
              )}
            </div>
          </>
        )}

        {phase.name === "running" && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            {stepText[phase.step]}
          </p>
        )}

        {outcome && (
          <div className="flex flex-col gap-2 text-sm">
            {outcome.status === "revoked" ? (
              <>
                <p
                  className={cn(
                    "flex items-center gap-2 font-semibold",
                    clearedCount === targets.length ? "text-low" : "text-high",
                  )}
                >
                  {clearedCount === targets.length ? (
                    <CircleCheck aria-hidden="true" className="size-5" />
                  ) : (
                    <CircleAlert aria-hidden="true" className="size-5" />
                  )}
                  {fill(s.doneReadAgain!, { block: Number(outcome.block).toLocaleString(locale) })}
                </p>
                {outcome.hash ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="text-muted-foreground">{s.doneTx}</dt>
                    <dd className="technical text-xs">{shortenId(outcome.hash)}</dd>
                  </dl>
                ) : (
                  <p className="text-xs text-muted-foreground">{s.doneNoHash}</p>
                )}
                {feeNote === "reported" && <p className="text-xs text-muted-foreground">{s.batchFeeReported}</p>}
                {feeNote === "not-reported" && <p className="text-xs text-high">{s.batchFeeNotReported}</p>}
              </>
            ) : (
              <p>
                {outcome.status === "wrong-account"
                  ? fill(s.wrongAccount!, {
                      connected: outcome.connected ? shortenId(outcome.connected) : "—",
                      owner: shortenId(owner),
                    })
                  : outcome.status === "wrong-network"
                    ? fill(s.wrongNetwork!, { chain: chain.name })
                    : outcome.status === "unsupported"
                      ? fill(s.batchUnsupported!, { chain: chain.name })
                      : outcome.status === "rejected"
                        ? s.batchRejected
                        : outcome.status === "test-failed"
                          ? fill(s.batchTestFailed!, { n: outcome.index + 1 })
                          : outcome.status === "failed" && outcome.reason === "slow"
                            ? s.noAnswer
                            : s.batchFailed}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {outcome.status === "revoked" ? (
                <button type="button" onClick={onClose} className={buttonVariants()}>
                  {s.done}
                </button>
              ) : (
                <>
                  <button type="button" onClick={onClose} className={buttonVariants({ variant: "outline" })}>
                    {s.close}
                  </button>
                  <button type="button" onClick={onOneByOne} className={buttonVariants({ variant: "outline" })}>
                    {s.batchOneByOne}
                  </button>
                  {outcome.status !== "unsupported" && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhase({ name: "preparing" });
                        setAttempt((n) => n + 1);
                      }}
                      className={buttonVariants()}
                    >
                      {outcome.status === "wrong-account" ? s.wrongAccountDone : s.tryAgain}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
