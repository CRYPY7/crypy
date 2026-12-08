"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";

export interface WaitStrings {
  /** No answer from the wallet or the chain after the wait. */
  slow: string;
  /** Done on the chain, but the wallet's answer never reached the page. */
  unseen: string;
  check: string;
  explorer: string;
}

/** A wallet step's outcome the page couldn't see in time (reason "slow" / "unseen" from waitForWallet). */
export interface WaitIssue {
  reason: "slow" | "unseen";
  hash?: string;
}

export function waitIssueOf(outcome: { status: string; reason?: string; hash?: string }): WaitIssue | null {
  if (outcome.status !== "failed" || (outcome.reason !== "slow" && outcome.reason !== "unseen")) return null;
  return { reason: outcome.reason, ...(outcome.hash ? { hash: outcome.hash } : {}) };
}

/**
 * Shown instead of an endless spinner when the wallet's answer didn't arrive: what happened, "Check again" (re-reads
 * the chain: allowance, balances) and the transaction on the explorer when its hash is known.
 */
export function WaitNotice({
  issue,
  strings: s,
  explorer,
  onCheck,
}: {
  issue: WaitIssue;
  strings: WaitStrings;
  /** The network's explorer (https://…), or null. */
  explorer: string | null;
  onCheck: () => void;
}) {
  return (
    <div data-testid="wait-notice" role="status" className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
      <p>{issue.reason === "slow" ? s.slow : s.unseen}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onCheck} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <RefreshCw aria-hidden="true" />
          {s.check}
        </button>
        {issue.hash && explorer && (
          <a
            href={`${explorer}/tx/${issue.hash}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <ExternalLink aria-hidden="true" />
            {s.explorer}
          </a>
        )}
      </div>
    </div>
  );
}
