import { ShieldAlert } from "lucide-react";
import type { getTranslations } from "next-intl/server";
import type { TxDetails } from "@/lib/chains/types";
import { shortenId } from "@/lib/format/amount";
import { suspiciousTx, txAddresses } from "@/lib/tx/suspicious";
import { TxBookCheck } from "./tx-book-check";

/**
 * Suspicious transfer warning on transaction pages (F-051): zero-value "transferFrom" from someone else's wallet, dust
 * batches, fake copies of well-known tokens and look-alike addresses, from what the page already read. Server
 * component; the address-book check runs in the browser (the book never leaves it). Heuristic, never a safe verdict.
 */
export function TxSuspicious({
  tx,
  chainName,
  t,
}: {
  tx: TxDetails;
  chainName: string;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const findings = suspiciousTx(tx);
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.suspicious.${key}` as "entity.suspicious.advice", values);
  const book = {
    title: k("txTitle"),
    heuristic: k("heuristic"),
    body: k("txBook"),
    advice: k("advice"),
  };
  if (findings.length === 0) return <TxBookCheck addresses={txAddresses(tx)} strings={book} />;
  const lines = findings.map((f) => {
    switch (f.kind) {
      case "zero-value":
        return k(f.thirdParty ? "txZeroThirdParty" : "txZero", { count: f.count });
      case "dust-batch":
        return k("txDustBatch", { count: f.recipients });
      case "fake-token":
        return k("txFakeToken", {
          symbol: f.symbol,
          token: shortenId(f.token, 12, 10),
          copies: f.copies,
          chain: chainName,
        });
      case "lookalike":
        return k("txLookalike", { a: shortenId(f.a, 12, 10), b: shortenId(f.b, 12, 10) });
    }
  });
  return (
    <>
      <section
        role="alert"
        data-testid="tx-suspicious"
        className="flex items-start gap-3 rounded-xl border border-high/50 bg-high/8 p-4 text-sm"
      >
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-high" aria-hidden="true" />
        <div className="flex flex-col gap-1.5">
          <p className="font-semibold">
            {k("txTitle")}{" "}
            <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">
              {k("heuristic")}
            </span>
          </p>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className="font-medium">{k("advice")}</p>
          <p className="text-xs text-muted-foreground">{k("txNothingTaken")}</p>
        </div>
      </section>
      <TxBookCheck addresses={txAddresses(tx)} strings={book} />
    </>
  );
}
