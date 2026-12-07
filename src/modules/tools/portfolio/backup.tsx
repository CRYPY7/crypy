"use client";

import { Download, Upload } from "lucide-react";
import { useId, useState } from "react";
import { MAX_BACKUP_BYTES, portfolioBackup, restorePortfolio } from "@/lib/portfolio/backup";
import type { PortfolioData } from "@/lib/portfolio/storage";
import { fill } from "../shared/ui";
import type { PortfolioStrings } from "./widget";

const button =
  "inline-flex h-9 items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";

/** F-103: save the browser-kept portfolio to a file, and add the wallets of such a file back. */
export function PortfolioBackup({
  s,
  data,
  limit,
  save,
}: {
  s: PortfolioStrings;
  data: PortfolioData;
  limit: number;
  save: (data: PortfolioData) => void;
}) {
  const id = useId();
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  const download = () => {
    const blob = new Blob([portfolioBackup(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `crypy-portfolio-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    const result =
      file.size > MAX_BACKUP_BYTES
        ? ({ ok: false, error: "tooLarge" } as const)
        : restorePortfolio(data, await file.text(), limit);
    if (!result.ok) {
      setMessage({ text: s[`backupError_${result.error}`]!, bad: true });
      return;
    }
    if (result.added > 0) save(result.data);
    setMessage({
      text:
        fill(s.backupRestored!, { count: result.added }) +
        (result.skipped > 0 ? ` ${fill(s.backupSkipped!, { count: result.skipped })}` : ""),
      bad: false,
    });
  };

  return (
    <div className="mt-4 flex flex-col gap-2 text-sm" data-testid="portfolio-backup">
      <div className="flex flex-wrap items-center gap-2">
        {data.wallets.length > 0 && (
          <button type="button" onClick={download} className={button}>
            <Download className="size-4" aria-hidden="true" />
            {s.backupSave}
          </button>
        )}
        <label htmlFor={`${id}-file`} className={`${button} cursor-pointer`}>
          <Upload className="size-4" aria-hidden="true" />
          {s.backupRestore}
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(e) => {
            void restore(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{s.backupNote}</p>
      {message && (
        <p role="status" className={message.bad ? "text-critical" : "text-muted-foreground"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
