"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { CheckText } from "@/lib/statement/check-text";
import type { Clock } from "@/lib/statement/clock";
import { fileName } from "@/lib/statement/present";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import type { StatementView } from "@/lib/statement/view";
import type { StatementChain } from "./widget";

type Kind = "pdf" | "xlsx" | "csv" | "json";
const OTHERS = [
  ["xlsx", "Excel"],
  ["csv", "CSV"],
  ["json", "JSON"],
] as const;

function save(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** All four files are made here in the browser; the code and the PDF's font load only when one is asked for. */
export function Downloads({
  s,
  view,
  chain,
  locale,
  nameOf,
  check,
  clock,
}: {
  s: WalletStatementStrings;
  view: StatementView;
  chain: StatementChain;
  locale: string;
  nameOf: (address: string | null, name: string | null) => string;
  check: CheckText;
  clock: Clock;
}) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [failed, setFailed] = useState(false);

  const make = async (kind: Kind) => {
    const name = `${fileName(view)}.${kind}`;
    if (kind === "pdf") {
      const [{ statementPdf }, font] = await Promise.all([
        import("@/lib/statement/pdf"),
        fetch("/fonts/geist-regular.ttf").then((r) => {
          if (!r.ok) throw new Error("The PDF font couldn't be loaded");
          return r.arrayBuffer();
        }),
      ]);
      const pdf = await statementPdf(view, new Uint8Array(font), {
        s,
        locale,
        chainName: chain.name,
        nativeSymbol: chain.symbol,
        explorer: chain.explorer,
        url: `${window.location.host}${window.location.pathname}`,
        nameOf: (r) => nameOf(r.who, r.name),
        check,
        clock,
      });
      return save(pdf, "application/pdf", name);
    }
    const files = await import("@/lib/statement/files");
    if (kind === "csv") return save(files.statementCsv(view, s, chain.symbol, clock), "text/csv;charset=utf-8", name);
    if (kind === "json") return save(files.statementJson(view), "application/json", name);
    const sheet = files.statementXlsx(view, s, chain.symbol, clock) as Uint8Array<ArrayBuffer>;
    return save(sheet, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name);
  };

  const run = async (kind: Kind) => {
    setBusy(kind);
    setFailed(false);
    await make(kind).catch(() => setFailed(true));
    setBusy(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run("pdf")}
          className={buttonVariants({ size: "md" })}
        >
          {busy === "pdf" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
          {busy === "pdf" ? s.download.making : s.download.pdf}
        </button>
        {OTHERS.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            disabled={busy !== null}
            onClick={() => void run(kind)}
            className={buttonVariants({ variant: "outline", size: "md" })}
          >
            {label}
          </button>
        ))}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-critical">
          {s.download.failed}
        </p>
      )}
    </div>
  );
}
