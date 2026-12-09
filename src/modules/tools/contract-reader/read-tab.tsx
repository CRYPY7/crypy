"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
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
 * Read tab (design canvas "Main"): a toolbar (find, read at the latest or a past block, Read all, Share result), the
 * no-input functions (read when the page opens) and the functions with inputs, and beside them the reads counter, the
 * shared-link note and the write-functions note. Nothing here signs or sends anything.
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

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-find`} className="mb-1.5 block text-sm font-medium">
                {strings.toolbar.find}
              </label>
              <input
                id={`${id}-find`}
                type="search"
                dir="ltr"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={cn(inputClass, "technical text-sm")}
              />
            </div>
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <legend className="mb-1.5 text-sm font-medium">{strings.toolbar.readAt}</legend>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name={`${id}-at`}
                  checked={mode === "latest"}
                  onChange={() => setMode("latest")}
                  className="size-4 accent-primary"
                />
                {strings.toolbar.latest}
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name={`${id}-at`}
                  checked={mode === "past"}
                  onChange={() => setMode("past")}
                  className="size-4 accent-primary"
                />
                {strings.toolbar.past}
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  {strings.toolbar.pro}
                </span>
              </label>
            </fieldset>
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
          <div className="flex flex-wrap gap-2">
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
        </Panel>

        {reads.length === 0 && <p className="text-sm text-muted-foreground">{strings.noReads}</p>}
        {reads.length > 0 && noInputs.length + withInputs.length === 0 && (
          <p className="text-sm text-muted-foreground">{strings.cards.noMatch}</p>
        )}

        {noInputs.length > 0 && (
          <Panel>
            <h3 className="mb-2 font-heading text-base font-semibold">{strings.cards.noInputs}</h3>
            <ul className="flex flex-col divide-y" data-testid="contract-reads">
              {noInputs.map((fn) => (
                <FunctionCard key={signatureOf(fn)} fn={fn} {...cardProps} initialArgs={null} />
              ))}
            </ul>
          </Panel>
        )}
        {withInputs.length > 0 && (
          <Panel>
            <h3 className="mb-2 font-heading text-base font-semibold">{strings.cards.withInputs}</h3>
            <ul className="flex flex-col divide-y" data-testid="contract-reads-inputs">
              {withInputs.map((fn) => (
                <FunctionCard
                  key={signatureOf(fn)}
                  fn={fn}
                  {...cardProps}
                  initialArgs={initialCall?.signature === signatureOf(fn) ? initialCall.args : null}
                />
              ))}
            </ul>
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
  );
}

function FunctionCard({
  fn,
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
  loaded?: Loaded;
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
    <li className="py-3" data-testid={`read-${fn.name}`}>
      <p dir="ltr" className="technical text-sm font-semibold break-all">
        {fn.name}
        <span className="font-normal text-muted-foreground">
          ({fn.inputs.map((p) => `${p.type}${p.name ? ` ${p.name}` : ""}`).join(", ")})
        </span>
      </p>
      {fn.inputs.length > 0 && (
        <form
          className="mt-2 flex flex-col gap-2"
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
              <div className="flex flex-wrap gap-2">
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
                    className={buttonVariants({ variant: "outline", size: "md" })}
                  >
                    {strings.cards.useWallet}
                  </button>
                )}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{strings.argHint}</p>
          <button
            type="submit"
            disabled={busy}
            className={cn(buttonVariants({ variant: "outline", size: "md" }), "w-fit")}
          >
            {busy ? strings.reading : strings.read}
          </button>
        </form>
      )}
      <div className="mt-1.5" aria-live="polite">
        {answer === "failed" && <p className="text-sm text-high">{strings.results.failed}</p>}
        {answer && answer !== "failed" && !answer.ok && (
          <p className="text-sm text-high">{strings.results[answer.error]}</p>
        )}
        {answer && answer !== "failed" && answer.ok && (
          <dl className="flex flex-col gap-1">
            {answer.fields.map((f, i) => (
              <div key={i} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                {(answer.fields.length > 1 || f.name !== fn.name) && (
                  <dt dir="ltr" className="technical text-muted-foreground">
                    {f.name}
                  </dt>
                )}
                <dd className="min-w-0">
                  <ValueView
                    field={f}
                    locale={locale}
                    strings={{
                      withDecimals: strings.withDecimals,
                      raw: strings.cards.raw,
                      contractTag: strings.cards.contractTag,
                      walletTag: strings.cards.walletTag,
                    }}
                    amount={amountFor(fn, i, token)}
                    kinds={state.kinds}
                  />
                </dd>
              </div>
            ))}
            {answer.fields.length === 0 && <p className="text-sm text-muted-foreground">{strings.noValue}</p>}
          </dl>
        )}
      </div>
    </li>
  );
}
