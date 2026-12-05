"use client";

import { Check, ExternalLink, Link2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import { addLiquidityUrl, mainPool } from "@/lib/token-creator/onchain";
import { cn } from "@/lib/utils";
import type { CreateStep, TokenOwnerAction } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import { type HelpStrings, HelpProvider, InfoTip } from "./info-tip";
import type { CreateStrings, DoneStrings } from "./strings";

type Action = TokenOwnerAction["action"];

/**
 * The result page's next steps, as a numbered checklist. Every tick is read from the chain (pool marked, pool has
 * liquidity, trading open, owner gone), never remembered by the browser. The owner's actions are checked against the
 * token's current owner, tested with a read-only call, and only then sent to the wallet for confirmation.
 */
export function NextSteps({
  chain,
  chainName,
  nativeSymbol,
  evmChainId,
  token,
  symbol,
  kind,
  owner,
  tradingOpen,
  pool,
  liquidity,
  strings: s,
  help,
  status,
  errors,
  lockUrl,
}: {
  chain: TcChainKey;
  chainName: string;
  nativeSymbol: string;
  evmChainId: number;
  token: string;
  symbol: string;
  kind: "standard" | "tax";
  /** Current owner, null when there is none. */
  owner: string | null;
  tradingOpen: boolean | null;
  pool: { address: string; exchange: string; pairedWith: string; marked: boolean } | null;
  /** Whether the main pool holds liquidity (null: couldn't be read). */
  liquidity: boolean | null;
  strings: DoneStrings["next"];
  help: HelpStrings;
  status: CreateStrings["status"];
  errors: CreateStrings["errors"];
  /** The lock form, prefilled with the pool's LP token; null where the lock isn't on this network. */
  lockUrl: string | null;
}) {
  const router = useRouter();
  const { state, actions, openWallet } = useWallet();
  const [busy, setBusy] = useState<{ action: Action; step: CreateStep } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [confirmRenounce, setConfirmRenounce] = useState(false);
  const connected = state.status === "connected" ? state.address : undefined;
  const restoring = state.status === "reconnecting" || state.status === "connecting";
  const isOwner = Boolean(owner && connected && owner.toLowerCase() === connected.toLowerCase());
  // The pool is worked out here from the token's address (CREATE2), never taken from the server's answer.
  const expectedPool = mainPool(chain, token);
  const poolToMark =
    pool && expectedPool && pool.address.toLowerCase() === expectedPool.address.toLowerCase() ? expectedPool : null;
  const liquidityLink = addLiquidityUrl(chain, token);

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
      className={cn(buttonVariants({ size: "md" }), "self-start font-semibold")}
    >
      {busy?.action === action ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
      {busy?.action === action ? status[busy.step] : label}
    </button>
  );

  const exchange = expectedPool?.exchange ?? "";
  const steps: StepProps[] = [];
  if (kind === "tax" && pool && poolToMark)
    steps.push({
      id: "pool",
      title: s.poolTitle,
      info: s.poolInfo,
      example: s.examples.pool,
      learn: "liquidity",
      done: pool.marked,
      doneText: s.poolDone,
      body: (
        <>
          <p>{fill(s.poolText, { exchange: poolToMark.exchange, pair: `${symbol}/${poolToMark.pairedWith}` })}</p>
          <p className="technical text-xs break-all">{poolToMark.address}</p>
          {button("setPool", s.poolButton)}
        </>
      ),
    });
  if (expectedPool)
    steps.push({
      id: "liquidity",
      title: s.liquidityTitle,
      info: s.liquidityInfo,
      example: s.examples.liquidity,
      learn: "liquidity",
      done: liquidity === true,
      doneText: s.liquidityDone,
      body: (
        <>
          <p>{fill(s.liquidityText, { coin: nativeSymbol, exchange })}</p>
          {liquidityLink ? (
            <>
              <a
                href={liquidityLink}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
              >
                <ExternalLink aria-hidden="true" />
                {fill(s.liquidityButton, { exchange })}
              </a>
              <p className="text-xs">{fill(s.liquidityExternal, { exchange })}</p>
            </>
          ) : (
            <p>{fill(s.liquidityManual, { exchange })}</p>
          )}
        </>
      ),
    });
  if (kind === "tax" && tradingOpen !== null)
    steps.push({
      id: "trading",
      title: s.tradingTitle,
      info: s.tradingInfo,
      example: s.examples.trading,
      learn: "limits",
      done: tradingOpen,
      doneText: s.tradingDone,
      body: (
        <>
          <p>{s.tradingText}</p>
          {button("openTrading", s.tradingButton)}
        </>
      ),
    });
  if (lockUrl && expectedPool)
    steps.push({
      id: "lock",
      title: s.lockTitle,
      info: s.lockInfo,
      example: s.examples.lock,
      learn: "lock",
      optional: true,
      done: false,
      doneText: "",
      body: (
        <>
          <p>{s.lockText}</p>
          {liquidity === true ? (
            <Link
              href={lockUrl}
              prefetch={false}
              className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
            >
              {s.lockButton}
            </Link>
          ) : (
            <p className="text-xs">{s.lockAfter}</p>
          )}
        </>
      ),
    });
  steps.push({
    id: "renounce",
    title: s.renounceTitle,
    info: s.renounceInfo,
    example: s.examples.renounce,
    learn: "renounce",
    optional: true,
    done: owner === null,
    doneText: s.renounceDone,
    body: (
      <>
        <p>{s.renounceText}</p>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={confirmRenounce}
            onChange={(e) => setConfirmRenounce(e.target.checked)}
            className="mt-0.5 size-4 shrink-0"
          />
          {s.renounceConfirm}
        </label>
        {button("renounceOwnership", s.renounceButton, !confirmRenounce)}
      </>
    ),
  });

  return (
    <HelpProvider strings={help}>
      <section
        aria-labelledby="tc-next"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div>
          <h2 id="tc-next" className="text-xl font-semibold">
            {s.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{s.intro}</p>
        </div>

        {owner && !isOwner && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3 text-sm">
            {restoring ? (
              <span className="flex items-center gap-2">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {s.reconnecting}
              </span>
            ) : (
              <>
                <span>{fill(s.ownerOnly, { owner: shortenId(owner, 6, 4) })}</span>
                {!connected && (
                  <button type="button" onClick={openWallet} className={buttonVariants({ size: "sm" })}>
                    {s.connect}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <ol className="flex flex-col gap-4">
          {steps.map((step, i) => (
            <Step key={step.id} n={i + 1} {...step} s={s} />
          ))}
        </ol>

        {message && (
          <p
            role={message.tone === "error" ? "alert" : "status"}
            className={message.tone === "error" ? "text-critical" : "text-low"}
          >
            {message.text}
          </p>
        )}
      </section>
    </HelpProvider>
  );
}

interface StepProps {
  id: string;
  title: string;
  info: string;
  example?: string;
  learn?: string;
  optional?: boolean;
  done: boolean;
  doneText: string;
  body: ReactNode;
}

function Step({
  n,
  id,
  title,
  info,
  example,
  learn,
  optional,
  done,
  doneText,
  body,
  s,
}: StepProps & { n: number; s: DoneStrings["next"] }) {
  return (
    <li className="flex gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          done ? "bg-low/15 text-low" : "bg-muted text-muted-foreground",
        )}
      >
        {done ? <Check aria-hidden="true" className="size-4" /> : <span aria-hidden="true">{n}</span>}
        <span className="sr-only">{done ? s.stepDone : s.stepOpen}</span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
        <h3 className="font-semibold">
          {title}
          {optional && (
            <span className="ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {s.optional}
            </span>
          )}
          <InfoTip id={`tc-step-${id}`} label={title} text={info} example={example} learn={learn} />
        </h3>
        {done ? (
          <p className="text-low">{doneText}</p>
        ) : (
          <div className="flex flex-col gap-2 text-muted-foreground">{body}</div>
        )}
      </div>
    </li>
  );
}

/** Copies the page's own address, to share the result. */
export function ShareButton({ label, copiedLabel }: { label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked: the address bar has the link.
        }
      }}
      className={buttonVariants({ variant: "ghost", size: "md" })}
    >
      {copied ? <Check aria-hidden="true" className="text-low" /> : <Link2 aria-hidden="true" />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}
