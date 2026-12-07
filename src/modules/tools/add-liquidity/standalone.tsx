"use client";

import { useSearchParams } from "next/navigation";
import type { TcChainKey } from "@/config/token-creator";
import { AddLiquidityPanel, type LiquidityChain } from "./panel";
import type { AddLiquidityStrings } from "./strings";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The standalone page's panel: a link may name the network and token (?chain=&token=); anything else is ignored. */
export function AddLiquidityStandalone({
  chains,
  strings,
  locale,
  lockBase,
}: {
  chains: readonly LiquidityChain[];
  strings: AddLiquidityStrings;
  locale: string;
  lockBase: string | null;
}) {
  const params = useSearchParams();
  const chain = params.get("chain") ?? "";
  const token = params.get("token") ?? "";
  const initial = {
    chain: chains.some((c) => c.key === chain) ? (chain as TcChainKey) : null,
    token: ADDRESS.test(token) ? token : "",
  };
  return (
    <section
      aria-labelledby="add-liquidity-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div>
        <h2 id="add-liquidity-title" className="text-xl font-semibold">
          {strings.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{strings.intro}</p>
      </div>
      <AddLiquidityPanel
        key={`${initial.chain}|${initial.token}`}
        chains={chains}
        fixed={null}
        initial={initial}
        strings={strings}
        locale={locale}
        lockBase={lockBase}
        heading={false}
      />
    </section>
  );
}
