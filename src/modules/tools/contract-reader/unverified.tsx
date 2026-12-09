"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { AbiFunction } from "viem";
import { buttonVariants } from "@/components/ui/button-variants";
import { type AbiField, type ContractAbi, MAX_PASTED_ABI, type ReadAnswer, parsePastedAbi } from "@/lib/contracts/abi";
import { guessKind, guessedFunction } from "@/lib/contracts/selectors";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { FieldError, Panel, fill, inputClass } from "../shared/ui";
import { isFailure, postReads } from "./api";
import type { ContractReaderStrings } from "./types";
import { type AddressKinds, ValueView } from "./values";

type ReadError = Extract<ReadAnswer, { ok: false }>["error"];

interface Guess {
  selector: string;
  signature: string | null;
}

/** "Paste an ABI yourself": checked in the browser; nothing is sent until a read. */
export function PasteAbi({
  strings,
  onUse,
  onCancel,
}: {
  strings: ContractReaderStrings;
  onUse: (abi: ContractAbi) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const p = strings.paste;
  return (
    <Panel data-testid="paste-abi">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = parsePastedAbi(text);
          if (!parsed.ok) return setError(p.errors[parsed.reason]);
          setError(null);
          onUse(parsed.abi);
        }}
      >
        <h3 className="font-heading text-base font-semibold">{p.title}</h3>
        <label htmlFor={`${id}-abi`} className="text-sm font-medium">
          {p.label}
        </label>
        <textarea
          id={`${id}-abi`}
          dir="ltr"
          rows={8}
          spellCheck={false}
          maxLength={MAX_PASTED_ABI + 1}
          value={text}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={`${id}-hint ${id}-error`}
          onChange={(e) => setText(e.target.value)}
          className={cn(inputClass, "technical text-xs")}
        />
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {p.hint}
        </p>
        <FieldError id={`${id}-error`}>{error ?? ""}</FieldError>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonVariants({ variant: "default", size: "md" })}>
            {p.use}
          </button>
          <button type="button" onClick={onCancel} className={buttonVariants({ variant: "outline", size: "md" })}>
            {p.cancel}
          </button>
        </div>
      </form>
    </Panel>
  );
}

/**
 * An unverified contract (design canvas "Unverified"): a warning, links to the token safety scan, Compare bytecode
 * and Paste an ABI, and the functions found in its bytecode with guessed names. A guessed read without inputs can be
 * read (an ordinary eth_call); a wrong guess gives an empty answer or an error.
 */
export default function Unverified({
  chain,
  address,
  strings,
  locale,
  onPaste,
  onError,
}: {
  chain: string;
  address: string;
  strings: ContractReaderStrings;
  locale: string;
  onPaste: () => void;
  onError: (code: string | undefined) => void;
}) {
  const u = strings.unverified;
  const [guesses, setGuesses] = useState<Guess[] | "loading" | null>("loading");
  const [answers, setAnswers] = useState<Record<string, Shown | "busy">>({});
  const [kinds, setKinds] = useState<AddressKinds>({});

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/contract/selectors?chain=${chain}&address=${address}`)
      .then((r) => r.json() as Promise<{ ok: boolean; data?: { functions: Guess[] } }>)
      .then((body) => live && setGuesses(body.ok && body.data ? body.data.functions : null))
      .catch(() => live && setGuesses(null));
    return () => {
      live = false;
    };
  }, [chain, address]);

  const read = async (signature: string) => {
    const fn = guessedFunction(signature) as AbiFunction | null;
    if (!fn) return;
    setAnswers((prev) => ({ ...prev, [signature]: "busy" }));
    try {
      const reply = await postReads(chain, address, [{ signature, args: [], fn }]);
      if (isFailure(reply)) {
        if (reply.error === "DAILY_LIMIT" || reply.error === "RATE_LIMITED") onError(reply.error);
        setAnswers((prev) => ({ ...prev, [signature]: "failed" }));
        return;
      }
      setKinds((prev) => ({ ...prev, ...reply.kinds }));
      setAnswers((prev) => ({ ...prev, [signature]: answerOf(reply.results[0]) }));
    } catch {
      setAnswers((prev) => ({ ...prev, [signature]: "failed" }));
    }
  };

  const list = guesses !== "loading" && guesses ? guesses : [];
  const named = list.filter((g) => g.signature).length;

  return (
    <div className="flex flex-col gap-4" data-testid="unverified">
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-heading text-lg font-semibold">{u.title}</h2>
          <span className="rounded-full bg-medium/14 px-2 py-0.5 text-xs font-medium text-medium">{u.chip}</span>
        </div>
        <p dir="ltr" className="technical text-sm break-all text-muted-foreground">
          {address}
        </p>
        <p className="text-sm">{u.text}</p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={localePath(locale as never, `/token/${chain}/${address}`)}
            prefetch={false}
            className={buttonVariants({ variant: "default", size: "md" })}
          >
            {u.runScan}
          </Link>
          <Link
            href={`${localePath(locale as never, "/tools/bytecode-compare")}?chain=${chain}&a=${address}`}
            prefetch={false}
            className={buttonVariants({ variant: "outline", size: "md" })}
          >
            {u.compare}
          </Link>
          <button type="button" onClick={onPaste} className={buttonVariants({ variant: "outline", size: "md" })}>
            {u.paste}
          </button>
        </div>
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-heading text-base font-semibold">{u.selectorsTitle}</h3>
          {list.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {fill(u.selectorsCount, { found: list.length, named })}
            </span>
          )}
        </div>
        {guesses === "loading" && <p className="mt-2 text-sm text-muted-foreground">{u.loading}</p>}
        {guesses !== "loading" && list.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{u.none}</p>}
        {list.length > 0 && (
          <ul className="mt-2 flex flex-col divide-y" data-testid="selectors">
            {list.map((g) => {
              const kind = guessKind(g.signature);
              const readable = kind === "read" && g.signature !== null && guessedFunction(g.signature) !== null;
              const answer = g.signature ? answers[g.signature] : undefined;
              return (
                <li key={g.selector} className="flex flex-col gap-1 py-2" data-testid="selector-row">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span dir="ltr" className="technical min-w-0 flex-1 break-all font-medium">
                      {g.signature ?? u.unknown}
                    </span>
                    <span dir="ltr" className="technical text-xs text-muted-foreground">
                      {g.selector}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        readable ? "bg-low/14 text-low" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {readable ? u.readPossible : kind === "write" ? u.write : u.unknown}
                    </span>
                    {readable && (
                      <button
                        type="button"
                        disabled={answer === "busy"}
                        onClick={() => void read(g.signature!)}
                        className={buttonVariants({ variant: "outline", size: "md" })}
                      >
                        {answer === "busy" ? strings.reading : strings.read}
                      </button>
                    )}
                  </div>
                  {answer === "failed" && <p className="text-sm text-high">{strings.results.failed}</p>}
                  {answer && typeof answer === "object" && answer.kind === "error" && (
                    <p className="text-sm text-high">{strings.results[answer.error]}</p>
                  )}
                  {answer && typeof answer === "object" && answer.kind === "fields" && (
                    <div className="text-sm">
                      {answer.fields.length === 0 && <span className="text-muted-foreground">{strings.noValue}</span>}
                      {answer.fields.map((f, i) => (
                        <ValueView
                          key={i}
                          field={f}
                          locale={locale}
                          kinds={kinds}
                          strings={{
                            withDecimals: strings.withDecimals,
                            contractTag: strings.cards.contractTag,
                            walletTag: strings.cards.walletTag,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{u.note}</p>
        <p className="mt-1 text-xs text-muted-foreground">{u.namesNote}</p>
      </Panel>
    </div>
  );
}

type Shown = "failed" | { kind: "fields"; fields: AbiField[] } | { kind: "error"; error: ReadError };

function answerOf(answer: ReadAnswer | undefined): Shown {
  if (!answer) return "failed";
  return answer.ok ? { kind: "fields", fields: answer.fields } : { kind: "error", error: answer.error };
}
