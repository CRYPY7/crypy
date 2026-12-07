"use client";

import { AlertTriangle } from "lucide-react";
import type { TcChainKey } from "@/config/token-creator";
import type { DexOption } from "@/lib/token-creator/onchain";
import { cn } from "@/lib/utils";
import { inputClass } from "../shared/ui";
import { InfoTip } from "../token-creator/info-tip";
import type { LiquidityChain } from "./panel";
import type { AddLiquidityStrings } from "./strings";

/**
 * The pool choice shared by Add and Remove liquidity: network and token (unless the page fixed them), the exchange and
 * the pair coin. Presentational: each panel keeps its own choice.
 */
export function PoolPicker({
  chains,
  chain,
  onChain,
  tokenText,
  onToken,
  showToken,
  dexes,
  dexId,
  onDex,
  stables,
  pair,
  onPair,
  idPrefix,
  s,
}: {
  chains: readonly LiquidityChain[];
  chain: LiquidityChain;
  onChain: (key: TcChainKey) => void;
  tokenText: string;
  onToken: (text: string) => void;
  showToken: boolean;
  /** Exchanges to choose from; null when the page fixed the exchange. */
  dexes: readonly DexOption[] | null;
  dexId: string | undefined;
  onDex: (id: string) => void;
  stables: readonly { symbol: string; address: string }[];
  pair: string;
  onPair: (pair: string) => void;
  idPrefix: string;
  s: AddLiquidityStrings;
}) {
  const validToken = /^0x[0-9a-fA-F]{40}$/.test(tokenText.trim());
  return (
    <>
      {showToken && (
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{s.network}</span>
            <select value={chain.key} onChange={(e) => onChain(e.target.value as TcChainKey)} className={inputClass}>
              {chains.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{s.tokenLabel}</span>
            <input
              value={tokenText}
              onChange={(e) => onToken(e.target.value)}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              aria-invalid={tokenText.trim() !== "" && !validToken}
              data-testid={`${idPrefix}-token`}
              className={cn(inputClass, "technical")}
            />
            <span className="text-xs text-muted-foreground">
              {tokenText.trim() !== "" && !validToken ? s.tokenInvalid : s.tokenHint}
            </span>
          </label>
        </div>
      )}

      {dexes && dexes.length > 1 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 font-medium text-foreground">
            {s.exchange}
            <InfoTip id={`${idPrefix}-help-dex`} label={s.exchange} text={s.exchangeInfo} moreInfo={s.moreInfo} />
          </legend>
          <div className="flex flex-wrap gap-2">
            {dexes.map((d) => (
              <label
                key={d.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2",
                  dexId === d.id ? "border-primary bg-primary/8" : "border-border hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-dex`}
                  checked={dexId === d.id}
                  onChange={() => onDex(d.id)}
                  className="size-4"
                />
                {d.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {stables.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 font-medium text-foreground">
            {s.pairWith}
            <InfoTip id={`${idPrefix}-help-pair`} label={s.pairWith} text={s.pairInfo} moreInfo={s.moreInfo} />
          </legend>
          <div className="flex w-fit flex-wrap rounded-lg border border-border p-1">
            {[
              { id: "native", label: chain.nativeSymbol },
              ...stables.map((c) => ({ id: c.address, label: c.symbol })),
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={pair === option.id}
                onClick={() => onPair(option.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium",
                  pair === option.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

export function Warning({ tone, children }: { tone: "critical" | "high"; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        "flex items-start gap-2 rounded-lg p-3",
        tone === "critical" ? "bg-critical/8 text-critical" : "bg-high/10 text-high",
      )}
    >
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </li>
  );
}
