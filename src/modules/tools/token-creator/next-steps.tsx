"use client";

import { Check, ExternalLink, Link2, Loader2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import {
  type DexOption,
  type PoolLiquidity,
  chosenPairPool,
  dexOptions,
  dexTakesTaxTokens,
  liquidityDexes,
  v2PairPools,
} from "@/lib/token-creator/onchain";
import { cn } from "@/lib/utils";
import type { CreateStep, TokenOwnerAction } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import { type HelpStrings, HelpProvider, InfoTip } from "./info-tip";
import type { CreateStrings, DoneStrings } from "./strings";
import type { LiquidityChain } from "../add-liquidity/panel";
import type { AddLiquidityStrings } from "../add-liquidity/strings";

// The built-in add-liquidity panel (TC-3) loads only when its step is open.
const AddLiquidityPanel = dynamic(() => import("../add-liquidity/panel").then((m) => m.AddLiquidityPanel), {
  ssr: false,
  loading: () => <Loader2 aria-hidden="true" className="size-4 animate-spin" />,
});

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
  pools,
  liquidity,
  strings: s,
  help,
  status,
  errors,
  lockBase,
  liquidityChain,
  liquidityStrings,
  locale,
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
  /** Tax tokens: whether the token marks its pool on each v2 exchange (read on the server). */
  pools: { address: string; marked: boolean }[];
  /** Whether one of the token's pools (any pair) on each v2 exchange holds liquidity, and which, by exchange id. */
  liquidity: Record<string, PoolLiquidity>;
  strings: DoneStrings["next"];
  help: HelpStrings;
  status: CreateStrings["status"];
  errors: CreateStrings["errors"];
  /** The lock form; null where the lock isn't on this network. The chosen pool's LP token is added here. */
  lockBase: string | null;
  /** The network, for "Add liquidity here" (TC-3); null hides the built-in way (the exchange's page stays). */
  liquidityChain: LiquidityChain | null;
  liquidityStrings: AddLiquidityStrings;
  locale: string;
}) {
  const router = useRouter();
  const { state, actions, openWallet } = useWallet();
  const [busy, setBusy] = useState<{ action: Action; step: CreateStep } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [confirmRenounce, setConfirmRenounce] = useState(false);
  const connected = state.status === "connected" ? state.address : undefined;
  const restoring = state.status === "reconnecting" || state.status === "connecting";
  const isOwner = Boolean(owner && connected && owner.toLowerCase() === connected.toLowerCase());
  // Exchanges and pools are worked out here from the token's address (CREATE2), never taken from the server's
  // answer; the server only says which of these pools are marked and hold liquidity.
  const dexes = dexOptions(chain);
  // Every pair the token can be added with (coin, USDT, USDC; tax tokens: the coin only). The exchange and the pair
  // with liquidity are picked by themselves, so liquidity added as TOKEN/USDT ticks the step and is what gets locked.
  const myPools = v2PairPools(chain, token, kind === "tax");
  const usable = dexes.filter((d) => kind !== "tax" || dexTakesTaxTokens(d));
  const liquid = (id: string | undefined) => (id ? liquidity[id]?.has === true : false);
  const [dexId, setDexId] = useState(() => (usable.find((d) => liquid(d.id)) ?? usable[0])?.id ?? "");
  const dex = usable.find((d) => d.id === dexId) ?? usable[0];
  const chosenPool = chosenPairPool(myPools, liquidity, dex?.id);
  const markedPool = chosenPool
    ? pools.find((p) => p.address.toLowerCase() === chosenPool.address.toLowerCase())
    : undefined;
  const poolToMark = kind === "tax" && chosenPool && markedPool ? chosenPool : null;
  const lockUrl = lockBase && chosenPool ? `${lockBase}?chain=${chain}&token=${chosenPool.address}` : null;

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
                : outcome.reason === "slow"
                  ? errors.noAnswer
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

  const exchange = dex?.name ?? "";
  const builtIn = dex ? liquidityDexes(chain).some((d) => d.id === dex.id) : false;
  const steps: StepProps[] = [];
  if (poolToMark && markedPool)
    steps.push({
      id: "pool",
      title: s.poolTitle,
      info: s.poolInfo,
      example: s.examples.pool,
      learn: "liquidity",
      done: markedPool.marked,
      doneText: s.poolDone,
      body: (
        <>
          <p>{fill(s.poolText, { exchange: poolToMark.exchange, pair: `${symbol}/${poolToMark.pairedWith}` })}</p>
          <p className="technical text-xs break-all">{poolToMark.address}</p>
          {button("setPool", s.poolButton)}
          {usable.length > 1 && <p className="text-xs">{s.poolMore}</p>}
        </>
      ),
    });
  if (dex)
    steps.push({
      id: "liquidity",
      title: s.liquidityTitle,
      info: s.liquidityInfo,
      example: s.examples.liquidity,
      learn: "liquidity",
      done: chosenPool !== null && liquid(dex.id),
      doneText: chosenPool
        ? fill(s.liquidityDonePair, { pair: `${symbol}/${chosenPool.pairedWith}`, exchange })
        : s.liquidityDone,
      body: (
        <>
          <p>{fill(s.liquidityText, { coin: nativeSymbol, exchange })}</p>
          {dex.kind === "concentrated" && <p>{fill(s.concentratedNote, { exchange })}</p>}
          {dex.solidly && <p>{fill(s.solidlyLockNote, { exchange })}</p>}
          {liquidityChain && builtIn && (
            <div className="rounded-xl border border-border bg-background p-4">
              <AddLiquidityPanel
                chains={[liquidityChain]}
                fixed={{ chain, token }}
                dexId={dex.id}
                strings={liquidityStrings}
                locale={locale}
                lockBase={lockBase}
                nativeOnly={kind === "tax"}
                onAdded={() => router.refresh()}
              />
            </div>
          )}
          {!dex.prefill && <p>{fill(s.liquidityManual, { exchange })}</p>}
          {
            <>
              {liquidityChain && builtIn && <p className="text-xs font-medium">{liquidityStrings.external}</p>}
              <a
                href={dex.url(token)}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
              >
                <ExternalLink aria-hidden="true" />
                {fill(s.liquidityButton, { exchange })}
              </a>
              <p className="text-xs">{fill(s.liquidityExternal, { exchange })}</p>
            </>
          }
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
  if (lockBase && dex)
    steps.push({
      id: "lock",
      title: s.lockTitle,
      info: s.lockInfo,
      example: s.examples.lock,
      learn: "lock",
      optional: true,
      // Read from the lock contract: some LP tokens of the pool with liquidity are locked in CRYPY's lock.
      done: liquid(dex.id) && liquidity[dex.id]?.locked === true,
      doneText: s.lockDone,
      body: (
        <>
          <p>{s.lockText}</p>
          {!lockUrl ? (
            <p className="text-xs">{fill(s.lockConcentrated, { exchange })}</p>
          ) : liquid(dex.id) ? (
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
          {kind === "standard" && (
            <p data-testid="tc-trading-open" className="mt-2 text-sm text-low">
              {s.tradingOpenStandard}
            </p>
          )}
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

        {dexes.length > 1 && (
          <DexChooser
            dexes={dexes}
            value={dex?.id ?? ""}
            onChange={setDexId}
            taxToken={kind === "tax"}
            liquidity={liquidity}
            s={s}
          />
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

/** The exchange for the first pool, as cards (a native radio group). Concentrated pools are off for tax tokens. */
function DexChooser({
  dexes,
  value,
  onChange,
  taxToken,
  liquidity,
  s,
}: {
  dexes: readonly DexOption[];
  value: string;
  onChange: (id: string) => void;
  taxToken: boolean;
  liquidity: Record<string, PoolLiquidity>;
  s: DoneStrings["next"];
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">
        {s.exchangeTitle}
        <InfoTip id="tc-exchange" label={s.exchangeTitle} text={s.exchangeInfo} learn="liquidity" />
        <span className="block text-xs font-normal text-muted-foreground">{s.exchangeHint}</span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {dexes.map((d, i) => {
          const off = taxToken && !dexTakesTaxTokens(d);
          const chips = [
            ...(i === 0 ? [{ text: s.recommended, tone: "bg-primary/12 text-primary" }] : []),
            ...(liquidity[d.id]?.has === true ? [{ text: s.hasLiquidity, tone: "bg-low/15 text-low" }] : []),
            off
              ? { text: s.notForTax, tone: "bg-muted text-muted-foreground" }
              : d.kind === "v2"
                ? { text: s.lockable, tone: "bg-low/15 text-low" }
                : { text: s.notLockable, tone: "bg-high/15 text-high" },
          ];
          return (
            <label
              key={d.id}
              className={cn(
                "flex min-h-12 items-start gap-3 rounded-xl border px-4 py-3 text-sm",
                off ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                value === d.id ? "border-primary bg-primary/8" : "border-border hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="tc-exchange"
                value={d.id}
                checked={value === d.id}
                disabled={off}
                onChange={() => onChange(d.id)}
                className="mt-0.5 size-4 shrink-0"
              />
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="font-medium">{d.name}</span>
                <span className="flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <span key={c.text} className={cn("rounded-full px-2 py-0.5 text-xs font-medium", c.tone)}>
                      {c.text}
                    </span>
                  ))}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {taxToken && dexes.some((d) => d.kind === "concentrated") && (
        <p className="text-xs text-muted-foreground">{s.taxConcentrated}</p>
      )}
      {taxToken && dexes.some((d) => d.solidly) && (
        <p className="text-xs text-muted-foreground">
          {fill(s.taxSolidly, { exchange: dexes.find((d) => d.solidly)!.name })}
        </p>
      )}
    </fieldset>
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
