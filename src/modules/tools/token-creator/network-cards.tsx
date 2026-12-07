"use client";

import type { ReactNode } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { cn } from "@/lib/utils";

export interface NetworkCardOption {
  key: string;
  /** Shown next to the logo. */
  label: string;
  /** Logo file in /public/chains (a test network uses its mainnet's logo). */
  icon: string;
  testnet: boolean;
  /** CRYPY's contracts aren't on this network yet: shown with a "Coming soon" tag and can't be picked. */
  soon?: boolean;
}

/**
 * Network choice as logo cards (Token Creator and Token Lock): a native radio group, so arrow keys, Tab and screen
 * readers work as usual. Main networks first, then test networks with a "Testnet" tag. Wraps to one column on phones.
 */
export function NetworkCards({
  name,
  legend,
  options,
  value,
  onChange,
  titles,
}: {
  name: string;
  /** The fieldset's legend (label, "?" and hint). */
  legend: ReactNode;
  options: readonly NetworkCardOption[];
  value: string;
  onChange: (key: string) => void;
  titles: { mainnets: string; testnets: string; testnetTag: string; soonTag: string };
}) {
  const groups = [
    { key: "main", title: titles.mainnets, list: options.filter((c) => !c.testnet) },
    { key: "test", title: titles.testnets, list: options.filter((c) => c.testnet) },
  ].filter((g) => g.list.length > 0);
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {groups.map((g) => (
        <div key={g.key} className="flex flex-col gap-2">
          {groups.length > 1 && (
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.title}</span>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {g.list.map((c) => (
              <label
                key={c.key}
                className={cn(
                  "flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3",
                  c.soon
                    ? "border-border text-muted-foreground"
                    : value === c.key
                      ? "cursor-pointer border-primary bg-primary/8"
                      : "cursor-pointer border-border hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  value={c.key}
                  checked={value === c.key}
                  disabled={c.soon}
                  onChange={() => onChange(c.key)}
                  className="size-4"
                />
                <ChainIcon chain={c.icon} size={24} />
                <span className="font-medium">{c.label}</span>
                {c.soon && (
                  <span className="ms-auto rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
                    {titles.soonTag}
                  </span>
                )}
                {c.testnet && !c.soon && (
                  <span className="ms-auto rounded-full bg-high/15 px-2 py-0.5 text-xs font-semibold text-high">
                    {titles.testnetTag}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
