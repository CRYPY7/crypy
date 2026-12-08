"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { dateToSeconds, secondsToDate } from "@/lib/token-lock/schedule";
import { cn } from "@/lib/utils";
import type { CreateStep, LockAction } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill, inputClass } from "../shared/ui";
import type { LockCreateStrings, LockManageStrings } from "./strings";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * "Manage your lock" (approved design "Lock — lock details page"): withdraw what has unlocked, make the lock longer, or
 * move it to another wallet. Shown only when the connected wallet is the lock's withdrawal wallet; every step is checked
 * against the contract and tested before the wallet asks to confirm (wallets/evm/token-lock-runner.ts).
 */
export function LockManage({
  lock,
  strings: s,
  errors: e,
  steps,
  today,
  dateLabels,
}: {
  lock: {
    chainId: number;
    chainName: string;
    /** The network's coin (BNB, ETH) for the network fee. */
    coin: string;
    id: string;
    owner: string;
    symbol: string;
    /** Locale-formatted withdrawable amount, and whether it is above zero. */
    withdrawable: string;
    canWithdraw: boolean;
    closed: boolean;
    startTime: number;
    endTime: number;
  };
  strings: LockManageStrings;
  errors: LockCreateStrings["errors"];
  steps: LockCreateStrings["status"];
  today: number;
  /** Names of the two date fields when extending a gradual lock ("Starts unlocking", "Fully unlocked"). */
  dateLabels: { start: string; end: string; once: string };
}) {
  const router = useRouter();
  const { state, openWallet, actions } = useWallet();
  const address = state.status === "connected" ? state.address : undefined;
  const [open, setOpen] = useState<"extend" | "transfer" | null>(null);
  const gradual = lock.startTime !== lock.endTime;
  const [start, setStart] = useState(() => secondsToDate(lock.startTime));
  const [end, setEnd] = useState(() => secondsToDate(lock.endTime));
  const [newOwner, setNewOwner] = useState("");
  const [busy, setBusy] = useState<CreateStep | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  if (!address)
    return (
      <div className="flex flex-col items-start gap-3 text-sm">
        <p className="text-muted-foreground">{s.connect}</p>
        <button type="button" onClick={openWallet} className={buttonVariants({ variant: "outline", size: "md" })}>
          {s.connectButton}
        </button>
      </div>
    );
  if (address.toLowerCase() !== lock.owner.toLowerCase()) return null;

  const reasonText = (reason?: string) =>
    reason && reason in e.reasons ? e.reasons[reason as keyof typeof e.reasons] : e.reasons.unknown;

  async function run(action: Omit<LockAction, "chainId" | "lockId" | "owner">) {
    if (!actions || !address) return;
    setMessage(null);
    setBusy("checking");
    const outcome = await actions.lockAction(
      { chainId: lock.chainId, lockId: lock.id, owner: address, ...action },
      setBusy,
    );
    setBusy(null);
    if (outcome.status === "done") {
      setOpen(null);
      setMessage({ tone: "ok", text: s.done });
      router.refresh();
      return;
    }
    const text =
      outcome.status === "rejected"
        ? e.rejected
        : outcome.status === "not-owner"
          ? s.notOwner
          : outcome.status === "wrong-account"
            ? e.wrongAccount
            : outcome.status === "wrong-network"
              ? fill(e.wrongNetwork, { network: lock.chainName })
              : outcome.status === "insufficient-funds"
                ? fill(e.insufficientFunds, { symbol: lock.coin })
                : outcome.status === "test-failed"
                  ? fill(e.testFailed, { reason: reasonText(outcome.reason) })
                  : outcome.status === "reverted"
                    ? e.reverted
                    : outcome.reason === "slow"
                      ? e.noAnswer
                      : e.failed;
    setMessage({ tone: "error", text });
  }

  const newStart = dateToSeconds(gradual ? start : end);
  const newEnd = dateToSeconds(end);
  const extendValid =
    newStart !== null &&
    newEnd !== null &&
    newStart >= lock.startTime &&
    newEnd >= lock.endTime &&
    newStart <= newEnd &&
    newEnd > today &&
    (newStart !== lock.startTime || newEnd !== lock.endTime);
  const ownerValid = ADDRESS.test(newOwner.trim()) && newOwner.trim().toLowerCase() !== lock.owner.toLowerCase();

  return (
    <div className="flex flex-col gap-3 text-sm">
      <button
        type="button"
        disabled={!lock.canWithdraw || Boolean(busy)}
        onClick={() => void run({ action: "withdraw" })}
        className={cn(buttonVariants({ size: "lg" }), "font-semibold")}
      >
        {lock.canWithdraw
          ? fill(s.withdraw, { amount: lock.withdrawable, symbol: lock.symbol })
          : lock.closed
            ? s.withdrawDone
            : s.withdrawNothing}
      </button>
      {!lock.closed && (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            aria-expanded={open === "extend"}
            disabled={Boolean(busy)}
            onClick={() => setOpen(open === "extend" ? null : "extend")}
            className={buttonVariants({ variant: "outline", size: "md" })}
          >
            {s.extend}
          </button>
          <button
            type="button"
            aria-expanded={open === "transfer"}
            disabled={Boolean(busy)}
            onClick={() => setOpen(open === "transfer" ? null : "transfer")}
            className={buttonVariants({ variant: "outline", size: "md" })}
          >
            {s.transfer}
          </button>
        </div>
      )}

      {open === "extend" && (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{s.extendTitle}</h3>
          <p className="text-xs text-muted-foreground">{s.extendHint}</p>
          {gradual && (
            <input
              type="date"
              aria-label={dateLabels.start}
              value={start}
              min={secondsToDate(lock.startTime)}
              onChange={(ev) => setStart(ev.target.value)}
              className={inputClass}
            />
          )}
          <input
            type="date"
            aria-label={gradual ? dateLabels.end : dateLabels.once}
            value={end}
            min={secondsToDate(lock.endTime)}
            onChange={(ev) => setEnd(ev.target.value)}
            className={inputClass}
          />
          {!extendValid &&
            newStart !== null &&
            newEnd !== null &&
            (newStart < lock.startTime || newEnd < lock.endTime) && (
              <p role="alert" className="text-critical">
                {s.notEarlier}
              </p>
            )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!extendValid || Boolean(busy)}
              onClick={() =>
                newStart !== null &&
                newEnd !== null &&
                void run({ action: "extendLock", startTime: newStart, endTime: newEnd })
              }
              className={buttonVariants({ size: "md" })}
            >
              {s.extendConfirm}
            </button>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className={buttonVariants({ variant: "ghost", size: "md" })}
            >
              {s.cancel}
            </button>
          </div>
        </div>
      )}

      {open === "transfer" && (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{s.transferTitle}</h3>
          <p className="text-xs text-muted-foreground">{s.transferHint}</p>
          <label htmlFor="tl-new-owner" className="font-medium">
            {s.transferLabel}
          </label>
          <input
            id="tl-new-owner"
            value={newOwner}
            onChange={(ev) => setNewOwner(ev.target.value)}
            spellCheck={false}
            autoComplete="off"
            className={cn(inputClass, "technical")}
          />
          {newOwner.trim().toLowerCase() === lock.owner.toLowerCase() && (
            <p role="alert" className="text-critical">
              {s.sameWallet}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!ownerValid || Boolean(busy)}
              onClick={() => void run({ action: "transferLock", newOwner: newOwner.trim() })}
              className={buttonVariants({ size: "md" })}
            >
              {s.transferConfirm}
            </button>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className={buttonVariants({ variant: "ghost", size: "md" })}
            >
              {s.cancel}
            </button>
          </div>
        </div>
      )}

      {busy && (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {steps[busy]}
        </p>
      )}
      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-critical" : "text-low"}
        >
          {message.text}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{s.onlyOwner}</p>
    </div>
  );
}
