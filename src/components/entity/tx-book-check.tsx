"use client";

import { ShieldAlert } from "lucide-react";
import { looksAlike } from "@/lib/activity/suspicious";
import { shortenId } from "@/lib/format/amount";
import { useBook } from "@/modules/tools/address-book/store";
import { fill } from "./approvals-shared";

/**
 * Transaction page (F-051): an address in this transaction that starts and ends like one saved in the visitor's
 * address book, but isn't it. Runs in the browser only; the book never leaves it. Renders nothing otherwise.
 */
export function TxBookCheck({
  addresses,
  strings: s,
}: {
  addresses: string[];
  strings: { title: string; heuristic: string; body: string; advice: string };
}) {
  const book = useBook();
  const saved = book.entries.filter((e) => e.family === "evm");
  const exact = new Set(saved.map((e) => e.address.toLowerCase()));
  const matches = addresses.flatMap((address) => {
    if (exact.has(address)) return [];
    const entry = saved.find((e) => looksAlike(address, e.address));
    return entry ? [{ address, entry }] : [];
  });
  if (matches.length === 0) return null;
  return (
    <section
      role="alert"
      data-testid="tx-suspicious-book"
      className="flex items-start gap-3 rounded-xl border border-critical/50 bg-critical/8 p-4 text-sm"
    >
      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <p className="font-semibold">
          {s.title}{" "}
          <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">{s.heuristic}</span>
        </p>
        {matches.map(({ address, entry }) => (
          <p key={address}>
            {fill(s.body, {
              address: shortenId(address, 12, 10),
              label: entry.label,
              saved: shortenId(entry.address, 12, 10),
            })}
          </p>
        ))}
        <p className="font-medium">{s.advice}</p>
      </div>
    </section>
  );
}
