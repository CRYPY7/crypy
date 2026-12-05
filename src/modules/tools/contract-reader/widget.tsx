"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { AbiFunction } from "viem";
import { SavedLabel } from "@/components/entity/own-label";
import { type AbiField, type AbiValue, type ReadAnswer, isRead, signatureOf } from "@/lib/contracts/abi";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { FieldError, Notice, Panel, fill, inputClass } from "../shared/ui";

export interface ContractReaderStrings {
  network: string;
  address: string;
  addressPlaceholder: string;
  load: string;
  loading: string;
  example: string;
  verified: string;
  verifiedExact: string;
  verifiedPartial: string;
  /** {name} */
  proxy: string;
  proxyUnverified: string;
  proxyImplementationOnly: string;
  /** {read}, {write} */
  counts: string;
  readTitle: string;
  noReads: string;
  inputsTitle: string;
  read: string;
  reading: string;
  writeTitle: string;
  writeNote: string;
  decodeLink: string;
  sourcify: string;
  noValue: string;
  /** {decimals} */
  withDecimals: string;
  argHint: string;
  results: Record<"reverted" | "bad-args" | "unknown-function" | "not-read" | "failed", string>;
  errors: Record<"address" | "no-code" | "not-verified" | "unavailable" | "rate-limited" | "daily", string>;
}

interface Loaded {
  chain: string;
  address: string;
  name: string;
  exact: boolean;
  proxy: { implementation: string; name: string; verified: boolean; selfVerified: boolean } | null;
  functions: AbiFunction[];
}

type ApiError = { code?: string };

const MAX_AUTO = 40;
const AMOUNT_NAME = /supply|balance|allowance|amount|cap|reserve/i;

function errorKey(code: string | undefined): keyof ContractReaderStrings["errors"] {
  return code === "DAILY_LIMIT" ? "daily" : code === "RATE_LIMITED" ? "rate-limited" : "unavailable";
}

async function postReads(
  chain: string,
  address: string,
  calls: { signature: string; args: string[] }[],
): Promise<ReadAnswer[] | { error: string | undefined }> {
  const response = await fetch("/api/v1/contract/read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chain, address, calls }),
  });
  const body = (await response.json()) as { ok: boolean; data?: { results: ReadAnswer[] }; error?: ApiError };
  return body.ok && body.data ? body.data.results : { error: body.error?.code };
}

/**
 * Contract Reader (F-186): loads a contract's verified functions from Sourcify (through CRYPY's server) and reads
 * its view functions with eth_call. No wallet, nothing signed. Write functions are listed but never called.
 */
export function ContractReader({
  strings,
  chains,
  locale,
  example,
}: {
  strings: ContractReaderStrings;
  chains: { key: string; name: string; id: number }[];
  locale: string;
  example: { chain: string; address: string };
}) {
  const id = useId();
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<keyof ContractReaderStrings["errors"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [answers, setAnswers] = useState<Record<string, ReadAnswer | "failed">>({});

  const load = useCallback(async (nextChain: string, nextAddress: string) => {
    const value = nextAddress.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) return setError("address");
    setError(null);
    setBusy(true);
    setLoaded(null);
    setAnswers({});
    try {
      const response = await fetch(`/api/v1/contract/abi?chain=${nextChain}&address=${value}`);
      const body = (await response.json()) as {
        ok: boolean;
        data?: { status: string } & Partial<Loaded> & { abi?: { name: string; functions: AbiFunction[] } };
        error?: ApiError;
      };
      if (!body.ok || !body.data) return setError(errorKey(body.error?.code));
      if (body.data.status === "no-code") return setError("no-code");
      if (body.data.status !== "verified" || !body.data.abi) return setError("not-verified");
      const contract: Loaded = {
        chain: nextChain,
        address: value,
        name: body.data.abi.name,
        exact: Boolean(body.data.exact),
        proxy: body.data.proxy ?? null,
        functions: body.data.abi.functions,
      };
      setLoaded(contract);
      // Functions without inputs are read at once (one request).
      const auto = contract.functions.filter((fn) => isRead(fn) && fn.inputs.length === 0).slice(0, MAX_AUTO);
      if (auto.length > 0) {
        const results = await postReads(
          nextChain,
          value,
          auto.map((fn) => ({ signature: signatureOf(fn), args: [] })),
        ).catch(() => ({ error: undefined }));
        if (Array.isArray(results)) setAnswers(Object.fromEntries(results.map((r) => [r.signature, r])));
        else setAnswers(Object.fromEntries(auto.map((fn) => [signatureOf(fn), "failed" as const])));
      }
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  }, []);

  // Opened from another page: /tools/contract-reader?chain=bsc&address=0x…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const c = params.get("chain");
    const a = params.get("address");
    if (!a || !/^0x[0-9a-fA-F]{40}$/.test(a)) return;
    const nextChain = c && chains.some((x) => x.key === c) ? c : chain;
    // Reading the URL once on arrival; the form then shows what was opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChain(nextChain);
    setAddress(a);
    void load(nextChain, a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reads = useMemo(() => loaded?.functions.filter(isRead) ?? [], [loaded]);
  const writes = useMemo(() => loaded?.functions.filter((fn) => !isRead(fn)) ?? [], [loaded]);
  const decimals = useMemo(() => {
    const answer = answers["decimals()"];
    if (!answer || answer === "failed" || !answer.ok) return null;
    const v = answer.fields[0]?.value;
    const n = v?.kind === "number" ? Number(v.value) : NaN;
    return Number.isInteger(n) && n >= 0 && n <= 36 ? n : null;
  }, [answers]);

  return (
    <div className="flex flex-col gap-6">
      <Panel>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void load(chain, address);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <div>
              <label htmlFor={`${id}-chain`} className="mb-1.5 block text-sm font-medium">
                {strings.network}
              </label>
              <select
                id={`${id}-chain`}
                value={chain}
                onChange={(e) => setChain(e.target.value)}
                className={inputClass}
              >
                {chains.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-address`} className="mb-1.5 block text-sm font-medium">
                {strings.address}
              </label>
              <input
                id={`${id}-address`}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={address}
                placeholder={strings.addressPlaceholder}
                aria-invalid={error === "address" || undefined}
                aria-describedby={`${id}-error`}
                onChange={(e) => setAddress(e.target.value)}
                className={cn(inputClass, "technical text-sm")}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? strings.loading : strings.load}
            </button>
            <button
              type="button"
              onClick={() => {
                setChain(example.chain);
                setAddress(example.address);
                void load(example.chain, example.address);
              }}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {strings.example}
            </button>
          </div>
          <FieldError id={`${id}-error`}>{error ? strings.errors[error] : ""}</FieldError>
        </form>
      </Panel>

      {loaded && (
        <>
          <Panel data-testid="contract-summary">
            <h2 className="font-heading text-lg font-semibold">{loaded.name || loaded.address}</h2>
            <p dir="ltr" className="technical text-sm break-all text-muted-foreground">
              {loaded.address}
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <Notice tone="low" title={loaded.exact ? strings.verifiedExact : strings.verifiedPartial}>
                {strings.verified}{" "}
                <a
                  href={`https://repo.sourcify.dev/${chains.find((c) => c.key === loaded.chain)?.id ?? ""}/${loaded.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  {strings.sourcify}
                </a>
              </Notice>
              {loaded.proxy && (
                <Notice
                  tone="medium"
                  title={fill(strings.proxy, { name: loaded.proxy.name || loaded.proxy.implementation })}
                >
                  <span dir="ltr" className="technical break-all">
                    {loaded.proxy.implementation}
                  </span>
                  <span className="block">
                    {!loaded.proxy.verified
                      ? strings.proxyUnverified
                      : !loaded.proxy.selfVerified
                        ? strings.proxyImplementationOnly
                        : ""}
                  </span>
                </Notice>
              )}
              <p className="text-sm text-muted-foreground">
                {fill(strings.counts, { read: reads.length, write: writes.length })}{" "}
                <Link
                  href={`${localePath(locale as never, "/tools/tx-decoder")}#contract=${loaded.chain}:${loaded.address}`}
                  className="text-primary underline underline-offset-2"
                >
                  {strings.decodeLink}
                </Link>
              </p>
            </div>
          </Panel>

          <Panel>
            <h2 className="mb-3 font-heading text-lg font-semibold">{strings.readTitle}</h2>
            {reads.length === 0 && <p className="text-sm text-muted-foreground">{strings.noReads}</p>}
            <ul className="flex flex-col divide-y" data-testid="contract-reads">
              {reads.map((fn) => (
                <ReadRow
                  key={signatureOf(fn)}
                  fn={fn}
                  loaded={loaded}
                  answer={answers[signatureOf(fn)]}
                  onAnswer={(a) => setAnswers((prev) => ({ ...prev, [signatureOf(fn)]: a }))}
                  strings={strings}
                  locale={locale}
                  decimals={decimals}
                />
              ))}
            </ul>
          </Panel>

          {writes.length > 0 && (
            <Panel>
              <details>
                <summary className="cursor-pointer font-heading text-lg font-semibold">
                  {strings.writeTitle} ({writes.length})
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{strings.writeNote}</p>
                <ul dir="ltr" className="technical mt-3 flex flex-col gap-1 text-sm">
                  {writes.map((fn) => (
                    <li key={signatureOf(fn)} className="break-all">
                      {signatureOf(fn)}
                      {fn.stateMutability === "payable" && <span className="ms-2 text-xs text-high">payable</span>}
                    </li>
                  ))}
                </ul>
              </details>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function ReadRow({
  fn,
  loaded,
  answer,
  onAnswer,
  strings,
  locale,
  decimals,
}: {
  fn: AbiFunction;
  loaded: Loaded;
  answer: ReadAnswer | "failed" | undefined;
  onAnswer: (answer: ReadAnswer | "failed") => void;
  strings: ContractReaderStrings;
  locale: string;
  decimals: number | null;
}) {
  const id = useId();
  const [args, setArgs] = useState<string[]>(() => fn.inputs.map(() => ""));
  const [busy, setBusy] = useState(false);
  const signature = signatureOf(fn);

  const run = async () => {
    setBusy(true);
    try {
      const results = await postReads(loaded.chain, loaded.address, [{ signature, args }]);
      onAnswer(Array.isArray(results) && results[0] ? results[0] : "failed");
    } catch {
      onAnswer("failed");
    } finally {
      setBusy(false);
    }
  };

  const showDecimals = decimals !== null && AMOUNT_NAME.test(fn.name) ? decimals : null;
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
            void run();
          }}
        >
          {fn.inputs.map((p, i) => (
            <div key={i}>
              <label htmlFor={`${id}-${i}`} className="sr-only">
                {p.name || `arg${i}`}
              </label>
              <input
                id={`${id}-${i}`}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={args[i] ?? ""}
                placeholder={`${p.name || `arg${i}`} (${p.type})`}
                onChange={(e) => setArgs((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                className="technical h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
              />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{strings.argHint}</p>
          <button
            type="submit"
            disabled={busy}
            className="h-9 w-fit rounded-lg border border-border-strong px-3 text-sm font-medium hover:bg-muted disabled:opacity-50"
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
          <ul className="flex flex-col gap-1">
            {answer.fields.map((f, i) => (
              <li key={i} className="text-sm">
                {answer.fields.length > 1 && (
                  <span dir="ltr" className="technical me-2 text-muted-foreground">
                    {f.name}:
                  </span>
                )}
                <ValueView field={f} locale={locale} strings={strings} decimals={showDecimals} />
              </li>
            ))}
            {answer.fields.length === 0 && <li className="text-sm text-muted-foreground">{strings.noValue}</li>}
          </ul>
        )}
      </div>
    </li>
  );
}

function formatUnits(raw: string, decimals: number, locale: string): string {
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals
    ? digits
        .slice(digits.length - decimals)
        .replace(/0+$/, "")
        .slice(0, 8)
    : "";
  const grouped = new Intl.NumberFormat(locale).format(BigInt(whole));
  const sep = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
  return `${negative ? "-" : ""}${grouped}${fraction ? `${sep}${fraction}` : ""}`;
}

export function ValueView({
  field,
  locale,
  strings,
  decimals,
}: {
  field: AbiField | { value: AbiValue };
  locale: string;
  strings: Pick<ContractReaderStrings, "withDecimals">;
  decimals?: number | null;
}) {
  const value = field.value;
  switch (value.kind) {
    case "address":
      return (
        <>
          <Link
            href={localePath(locale as never, `/address/${value.value}`)}
            prefetch={false}
            dir="ltr"
            className="technical break-all text-primary hover:underline"
          >
            {value.value}
          </Link>
          <SavedLabel address={value.value} />
        </>
      );
    case "number":
      return (
        <span dir="ltr" className="technical break-all">
          {value.value}
          {decimals != null && decimals > 0 && (
            <span className="ms-2 text-muted-foreground">
              ≈ {formatUnits(value.value, decimals, locale)} ({fill(strings.withDecimals, { decimals })})
            </span>
          )}
        </span>
      );
    case "bool":
      return <span className="technical">{String(value.value)}</span>;
    case "string":
      return <bdi className="break-all whitespace-pre-wrap">{value.value}</bdi>;
    case "bytes":
      return (
        <span dir="ltr" className="technical break-all">
          {value.value}
        </span>
      );
    case "list":
      return (
        <ol className="ms-4 list-decimal">
          {value.items.map((item, i) => (
            <li key={i}>
              <ValueView field={{ value: item }} locale={locale} strings={strings} />
            </li>
          ))}
        </ol>
      );
    case "tuple":
      return (
        <ul className="ms-4 border-s ps-3">
          {value.fields.map((f, i) => (
            <li key={i}>
              <span dir="ltr" className="technical me-2 text-muted-foreground">
                {f.name}:
              </span>
              <ValueView field={f} locale={locale} strings={strings} />
            </li>
          ))}
        </ul>
      );
  }
}
