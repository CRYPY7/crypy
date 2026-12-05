"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { formatUsd } from "@/lib/format/money";
import { localePath } from "@/lib/routes";
import type { FindingKey, Severity, TxPreview, Verdict } from "@/lib/tx-preview/interpret";
import { PREVIEW_HANDOFF_KEY, type RequestError, parsePreviewInput, senderOfRaw } from "@/lib/tx-preview/request";
import { cn } from "@/lib/utils";
import { type CommonStrings, FieldError, LinkButton, Notice, Panel, fill, inputClass } from "../shared/ui";

export interface TxPreviewStrings {
  network: string;
  request: string;
  requestPlaceholder: string;
  requestHint: string;
  from: string;
  fromHint: string;
  fromRaw: string;
  preview: string;
  previewing: string;
  willSend: string;
  /** {chain} */
  chainFromRequest: string;
  verdict: Record<Verdict, { title: string; body: string }>;
  status: string;
  succeeds: string;
  fails: string;
  /** {reason} */
  failsWith: string;
  to: string;
  toKind: { contract: string; wallet: string; delegated: string };
  verified: string;
  notVerified: string;
  function: string;
  block: string;
  gasUsed: string;
  sendTitle: string;
  receiveTitle: string;
  nothing: string;
  /** {id} */
  nftId: string;
  /** {usd} */
  approxUsd: string;
  /** {address} */
  toward: string;
  /** {address} */
  fromAddress: string;
  permissionsTitle: string;
  permission: {
    unlimited: string;
    amount: string;
    all: string;
    nft: string;
    revoke: string;
  };
  findingsTitle: string;
  findings: Record<FindingKey, string>;
  listsMissing: string;
  truncated: string;
  caveats: string[];
  always: string;
  errors: Record<RequestError | "from" | "chain" | "rateLimited" | "unavailable" | "daily", string>;
}

type State =
  { kind: "idle" } | { kind: "loading" } | { kind: "done"; result: TxPreview } | { kind: "error"; message: string };

const VERDICT_TONE: Record<Verdict, "critical" | "medium" | "low" | "info"> = {
  danger: "critical",
  warning: "medium",
  check: "medium",
  noSigns: "info",
};

const SEVERITY_TONE: Record<Severity, string> = {
  critical: "border-critical/40 bg-critical/10",
  high: "border-medium/40 bg-medium/10",
  medium: "border-medium/30 bg-medium/5",
  info: "border-border bg-muted/50",
};

/** A real request to try: an unlimited USDT approval to Uniswap's Permit2 contract, from a well-known public wallet. */
const EXAMPLE = JSON.stringify(
  {
    from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    to: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    value: "0x0",
    data: "0x095ea7b3000000000000000000000000000000000022d473030f116ddee9f6b43ac78ba3ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
    chainId: "0x1",
  },
  null,
  2,
);

/**
 * Transaction Preview: paste a transaction request (or a signed raw transaction) and see what it would do
 * before you sign: assets out and in, permissions granted, contracts involved. CRYPY's server simulates it on public
 * nodes; nothing is signed or sent, and no wallet is involved.
 */
export function TxPreviewWidget({
  strings,
  common,
  chains,
  locale,
}: {
  strings: TxPreviewStrings;
  common: CommonStrings;
  chains: { key: string; name: string; id: number }[];
  locale: Locale;
}) {
  const id = useId();
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [fromNote, setFromNote] = useState<"request" | "raw" | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  const parsed = text.trim() ? parsePreviewInput(text) : null;
  const namedChain = parsed?.ok && parsed.request.chainId !== null ? parsed.request.chainId : null;
  const chainKnown = namedChain === null || chains.some((c) => c.id === namedChain);
  const fromOk = /^0x[0-9a-fA-F]{40}$/.test(from.trim());
  const chainName = (key: string) => chains.find((c) => c.key === key)?.name ?? key;

  async function read(value: string) {
    setText(value);
    if (state.kind !== "loading") setState({ kind: "idle" });
    const next = value.trim() ? parsePreviewInput(value) : null;
    if (!next?.ok) return;
    if (next.request.chainId !== null) {
      const match = chains.find((c) => c.id === next.request.chainId);
      if (match) setChain(match.key);
    }
    if (next.request.from) {
      setFrom(next.request.from);
      setFromNote("request");
    } else if (next.request.raw) {
      const sender = await senderOfRaw(value);
      if (sender) {
        setFrom(sender);
        setFromNote("raw");
      }
    }
  }

  // A request handed over by the Signature Safety Checker (same tab, session storage only).
  useEffect(() => {
    let handed: string | null = null;
    try {
      handed = sessionStorage.getItem(PREVIEW_HANDOFF_KEY);
      sessionStorage.removeItem(PREVIEW_HANDOFF_KEY);
    } catch {
      return;
    }
    // Applied after the first render, so the server's HTML and the browser's first render match.
    const value = handed;
    if (value) void Promise.resolve().then(() => read(value));
    // Runs once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function preview() {
    if (!parsed?.ok)
      return setState({ kind: "error", message: strings.errors[parsed?.ok === false ? parsed.error : "empty"] });
    if (!chainKnown) return setState({ kind: "error", message: strings.errors.chain });
    if (!fromOk) return setState({ kind: "error", message: strings.errors.from });
    setState({ kind: "loading" });
    const r = parsed.request;
    try {
      const response = await fetch("/api/v1/tx-preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chain,
          from: from.trim(),
          to: r.to,
          value: r.value,
          data: r.data,
          gas: r.gas,
          delegation: r.delegation,
        }),
      });
      const body = (await response.json()) as { ok: true; data: TxPreview } | { ok: false; error: { code: string } };
      if (body.ok) setState({ kind: "done", result: body.data });
      else
        setState({
          kind: "error",
          message:
            body.error.code === "DAILY_LIMIT"
              ? strings.errors.daily
              : body.error.code === "RATE_LIMITED"
                ? strings.errors.rateLimited
                : strings.errors.unavailable,
        });
    } catch {
      setState({ kind: "error", message: strings.errors.unavailable });
    }
  }

  const inputError = parsed && !parsed.ok ? strings.errors[parsed.error] : !chainKnown ? strings.errors.chain : "";

  return (
    <Panel>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void preview();
        }}
        className="flex flex-col gap-4"
      >
        <div>
          <label htmlFor={`${id}-request`} className="mb-1.5 block text-sm font-medium">
            {strings.request}
          </label>
          <textarea
            id={`${id}-request`}
            rows={7}
            dir="ltr"
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            value={text}
            placeholder={strings.requestPlaceholder}
            aria-invalid={(parsed && !parsed.ok) || !chainKnown || undefined}
            aria-describedby={`${id}-request-hint ${id}-request-error`}
            onChange={(e) => void read(e.target.value)}
            className={cn(inputClass, "technical min-h-36 resize-y")}
          />
          <p id={`${id}-request-hint`} className="mt-1.5 text-sm text-muted-foreground">
            {namedChain !== null && chainKnown
              ? fill(strings.chainFromRequest, { chain: chainName(chain) })
              : strings.requestHint}
          </p>
          <FieldError id={`${id}-request-error`}>{inputError}</FieldError>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <div>
            <label htmlFor={`${id}-chain`} className="mb-1.5 block text-sm font-medium">
              {strings.network}
            </label>
            <select
              id={`${id}-chain`}
              value={chain}
              onChange={(e) => {
                setChain(e.target.value);
                setState({ kind: "idle" });
              }}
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
            <label htmlFor={`${id}-from`} className="mb-1.5 block text-sm font-medium">
              {strings.from}
            </label>
            <input
              id={`${id}-from`}
              type="text"
              dir="ltr"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              value={from}
              placeholder="0x…"
              aria-invalid={(from.trim() !== "" && !fromOk) || undefined}
              aria-describedby={`${id}-from-hint`}
              onChange={(e) => {
                setFrom(e.target.value);
                setFromNote(null);
                if (state.kind !== "loading") setState({ kind: "idle" });
              }}
              className={cn(inputClass, "technical")}
            />
            <p id={`${id}-from-hint`} className="mt-1.5 text-sm text-muted-foreground">
              {fromNote === "raw" ? strings.fromRaw : strings.fromHint}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={state.kind === "loading" || !parsed?.ok || !chainKnown || !fromOk}
            className={cn(buttonVariants({ size: "lg" }), "h-auto px-5 py-3")}
          >
            {state.kind === "loading" ? strings.previewing : strings.preview}
          </button>
          <LinkButton onClick={() => void read(EXAMPLE)}>{common.example}</LinkButton>
          <span className="flex-1" />
          <LinkButton
            onClick={() => {
              setText("");
              setFrom("");
              setFromNote(null);
              setState({ kind: "idle" });
            }}
          >
            {common.clear}
          </LinkButton>
        </div>
        <p className="text-sm text-muted-foreground">{strings.willSend}</p>
        {state.kind === "error" && <FieldError id={`${id}-error`}>{state.message}</FieldError>}
      </form>

      {state.kind === "done" && (
        <Result result={state.result} strings={strings} locale={locale} chainName={chainName} />
      )}
      <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">{strings.always}</p>
    </Panel>
  );
}

function Result({
  result,
  strings,
  locale,
  chainName,
}: {
  result: TxPreview;
  strings: TxPreviewStrings;
  locale: Locale;
  chainName: (key: string) => string;
}) {
  const addressLink = (address: string, name?: string | null) => (
    <Link
      href={localePath(locale, `/address/${address}`)}
      className="technical underline decoration-dotted underline-offset-4 hover:text-primary"
      dir="ltr"
    >
      {name ?? shortenId(address)}
    </Link>
  );
  const tokenLabel = (token: string, symbol: string | null) =>
    token === "native" ? (
      <span>{symbol}</span>
    ) : (
      <Link
        href={localePath(locale, `/token/${result.chain}/${token}`)}
        className="underline decoration-dotted underline-offset-4 hover:text-primary"
      >
        {symbol ?? <span className="technical">{shortenId(token)}</span>}
      </Link>
    );
  const amountOf = (amount: string, decimals: number | null) =>
    decimals === null ? amount : formatAmount(amount, decimals, locale, 6);
  const out = result.changes.filter((c) => c.direction === "out");
  const incoming = result.changes.filter((c) => c.direction === "in");
  const subjects = (list: string[] | undefined) =>
    (list ?? []).map((a) => (/^0x[0-9a-fA-F]{40}$/.test(a) ? shortenId(a) : a)).join(", ");

  const assetList = (list: TxPreview["changes"]) =>
    list.length === 0 ? (
      <p className="text-sm text-muted-foreground">{strings.nothing}</p>
    ) : (
      <ul className="flex flex-col gap-2">
        {list.map((c) => (
          <li
            key={`${c.token}-${c.tokenId ?? ""}-${c.direction}`}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"
          >
            <span className="font-semibold tabular-nums" dir="ltr">
              {c.direction === "out" ? "−" : "+"}
              {c.standard === "erc721" ? "1" : amountOf(c.amount, c.decimals)}
            </span>
            {tokenLabel(c.token, c.symbol)}
            {c.tokenId !== null && <span className="technical">{fill(strings.nftId, { id: c.tokenId })}</span>}
            {c.usd !== null && (
              <span className="text-muted-foreground">
                {fill(strings.approxUsd, { usd: formatUsd(c.usd, locale) })}
              </span>
            )}
            {c.counterparties[0] && (
              <span className="text-muted-foreground">
                {(c.direction === "out" ? strings.toward : strings.fromAddress).split("{address}")[0]}
                {addressLink(c.counterparties[0])}
                {(c.direction === "out" ? strings.toward : strings.fromAddress).split("{address}")[1]}
              </span>
            )}
          </li>
        ))}
      </ul>
    );

  const permissionText = (a: TxPreview["approvals"][number]) => {
    const symbol = a.symbol ?? shortenId(a.token);
    if (a.revoke) return fill(strings.permission.revoke, { token: symbol });
    if (a.kind === "all") return fill(strings.permission.all, { token: symbol });
    if (a.kind === "nft") return fill(strings.permission.nft, { token: symbol, id: a.amount });
    if (a.unlimited) return fill(strings.permission.unlimited, { token: symbol });
    return fill(strings.permission.amount, { token: symbol, amount: amountOf(a.amount, a.decimals) });
  };

  return (
    <section
      aria-live="polite"
      className="mt-6 flex flex-col gap-5 border-t border-border pt-5"
      data-testid="tx-preview"
    >
      <Notice
        tone={VERDICT_TONE[result.verdict]}
        title={strings.verdict[result.verdict].title}
        testId="preview-verdict"
      >
        <p>{strings.verdict[result.verdict].body}</p>
      </Notice>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="text-muted-foreground">{strings.status}</dt>
        <dd className={result.status === "reverted" ? "font-semibold text-critical" : "font-semibold"}>
          {result.status === "success"
            ? strings.succeeds
            : result.revertReason
              ? fill(strings.failsWith, { reason: result.revertReason })
              : strings.fails}
        </dd>
        <dt className="text-muted-foreground">{strings.to}</dt>
        <dd className="flex flex-wrap items-baseline gap-x-2">
          {addressLink(result.to, result.toName)}
          <span className="text-muted-foreground">
            {strings.toKind[result.toKind]}
            {result.toKind === "contract" && result.toVerified !== null
              ? ` · ${result.toVerified ? strings.verified : strings.notVerified}`
              : ""}
          </span>
        </dd>
        {result.functionName && (
          <>
            <dt className="text-muted-foreground">{strings.function}</dt>
            <dd className="technical">{result.functionName}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{strings.block}</dt>
        <dd className="tabular-nums">
          {chainName(result.chain)} · #{Number(result.block).toLocaleString(locale)}
        </dd>
        <dt className="text-muted-foreground">{strings.gasUsed}</dt>
        <dd className="tabular-nums">{Number(result.gasUsed).toLocaleString(locale)}</dd>
      </dl>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">{strings.sendTitle}</h3>
          {assetList(out)}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">{strings.receiveTitle}</h3>
          {assetList(incoming)}
        </div>
      </div>

      {result.approvals.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{strings.permissionsTitle}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {result.approvals.map((a) => (
              <li
                key={`${a.token}-${a.spender}-${a.kind}-${a.amount}`}
                className="flex flex-wrap items-baseline gap-x-2"
              >
                <span className={a.revoke ? "" : "font-semibold"}>{permissionText(a)}</span>
                {addressLink(a.spender, a.spenderName)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.findings.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{strings.findingsTitle}</h3>
          <ul className="flex flex-col gap-2">
            {result.findings.map((f) => (
              <li key={f.key} className={cn("rounded-lg border px-3 py-2 text-sm", SEVERITY_TONE[f.severity])}>
                {fill(strings.findings[f.key], { subjects: subjects(f.subjects) })}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(result.listsMissing || result.truncated) && (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          {result.listsMissing && <p>{strings.listsMissing}</p>}
          {result.truncated && <p>{strings.truncated}</p>}
        </div>
      )}
      <ul className="list-disc ps-5 text-sm text-muted-foreground">
        {strings.caveats.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </section>
  );
}
