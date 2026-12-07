"use client";

import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { ChainHoldings } from "@/lib/portfolio/holdings";
import { holdingsCsv } from "@/lib/portfolio/holdings-csv";

/** F-235: download the balances shown on the address page as CSV (Pro; built in the browser). */
export function HoldingsExport({
  address,
  chains,
  label,
}: {
  address: string;
  chains: ChainHoldings[];
  label: string;
}) {
  return (
    <button
      type="button"
      data-testid="holdings-csv"
      disabled={chains.length === 0}
      className={buttonVariants({ variant: "outline", size: "sm" })}
      onClick={() => {
        const blob = new Blob([holdingsCsv(address, chains)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `crypy-balances-${address.slice(0, 8)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download aria-hidden="true" />
      {label}
    </button>
  );
}
