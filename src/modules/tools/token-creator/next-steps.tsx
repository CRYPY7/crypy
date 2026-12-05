"use client";

import { Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import { mainPool } from "@/lib/token-creator/onchain";
import { cn } from "@/lib/utils";
import { AddToWallet, type AddToWalletStrings } from "@/wallets/add-to-wallet";
import type { CreateStep, TokenOwnerAction } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import type { CreateStrings, DoneStrings } from "./strings";

type Action = TokenOwnerAction["action"];

/**
 * The result page's next steps: add the token to the wallet, open its page, and for the owner the one-time setup
 * actions (mark the main pool, open trading, give up ownership). Each action is checked against the token's current
 * owner, tested with a read-only call, and only then sent to the wallet for confirmation.
 */
export function NextSteps({
  chain,
  chainName,
  nativeSymbol,
  evmChainId,
  token,
  symbol,
  decimals,
  kind,
  owner,
  tradingOpen,
  pool,
  strings: s,
  status,
  errors,
  addStrings,
  links,
}: {
  chain: TcChainKey;
  chainName: string;
  nativeSymbol: string;
  evmChainId: number;
  token: string;
  symbol: string;
  decimals: number;
  kind: "standard" | "tax";
  /** Current owner, null when there is none. */
  owner: string | null;
  tradingOpen: boolean | null;
  pool: { address: string; exchange: string; pairedWith: string; marked: boolean } | null;
  strings: DoneStrings["next"];
  status: CreateStrings["status"];
  errors: CreateStrings["errors"];
  addStrings: AddToWalletStrings;
  /** tokenPage: null on a test network (no token page there). */
  links: { tokenPage: string | null; mine: string };
}) {
  const router = useRouter();
  const { state, actions, openWallet } = useWallet();
  const [busy, setBusy] = useState<{ action: Action; step: CreateStep } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [confirmRenounce, setConfirmRenounce] = useState(false);
  const connected = state.status === "connected" ? state.address : undefined;
  const isOwner = Boolean(owner && connected && owner.toLowerCase() === connected.toLowerCase());
  // The pool to mark is worked out here from the token's address (CREATE2), never taken from the server's answer.
  const expectedPool = mainPool(chain, token);
  const poolToMark =
    pool && expectedPool && pool.address.toLowerCase() === expectedPool.address.toLowerCase() ? expectedPool : null;

  async function run(action: Action) {
    if (!actions || !owner) return;
    setMessage(null);
    setBusy({ action, step: "checking" });
    const outcome = await actions.tokenOwnerAction(
      { chainId: evmChainId, token, owner, action, pool: action === "setPool" ? poolToMark?.address : undefined },
      (step) => setBusy({ action, step }),
    );
    setBusy(null);
    if (outcome.status === "done") {
      setMessage({ text: s.sent, tone: "ok" });
      router.refresh();
      return;
    }
    const text =
      outcome.status === "rejected"
        ? errors.rejected
        : outcome.status === "not-owner" || outcome.status === "wrong-account"
          ? fill(s.ownerOnly, { owner: shortenId(owner, 6, 4) })
          : outcome.status === "wrong-network"
            ? fill(errors.wrongNetwork, { network: chainName })
            : outcome.status === "insufficient-funds"
              ? fill(errors.insufficientFunds, { symbol: nativeSymbol })
              : outcome.status === "reverted"
                ? errors.reverted
                : outcome.status === "test-failed" && outcome.reason && outcome.reason in errors.reasons
                  ? errors.reasons[outcome.reason as keyof typeof errors.reasons]
                  : errors.failed;
    setMessage({ text, tone: "error" });
  }

  const button = (action: Action, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled || busy !== null || !isOwner}
      onClick={() => void run(action)}
      className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
    >
      {busy?.action === action ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
      {busy?.action === action ? status[busy.step] : label}
    </button>
  );

  return (
    <section aria-labelledby="tc-next" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <h2 id="tc-next" className="text-lg font-semibold">
        {s.title}
      </h2>
      <div className="flex flex-wrap gap-3">
        <AddToWallet chain={chain} token={{ address: token, symbol, decimals }} strings={addStrings} />
        {links.tokenPage && (
          <Link href={links.tokenPage} prefetch={false} className={buttonVariants({ variant: "outline", size: "md" })}>
            {s.tokenPage}
          </Link>
        )}
        <Link href={links.mine} prefetch={false} className={buttonVariants({ variant: "ghost", size: "md" })}>
          {s.mine}
        </Link>
      </div>

      {owner && (
        <>
          {!isOwner && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/60 p-3 text-sm">
              <span>{fill(s.ownerOnly, { owner: shortenId(owner, 6, 4) })}</span>
              {!connected && (
                <button type="button" onClick={openWallet} className={buttonVariants({ size: "sm" })}>
                  {s.connect}
                </button>
              )}
            </div>
          )}

          {kind === "tax" && pool && poolToMark && (
            <Step title={s.poolTitle} done={pool.marked} doneText={s.poolDone}>
              <p className="text-sm text-muted-foreground">
                {fill(s.poolText, { exchange: poolToMark.exchange, pair: `${symbol}/${poolToMark.pairedWith}` })}
              </p>
              <p className="technical text-xs text-muted-foreground">{poolToMark.address}</p>
              {button("setPool", s.poolButton)}
            </Step>
          )}

          {kind === "tax" && tradingOpen === false && (
            <Step title={s.tradingTitle} done={false} doneText={s.tradingDone}>
              <p className="text-sm text-muted-foreground">{s.tradingText}</p>
              {button("openTrading", s.tradingButton)}
            </Step>
          )}
          {kind === "tax" && tradingOpen === true && (
            <p className="flex items-center gap-2 text-sm text-low">
              <Check aria-hidden="true" className="size-4" />
              {s.tradingDone}
            </p>
          )}

          <Step title={s.renounceTitle} done={false} doneText={s.renounceDone}>
            <p className="text-sm text-muted-foreground">{s.renounceText}</p>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={confirmRenounce}
                onChange={(e) => setConfirmRenounce(e.target.checked)}
                className="mt-0.5 size-4 shrink-0"
              />
              {s.renounceConfirm}
            </label>
            {button("renounceOwnership", s.renounceButton, !confirmRenounce)}
          </Step>
        </>
      )}
      {!owner && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Check aria-hidden="true" className="size-4 text-low" />
          {s.renounceDone}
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
    </section>
  );
}

function Step({
  title,
  done,
  doneText,
  children,
}: {
  title: string;
  done: boolean;
  doneText: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <h3 className="font-semibold">{title}</h3>
      {done ? (
        <p className="flex items-center gap-2 text-sm text-low">
          <Check aria-hidden="true" className="size-4" />
          {doneText}
        </p>
      ) : (
        children
      )}
    </div>
  );
}
