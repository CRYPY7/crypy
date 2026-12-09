"use client";

import { useEffect, useMemo, useState } from "react";
import { CopyButton } from "@/components/entity/copy-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { type CodeToken, type SourceFile, highlightLine } from "@/lib/contracts/sources";
import { cn } from "@/lib/utils";
import { Panel, fill } from "../shared/ui";
import type { ChainInfo, ContractReaderStrings, Loaded } from "./types";

interface Sources {
  via: "sourcify" | "etherscan";
  name: string;
  compiler: string | null;
  files: SourceFile[];
}

const MAX_LINES = 4_000;
const tone: Record<CodeToken["kind"], string> = {
  comment: "text-muted-foreground",
  string: "text-low",
  keyword: "text-primary",
  type: "text-medium",
  number: "text-medium",
  plain: "",
};

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * Source tab (design canvas "Source"): the verified files of the contract or, for a proxy, of its implementation; a
 * file list, a read-only code view with line numbers and light Solidity colours, Copy file, Download all (one JSON
 * file of path → source) and the ABI as JSON. The source is untrusted text: rendered as text, never as HTML.
 */
export default function SourceTab({
  loaded,
  chain,
  strings,
}: {
  loaded: Loaded;
  chain: ChainInfo;
  strings: ContractReaderStrings;
}) {
  const s = strings.source;
  const implementation = loaded.proxy && loaded.proxy.kind !== "diamond" ? loaded.proxy.implementation : null;
  const [which, setWhich] = useState<"implementation" | "proxy">(implementation ? "implementation" : "proxy");
  const target = which === "implementation" && implementation ? implementation : loaded.address;
  const [sources, setSources] = useState<Sources | "loading" | null>("loading");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSources("loading");
    setSelected(0);
    fetch(`/api/v1/contract/source?chain=${loaded.chain}&address=${target}`)
      .then((r) => r.json() as Promise<{ ok: boolean; data?: Sources }>)
      .then((body) => live && setSources(body.ok && body.data ? body.data : null))
      .catch(() => live && setSources(null));
    return () => {
      live = false;
    };
  }, [loaded.chain, target]);

  const file = sources && sources !== "loading" ? sources.files[selected] : undefined;
  const lines = useMemo(() => {
    if (!file) return [];
    const all = file.content.split("\n").slice(0, MAX_LINES);
    let inComment = false;
    return all.map((line) => {
      const result = highlightLine(line, inComment);
      inComment = result.inComment;
      return result.tokens;
    });
  }, [file]);
  const lineCount = file ? file.content.split("\n").length : 0;
  const abiJson = JSON.stringify([...loaded.functions, ...loaded.events], null, 2);

  return (
    <Panel className="flex flex-col gap-4" data-testid="source-tab">
      {implementation && (
        <div role="group" className="flex flex-wrap gap-2">
          {(["implementation", "proxy"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={which === key}
              onClick={() => setWhich(key)}
              className={buttonVariants({ variant: which === key ? "default" : "outline", size: "md" })}
            >
              {s[key]}
            </button>
          ))}
        </div>
      )}
      {sources === "loading" && <p className="text-sm text-muted-foreground">{s.loading}</p>}
      {sources === null && <p className="text-sm text-muted-foreground">{s.missing}</p>}
      {sources && sources !== "loading" && (
        <>
          <p className="text-sm">
            {fill(s.verifiedOn, { sources: sources.via === "sourcify" ? "Sourcify" : chain.explorer.name })}
            {sources.compiler && (
              <span dir="ltr" className="technical ms-2 text-muted-foreground">
                · {sources.compiler}
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">{s.untrusted}</p>
          <div className="flex flex-wrap items-center gap-2">
            {file && <CopyButton value={file.content} label={s.copyFile} copiedLabel={strings.header.copied} />}
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "md" })}
              onClick={() =>
                download(
                  `${sources.name || target}-sources.json`,
                  JSON.stringify(Object.fromEntries(sources.files.map((f) => [f.path, f.content])), null, 2),
                )
              }
            >
              {s.downloadAll}
            </button>
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "md" })}
              onClick={() => download(`${loaded.name || loaded.address}-abi.json`, abiJson)}
            >
              {s.abiJson}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_1fr]">
            <nav aria-label={s.files} className="flex max-h-72 flex-col gap-1 overflow-auto">
              {sources.files.map((f, i) => (
                <button
                  key={f.path}
                  type="button"
                  aria-current={i === selected ? "true" : undefined}
                  onClick={() => setSelected(i)}
                  dir="ltr"
                  className={cn(
                    "technical rounded-lg px-2 py-1 text-start text-xs break-all hover:bg-muted",
                    i === selected && "bg-muted font-semibold",
                  )}
                >
                  {f.path}
                </button>
              ))}
            </nav>
            {file && (
              <div className="min-w-0">
                <pre
                  dir="ltr"
                  className="technical max-h-[calc(100dvh-10rem)] overflow-auto rounded-xl border border-border bg-muted/40 p-3 text-xs"
                  data-testid="source-code"
                >
                  <code>
                    {lines.map((tokens, i) => (
                      <div key={i} className="flex">
                        <span
                          aria-hidden="true"
                          className="w-10 shrink-0 pe-3 text-end text-muted-foreground select-none"
                        >
                          {i + 1}
                        </span>
                        <span className="whitespace-pre">
                          {tokens.map((t, j) =>
                            t.kind === "plain" ? (
                              t.text
                            ) : (
                              <span key={j} className={tone[t.kind]}>
                                {t.text}
                              </span>
                            ),
                          )}
                        </span>
                      </div>
                    ))}
                  </code>
                </pre>
                {lineCount > MAX_LINES && (
                  <p className="mt-1 text-xs text-muted-foreground">{fill(s.truncated, { count: MAX_LINES })}</p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
