"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import type { TcChainKey } from "@/config/token-creator";
import { cn } from "@/lib/utils";
import { MyPools, type PoolTarget } from "./my-pools";
import { AddLiquidityPanel, type LiquidityChain } from "./panel";
import { RemoveLiquidityPanel } from "./remove-panel";
import type { AddLiquidityStrings, LiquidityTabStrings, PoolsStrings, RemoveLiquidityStrings } from "./strings";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TABS = ["add", "remove", "pools"] as const;
type Tab = (typeof TABS)[number];

/**
 * The standalone page: Add, Remove and My pools as tabs of one tool (one page, one set of network rules; the Token
 * Creator's result page links straight to it). A link may name the tab, network, token, exchange and pair coin
 * (?tab=&chain=&token=&dex=&pair=); anything else is ignored, and every value is still checked like typed input.
 */
export function AddLiquidityStandalone({
  chains,
  strings,
  remove,
  pools,
  tabs,
  locale,
  lockBase,
  locksUrl,
  testnetBar = null,
}: {
  chains: readonly LiquidityChain[];
  strings: AddLiquidityStrings;
  remove: RemoveLiquidityStrings;
  pools: PoolsStrings;
  tabs: LiquidityTabStrings;
  locale: string;
  lockBase: string | null;
  locksUrl: string | null;
  /** The "test networks: coins have no value" note, shown only while a test network is the chosen one. */
  testnetBar?: ReactNode;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tabParam = params.get("tab") ?? "";
  const tab: Tab = (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : "add";
  const chain = params.get("chain") ?? "";
  const token = params.get("token") ?? "";
  const initial = {
    chain: chains.some((c) => c.key === chain) ? (chain as TcChainKey) : null,
    token: ADDRESS.test(token) ? token : "",
    dexId: params.get("dex") ?? undefined,
    pair: params.get("pair") ?? undefined,
  };

  const go = (next: Tab, target?: PoolTarget) => {
    const q = new URLSearchParams();
    if (next !== "add") q.set("tab", next);
    if (target) {
      q.set("chain", target.chain);
      q.set("token", target.token);
      q.set("dex", target.dexId);
      q.set("pair", target.pair);
    }
    const text = q.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };

  const heading = tab === "add" ? strings.title : tab === "remove" ? remove.title : pools.title;
  const intro = tab === "add" ? strings.intro : tab === "remove" ? remove.intro : pools.intro;
  const panelKey = `${tab}|${initial.chain}|${initial.token}|${initial.dexId}|${initial.pair}`;
  // The network each tab starts on (as the panels pick it), until the person chooses another one there.
  const startChain = (tab === "pools" ? null : initial.chain) ?? chains[0]?.key ?? null;
  const [picked, setPicked] = useState<{ key: string; chain: TcChainKey } | null>(null);
  const shownChain = picked?.key === panelKey ? picked.chain : startChain;
  const onChainChange = (chain: TcChainKey) => setPicked({ key: panelKey, chain });
  const onTestnet = chains.find((c) => c.key === shownChain)?.testnet ?? false;

  return (
    <>
      {onTestnet && testnetBar}
      <section
        aria-labelledby="add-liquidity-title"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div
          role="tablist"
          aria-label={tabs.label}
          className="flex w-fit flex-wrap rounded-lg border border-border p-1"
        >
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`liquidity-tab-${t}`}
              aria-selected={tab === t}
              aria-controls="liquidity-tabpanel"
              onClick={() => tab !== t && go(t)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {tabs[t]}
            </button>
          ))}
        </div>
        <div
          id="liquidity-tabpanel"
          role="tabpanel"
          aria-labelledby={`liquidity-tab-${tab}`}
          className="flex flex-col gap-4"
        >
          <div>
            <h2 id="add-liquidity-title" className="text-xl font-semibold">
              {heading}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{intro}</p>
          </div>
          {tab === "add" && (
            <AddLiquidityPanel
              key={panelKey}
              chains={chains}
              fixed={null}
              initial={initial}
              strings={strings}
              locale={locale}
              lockBase={lockBase}
              heading={false}
              onChainChange={onChainChange}
            />
          )}
          {tab === "remove" && (
            <RemoveLiquidityPanel
              key={panelKey}
              chains={chains}
              initial={initial}
              strings={remove}
              add={strings}
              locale={locale}
              locksUrl={locksUrl}
              onChainChange={onChainChange}
            />
          )}
          {tab === "pools" && (
            <MyPools
              chains={chains}
              strings={pools}
              add={strings}
              locale={locale}
              lockBase={lockBase}
              onOpen={(next, target) => go(next, target)}
              onChainChange={onChainChange}
            />
          )}
        </div>
      </section>
    </>
  );
}
