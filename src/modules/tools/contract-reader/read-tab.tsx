"use client";

import Link from "next/link";
import { Check, ChevronDown, Copy, Info } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import type { AbiFunction } from "viem";
import { buttonVariants } from "@/components/ui/button-variants";
import { type ReadAnswer, isRead, signatureOf } from "@/lib/contracts/abi";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Panel, fill, inputClass } from "../shared/ui";
import { type At, type ReadReply, type Usage, isFailure, postReads, shareUrl } from "./api";
import type { ContractReaderStrings, Loaded } from "./types";
import { AMOUNT_NAME, type AddressKinds, type AmountInfo, ValueView } from "./values";

export type Answer = ReadAnswer | "failed";
export type Answers = Record<string, Answer>;

const MAX_ALL = 40;

/** "Read all" and single reads share this: the results, the plan's counter and the address tags. */
export interface ReadState {
  answers: Answers;
  kinds: AddressKinds;
  usage: Usage | null;
  /** The block the shown results were read at (past-block reads). */
  at: { block: number; time: number | null } | null;
}

function amountFor(fn: AbiFunction, outputIndex: number, token: AmountInfo | null): AmountInfo | null {
  if (!token) return null;
  const output = fn.outputs[outputIndex];
  if (!output || !/^uint\d*$/.test(output.type)) return null;
  return AMOUNT_NAME.test(fn.name) || (output.name && AMOUNT_NAME.test(output.name)) ? token : null;
}

/**
 * Read tab: one full-width toolbar (find, latest or past block, Read all, Share result); then the no-input functions
 * as a compact name | value table (bytes32 constants grouped and collapsed), the functions with inputs as a numbered
 * accordion, and beside them the reads counter, the shared-link note and the write note. Nothing here signs or sends.
 */
export function ReadTab({
  loaded,
  state,
  setState,
  token,
  strings,
  locale,
  walletAddress,
  onConnect,
  initialCall,
  onError,
}: {
  loaded: Loaded;
  state: ReadState;
  setState: (update: (prev: ReadState) => ReadState) => void;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
  walletAddress: string | null;
  onConnect: () => void;
  initialCall: { signature: string; args: string[] } | null;
  onError: (code: string | undefined) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"latest" | "past">("latest");
  const [pastBlock, setPastBlock] = useState("");
  const [pastDate, setPastDate] = useState("");
  const [pastError, setPastError] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [lastCall, setLastCall] = useState<{ signature: string; args: string[] } | null>(null);
  const [copied, setCopied] = useState(false);

  const reads = useMemo(() => loaded.functions.filter((fn) => isRead(fn)), [loaded]);
  const writes = useMemo(() => loaded.functions.filter((fn) => !isRead(fn)), [loaded]);
  const match = (fn: AbiFunction) => !query || fn.name.toLowerCase().includes(query.trim().toLowerCase());
  const noInputs = reads.filter((fn) => fn.inputs.length === 0 && match(fn));
  const withInputs = reads.filter((fn) => fn.inputs.length > 0 && match(fn));

  /** The past block or date chosen, or an error message; null for the latest block. */
  const at = (): At | null | "invalid" => {
    if (mode === "latest") return null;
    if (/^\d{1,12}$/.test(pastBlock.trim())) return { block: Number(pastBlock.trim()) };
    const time = Date.parse(`${pastDate}Z`);
    if (pastDate && Number.isFinite(time)) return { time: Math.floor(time / 1000) };
    return "invalid";
  };

  const apply = (reply: ReadReply, fallbackSignatures: string[]) => {
    setState((prev) => ({
      answers: {
        ...prev.answers,
        ...Object.fromEntries(fallbackSignatures.map((s) => [s, "failed" as const])),
        ...Object.fromEntries(reply.results.map((r) => [r.signature, r])),
      },
      kinds: { ...prev.kinds, ...reply.kinds },
      usage: reply.usage ?? prev.usage,
      at: reply.block !== undefined ? { block: reply.block, time: reply.blockTime ?? null } : null,
    }));
  };

  /** Runs reads a person started; false when the reply was a plan or node refusal (shown above). */
  const run = async (fns: AbiFunction[], args: string[][]): Promise<boolean> => {
    const when = at();
    if (when === "invalid") {
      setPastError(strings.past.errors.input);
      return false;
    }
    setPastError(null);
    const calls = fns.map((fn, i) => ({
      signature: signatureOf(fn),
      args: args[i] ?? [],
      ...(loaded.pasted ? { fn } : {}),
    }));
    try {
      const reply = await postReads(loaded.chain, loaded.address, calls, { at: when });
      if (isFailure(reply)) {
        if (reply.reason && reply.reason in strings.past.errors)
          setPastError(strings.past.errors[reply.reason as keyof ContractReaderStrings["past"]["errors"]]);
        else if (reply.error === "DAILY_LIMIT" || reply.error === "RATE_LIMITED") onError(reply.error);
        else
          setState((prev) => ({
            ...prev,
            answers: { ...prev.answers, ...Object.fromEntries(calls.map((c) => [c.signature, "failed" as const])) },
          }));
        return false;
      }
      apply(reply, []);
      return true;
    } catch {
      setState((prev) => ({
        ...prev,
        answers: { ...prev.answers, ...Object.fromEntries(calls.map((c) => [c.signature, "failed" as const])) },
      }));
      return false;
    }
  };

  const readAll = async () => {
    setBusyAll(true);
    await run(reads.filter((fn) => fn.inputs.length === 0).slice(0, MAX_ALL), []);
    setBusyAll(false);
  };

  const share = async () => {
    const url = shareUrl(
      `${window.location.origin}${window.location.pathname}`,
      loaded.chain,
      loaded.address,
      lastCall,
    );
    try {
      await navigator.clipboard.writeText(url);
      window.history.replaceState(null, "", url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.history.replaceState(null, "", url);
    }
  };

  const usage = state.usage;
  const cardProps = {
    loaded,
    state,
    token,
    strings,
    locale,
    walletAddress,
    onConnect,
    run: async (fn: AbiFunction, args: string[]) => {
      const done = await run([fn], [args]);
      if (done) setLastCall({ signature: signatureOf(fn), args });
    },
  };

  const constants = noInputs.filter(isConstant);
  const plain = noInputs.filter((fn) => !isConstant(fn));
  const rowProps = { loaded, state, token, strings, locale };

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${id}-find`}
            type="search"
            dir="ltr"
            autoComplete="off"
            aria-label={strings.toolbar.find}
            placeholder={strings.toolbar.find}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={cn(inputClass, "technical min-w-0 flex-1 text-sm")}
          />
          <div
            role="radiogroup"
            aria-label={strings.toolbar.readAt}
            className="inline-flex items-center rounded-xl border p-0.5 text-sm"
          >
            {(["latest", "past"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                onClick={() => setMode(key)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-lg px-3",
                  mode === key ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                {key === "latest" ? strings.toolbar.latest : strings.toolbar.past}
                {key === "past" && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {strings.toolbar.pro}
                  </span>
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void readAll()}
            disabled={busyAll}
            className={buttonVariants({ variant: "default", size: "md" })}
          >
            {busyAll ? strings.reading : strings.toolbar.readAll}
          </button>
          <button
            type="button"
            onClick={() => void share()}
            className={buttonVariants({ variant: "outline", size: "md" })}
            data-testid="share-result"
          >
            {copied ? strings.toolbar.linkCopied : strings.toolbar.share}
          </button>
        </div>
        {mode === "past" && (
          <div className="grid gap-3 sm:grid-cols-2" data-testid="past-block">
            <div>
              <label htmlFor={`${id}-block`} className="mb-1.5 block text-sm font-medium">
                {strings.past.block}
              </label>
              <input
                id={`${id}-block`}
                inputMode="numeric"
                dir="ltr"
                autoComplete="off"
                value={pastBlock}
                onChange={(e) => setPastBlock(e.target.value)}
                className={cn(inputClass, "technical text-sm")}
              />
            </div>
            <div>
              <label htmlFor={`${id}-date`} className="mb-1.5 block text-sm font-medium">
                {strings.past.date}
              </label>
              <input
                id={`${id}-date`}
                type="datetime-local"
                dir="ltr"
                value={pastDate}
                onChange={(e) => setPastDate(e.target.value)}
                className={cn(inputClass, "text-sm")}
              />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {strings.past.note}{" "}
              <Link href={localePath(locale as never, "/pro")} className="text-primary hover:underline">
                {strings.past.getPro}
              </Link>
            </p>
          </div>
        )}
        <p role="alert" className="text-sm text-critical empty:hidden">
          {pastError ?? ""}
        </p>
        {state.at && (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm" data-testid="read-at">
            {fill(strings.past.readAt, {
              block: new Intl.NumberFormat(locale).format(state.at.block),
              date: state.at.time
                ? new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  }).format(state.at.time * 1000) + " UTC"
                : "",
            })}
          </p>
        )}
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {reads.length === 0 && <p className="text-sm text-muted-foreground">{strings.noReads}</p>}
          {reads.length > 0 && noInputs.length + withInputs.length === 0 && (
            <p className="text-sm text-muted-foreground">{strings.cards.noMatch}</p>
          )}

          {noInputs.length > 0 && (
            <Panel>
              <h3 className="mb-1 font-heading text-base font-semibold">{strings.cards.noInputs}</h3>
              <div
                role="table"
                aria-label={strings.cards.noInputs}
                className="flex flex-col divide-y text-sm"
                data-testid="contract-reads"
              >
                {plain.map((fn) => (
                  <ResultRow key={signatureOf(fn)} fn={fn} {...rowProps} />
                ))}
              </div>
              {constants.length > 0 && (
                <details className="group mt-2 border-t pt-2" data-testid="contract-constants">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                    {fill(strings.cards.constants, { count: constants.length })}
                  </summary>
                  <div
                    role="table"
                    aria-label={fill(strings.cards.constants, { count: constants.length })}
                    className="flex flex-col divide-y text-sm"
                  >
                    {constants.map((fn) => (
                      <ResultRow key={signatureOf(fn)} fn={fn} {...rowProps} />
                    ))}
                  </div>
                </details>
              )}
            </Panel>
          )}
          {withInputs.length > 0 && (
            <Panel>
              <h3 className="font-heading text-base font-semibold">{strings.cards.withInputs}</h3>
              <p className="mt-1 mb-2 text-xs text-muted-foreground">{strings.argHint}</p>
              <ol className="flex flex-col divide-y border-t" data-testid="contract-reads-inputs">
                {withInputs.map((fn, i) => (
                  <FunctionCard
                    key={signatureOf(fn)}
                    fn={fn}
                    number={i + 1}
                    {...cardProps}
                    initialArgs={initialCall?.signature === signatureOf(fn) ? initialCall.args : null}
                  />
                ))}
              </ol>
            </Panel>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Panel data-testid="reads-today">
            <h3 className="font-heading text-base font-semibold">{strings.usage.title}</h3>
            {usage && usage.max !== null ? (
              <>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={usage.max}
                  aria-valuenow={Math.min(usage.used, usage.max)}
                  aria-label={strings.usage.title}
                >
                  <div
                    className={cn("h-full rounded-full", usage.used >= usage.max ? "bg-critical" : "bg-primary")}
                    style={{ width: `${Math.min(100, (usage.used / Math.max(1, usage.max)) * 100)}%` }}
                  />
                </div>
                <p className="mt-2 text-sm">{fill(strings.usage.used, { used: usage.used, max: usage.max })}</p>
              </>
            ) : usage ? (
              <p className="mt-2 text-sm">{strings.usage.unlimited}</p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">{strings.usage.note}</p>
          </Panel>
          <Panel data-testid="shared-link">
            <h3 className="font-heading text-base font-semibold">{strings.shared.title}</h3>
            {initialCall && (
              <p className="mt-1 text-sm">
                {strings.shared.opened}{" "}
                <span dir="ltr" className="technical break-all">
                  {initialCall.signature}
                </span>
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">{strings.shared.note}</p>
          </Panel>
          {writes.length > 0 && (
            <Panel>
              <h3 className="font-heading text-base font-semibold">{strings.writeTitle}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{strings.writeNever}</p>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}

/** bytes32 constants (EIP-712 type hashes, the domain separator, role ids): grouped and collapsed. */
function isConstant(fn: AbiFunction): boolean {
  return (
    fn.outputs.length === 1 &&
    fn.outputs[0]!.type === "bytes32" &&
    (/_TYPEHASH$|^DOMAIN_SEPARATOR$|_ROLE$/.test(fn.name) || /^[A-Z0-9_]+$/.test(fn.name))
  );
}

/** The text a copy button copies: the value as the contract returned it (full addresses, raw numbers). */
function copyText(answer: Answer | undefined): string | null {
  if (!answer || answer === "failed" || !answer.ok || answer.fields.length !== 1) return null;
  const value = answer.fields[0]!.value;
  return value.kind === "list" || value.kind === "tuple" ? null : String(value.value);
}

type RowProps = {
  fn: AbiFunction;
  loaded: Loaded;
  state: ReadState;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
};

/** One function without inputs: name and type on the start side, the value right-aligned with a copy button. */
function ResultRow({ fn, loaded, state, token, strings, locale }: RowProps) {
  const answer = state.answers[signatureOf(fn)];
  const copy = copyText(answer);
  return (
    <div
      role="row"
      className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[auto_minmax(0,1fr)]"
      data-testid={`read-${fn.name}`}
    >
      <div role="rowheader" className="min-w-0">
        <span dir="ltr" className="technical block font-semibold break-words">
          {fn.name}
        </span>
        <span dir="ltr" className="technical text-xs text-muted-foreground">
          {fn.outputs.map((o) => o.type).join(", ")}
        </span>
      </div>
      <div role="cell" className="flex items-start gap-2 sm:justify-end">
        <div className="min-w-0 sm:text-end" aria-live="polite">
          <Result
            fn={fn}
            answer={answer}
            loaded={loaded}
            state={state}
            token={token}
            strings={strings}
            locale={locale}
          />
        </div>
        {copy && (
          <CopyValue value={copy} label={`${strings.cards.copy}: ${fn.name}`} copiedLabel={strings.cards.copied} />
        )}
      </div>
    </div>
  );
}

function CopyValue({ value, label, copiedLabel }: { value: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? copiedLabel : label}
      title={copied ? copiedLabel : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked: the full value is in the tooltip and the page.
        }
      }}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
    >
      {copied ? <Check aria-hidden="true" className="size-3.5" /> : <Copy aria-hidden="true" className="size-3.5" />}
    </button>
  );
}

/**
 * A read's answer. A refusal (revert) is a neutral note, not an error: proxies keep implementation() and admin() for
 * their admin, so the implementation is shown from the proxy's storage instead (found when the contract loaded).
 */
function Result({
  fn,
  answer,
  loaded,
  state,
  token,
  strings,
  locale,
}: Omit<RowProps, "fn"> & { fn: AbiFunction; answer: Answer | undefined }) {
  if (!answer) return null;
  const refused = answer === "failed" || !answer.ok;
  if (refused && answer !== "failed" && !answer.ok && answer.error === "reverted" && loaded.proxy) {
    if (fn.name === "implementation" && loaded.proxy.kind !== "diamond")
      return (
        <>
          <ValueView
            field={{ value: { kind: "address", value: loaded.proxy.implementation } }}
            locale={locale}
            strings={valueStrings(strings)}
            kinds={state.kinds}
            compact
          />
          <span className="block text-xs text-muted-foreground">{strings.cards.fromSlot}</span>
        </>
      );
    if (fn.name === "admin") return <Note>{strings.cards.adminOnly}</Note>;
  }
  if (answer === "failed") return <Note>{strings.results.failed}</Note>;
  if (!answer.ok)
    return <Note>{answer.error === "reverted" ? strings.cards.refused : strings.results[answer.error]}</Note>;
  if (answer.fields.length === 0) return <Note>{strings.noValue}</Note>;
  return (
    <dl className="flex flex-col gap-1">
      {answer.fields.map((f, i) => (
        <div key={i}>
          {answer.fields.length > 1 && (
            <dt dir="ltr" className="technical text-xs text-muted-foreground">
              {f.name}
            </dt>
          )}
          <dd className="min-w-0">
            <ValueView
              field={f}
              locale={locale}
              strings={valueStrings(strings)}
              amount={amountFor(fn, i, token)}
              kinds={state.kinds}
              compact
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Info aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}

const valueStrings = (strings: ContractReaderStrings) => ({
  withDecimals: strings.withDecimals,
  raw: strings.cards.raw,
  contractTag: strings.cards.contractTag,
  walletTag: strings.cards.walletTag,
});

/** A function with inputs: a numbered row that opens into its inputs, the Read button and the answer inline. */
function FunctionCard({
  fn,
  number,
  loaded,
  state,
  token,
  strings,
  locale,
  walletAddress,
  onConnect,
  run,
  initialArgs,
}: {
  fn: AbiFunction;
  number: number;
  loaded: Loaded;
  state: ReadState;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
  walletAddress: string | null;
  onConnect: () => void;
  run: (fn: AbiFunction, args: string[]) => Promise<void>;
  initialArgs: string[] | null;
}) {
  const id = useId();
  const signature = signatureOf(fn);
  const [args, setArgs] = useState<string[]>(() => fn.inputs.map((_, i) => initialArgs?.[i] ?? ""));
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(Boolean(initialArgs));
  const [pendingWallet, setPendingWallet] = useState<number | null>(null);
  const started = useRef(false);
  const answer = state.answers[signature];

  const go = async (values: string[]) => {
    setBusy(true);
    await run(fn, values);
    setBusy(false);
  };

  // Opened from a shared link: the inputs are filled in and the function is read once.
  useEffect(() => {
    if (!initialArgs || started.current) return;
    started.current = true;
    void go(fn.inputs.map((_, i) => initialArgs[i] ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialArgs]);

  // "Use my wallet" while not connected: filled in once the wallet connects (connecting signs nothing).
  useEffect(() => {
    if (pendingWallet === null || !walletAddress) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setArgs((prev) => prev.map((v, j) => (j === pendingWallet ? walletAddress : v)));
    setPendingWallet(null);
  }, [pendingWallet, walletAddress]);

  return (
    <li data-testid={`read-${fn.name}`}>
      <details className="group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="w-6 shrink-0 text-xs text-muted-foreground tabular-nums">{number}</span>
          <span dir="ltr" className="technical min-w-0 flex-1 text-sm font-semibold break-all">
            {fn.name}
            <span className="font-normal text-muted-foreground">
              ({fn.inputs.map((p) => `${p.type}${p.name ? ` ${p.name}` : ""}`).join(", ")})
            </span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <form
          className="flex flex-col gap-2 pb-3 ps-9"
          onSubmit={(event) => {
            event.preventDefault();
            void go(args);
          }}
        >
          {fn.inputs.map((p, i) => (
            <div key={i}>
              <label htmlFor={`${id}-${i}`} className="mb-1 block text-xs text-muted-foreground">
                <span dir="ltr" className="technical">
                  {p.name || `${p.type}_${i}`} · {p.type}
                </span>
              </label>
              <div className="flex gap-2">
                <input
                  id={`${id}-${i}`}
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  value={args[i] ?? ""}
                  placeholder={p.type === "address" ? "0x…" : p.type}
                  onChange={(e) => setArgs((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                  className="technical h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
                />
                {p.type === "address" && (
                  <button
                    type="button"
                    onClick={() => {
                      if (walletAddress) setArgs((prev) => prev.map((v, j) => (j === i ? walletAddress : v)));
                      else {
                        setPendingWallet(i);
                        onConnect();
                      }
                    }}
                    className={cn(buttonVariants({ variant: "outline", size: "md" }), "shrink-0")}
                  >
                    {strings.cards.useWallet}
                  </button>
                )}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className={buttonVariants({ variant: "outline", size: "md" })}>
              {busy ? strings.reading : strings.read}
            </button>
            <div className="min-w-0" aria-live="polite">
              <Result
                fn={fn}
                answer={answer}
                loaded={loaded}
                state={state}
                token={token}
                strings={strings}
                locale={locale}
              />
            </div>
          </div>
        </form>
      </details>
    </li>
  );
}
