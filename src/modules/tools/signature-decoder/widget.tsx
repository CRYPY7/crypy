"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { Locale } from "@/i18n/locales";
import { toolPath } from "@/lib/routes";
import { PREVIEW_HANDOFF_KEY } from "@/lib/tx-preview/request";
import { cn } from "@/lib/utils";
import { type CommonStrings, LinkButton, Panel, ValueRow, fill, inputClass } from "../shared/ui";
import {
  type DecodeError,
  type Decoded,
  type Party,
  type Severity,
  type Verdict,
  addressesIn,
  decodeSignatureRequest,
  verdictOf,
} from "./decode";
import { exampleApproveAll, exampleAuthorization, exampleMessage, examplePermit, examplePermit2 } from "./examples";

export interface SignatureStrings {
  label: string;
  placeholder: string;
  examples: string;
  examplePermit: string;
  examplePermit2: string;
  exampleMessage: string;
  exampleApproveAll: string;
  exampleAuthorization: string;
  siteLabel: string;
  siteHint: string;
  verdict: Record<Verdict, { title: string; body: string }>;
  txPatterns: Record<string, string>;
  kindAuthorization: string;
  to: string;
  functionName: string;
  amount: string;
  coinValue: string;
  delegate: string;
  allChains: string;
  lists: {
    button: string;
    checking: string;
    sends: string;
    clean: string;
    flagged: string;
    failed: string;
    late: string;
  };
  never: string;
  /** Shown under a transaction request: a link to simulate it. */
  previewLink: string;
  results: string;
  findings: string;
  severity: Record<Severity, string>;
  finding: Record<string, string>;
  patterns: Record<string, string>;
  kindMessage: string;
  kindHash: string;
  type: string;
  chain: string;
  unknownChain: string;
  contract: string;
  spender: string;
  tokens: string;
  unlimited: string;
  rawAmount: string;
  until: string;
  noDeadline: string;
  gives: string;
  receives: string;
  itemTypes: Record<string, string>;
  message: string;
  allFields: string;
  hash: string;
  hashHelp: string;
  local: string;
  errors: Record<DecodeError, string>;
}

const tone: Record<Severity, string> = {
  critical: "border-critical/40 bg-critical/14 text-critical",
  high: "border-high/40 bg-high/14 text-high",
  medium: "border-medium/40 bg-medium/14 text-medium",
  info: "border-border bg-muted text-foreground",
};

export function SignatureDecoder({
  strings,
  common,
  locale,
}: {
  strings: SignatureStrings;
  common: CommonStrings;
  locale: string;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [site, setSite] = useState("");
  const [lists, setLists] = useState<ListState>({ kind: "idle" });
  const result = text.trim() ? decodeSignatureRequest(text, undefined, siteHost(site)) : null;
  const addresses = result?.ok ? addressesIn(result.value) : [];
  const key = addresses.join(",");
  const listResult = lists.kind !== "idle" && lists.key === key ? lists : ({ kind: "idle" } as const);

  async function checkLists() {
    setLists({ kind: "loading", key });
    try {
      const response = await fetch(`/api/v1/address-flags?addresses=${addresses.join(",")}`);
      const body = (await response.json()) as
        { ok: true; data: { flagged: Record<string, string[]>; listAt: string | null } } | { ok: false };
      setLists(body.ok ? { kind: "done", key, ...body.data } : { kind: "failed", key });
    } catch {
      setLists({ kind: "failed", key });
    }
  }
  const name = (p: Party | null) => (p ? (p.name ? `${p.name} (${p.address})` : p.address) : "—");
  const date = (seconds: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
      new Date(Math.min(seconds, 8.64e12 / 1000) * 1000),
    ) + " UTC";

  return (
    <Panel>
      <p className="mb-4 rounded-xl bg-critical/14 px-3 py-2 text-sm text-critical">{strings.never}</p>
      <label htmlFor={`${id}-input`} className="mb-1.5 block text-sm font-medium">
        {strings.label}
      </label>
      <textarea
        id={`${id}-input`}
        rows={8}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        value={text}
        placeholder={strings.placeholder}
        aria-invalid={(result && !result.ok) || undefined}
        aria-describedby={`${id}-error`}
        onChange={(e) => setText(e.target.value)}
        className={`${inputClass} technical resize-y text-sm`}
      />
      <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-critical empty:hidden">
        {result && !result.ok ? strings.errors[result.error] : ""}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{strings.examples}</span>
        {(
          [
            [strings.examplePermit, examplePermit],
            [strings.examplePermit2, examplePermit2],
            [strings.exampleMessage, exampleMessage],
            [strings.exampleApproveAll, exampleApproveAll],
            [strings.exampleAuthorization, exampleAuthorization],
          ] as const
        ).map(([label, value]) => (
          <button
            key={label}
            type="button"
            onClick={() => setText(value)}
            className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
          >
            {label}
          </button>
        ))}
        <span className="flex-1" />
        <LinkButton onClick={() => setText("")}>{common.clear}</LinkButton>
      </div>

      <label htmlFor={`${id}-site`} className="mt-4 mb-1.5 block text-sm font-medium">
        {strings.siteLabel}
      </label>
      <input
        id={`${id}-site`}
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        dir="ltr"
        value={site}
        placeholder="app.example.com"
        aria-describedby={`${id}-site-hint`}
        onChange={(e) => setSite(e.target.value)}
        className={`${inputClass} technical text-sm`}
      />
      <p id={`${id}-site-hint`} className="mt-1.5 text-sm text-muted-foreground">
        {strings.siteHint}
      </p>

      {result?.ok && (
        <section aria-labelledby={`${id}-results`} aria-live="polite" className="mt-6 border-t border-border pt-5">
          <VerdictBox verdict={verdictOf(result.value.findings)} strings={strings} />
          <h2 id={`${id}-results`} className="mt-4 font-heading text-lg font-semibold">
            {headline(result.value, strings)}
          </h2>
          <h3 className="mt-4 text-sm font-semibold">{strings.findings}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {result.value.findings.map((f, i) => (
              <li key={`${f.key}-${i}`} className={cn("rounded-xl border px-3 py-2 text-sm", tone[f.severity])}>
                <span className="font-semibold">{strings.severity[f.severity]}: </span>
                {fill(strings.finding[f.key] ?? f.key, f.values ?? {})}
              </li>
            ))}
          </ul>
          {result.value.kind === "transaction" && (
            <p className="mt-4 text-sm">
              <Link
                href={toolPath(locale as Locale, "tx-preview")}
                onClick={() => {
                  // Handed over in this tab's session storage: the request never goes into the link or to a server.
                  try {
                    sessionStorage.setItem(PREVIEW_HANDOFF_KEY, text);
                  } catch {
                    // Storage unavailable: the visitor pastes it again.
                  }
                }}
                className="font-medium text-primary underline underline-offset-4"
                data-testid="preview-link"
              >
                {strings.previewLink}
              </Link>
            </p>
          )}
          {addresses.length > 0 && (
            <div className="mt-4 rounded-xl border border-border p-3 text-sm">
              {listResult.kind === "done" ? (
                <ListAnswer result={listResult} strings={strings} />
              ) : listResult.kind === "failed" ? (
                <p className="text-critical">{strings.lists.failed}</p>
              ) : (
                <p className="text-muted-foreground">{fill(strings.lists.sends, { count: addresses.length })}</p>
              )}
              {listResult.kind !== "done" && (
                <button
                  type="button"
                  onClick={() => void checkLists()}
                  disabled={listResult.kind === "loading"}
                  className="mt-2 rounded-full border border-border px-3 py-1 text-sm font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none disabled:opacity-60"
                >
                  {listResult.kind === "loading" ? strings.lists.checking : strings.lists.button}
                </button>
              )}
            </div>
          )}
          <Details value={result.value} strings={strings} common={common} name={name} date={date} />
        </section>
      )}
      <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">{strings.local}</p>
    </Panel>
  );
}

type ListState =
  | { kind: "idle" }
  | { kind: "loading"; key: string }
  | { kind: "failed"; key: string }
  | { kind: "done"; key: string; flagged: Record<string, string[]>; listAt: string | null };

/** The host name of what the visitor typed in "Website you're on" (path and protocol dropped). */
function siteHost(value: string): string | undefined {
  const text = value.trim();
  if (!text) return undefined;
  try {
    return new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`).host.toLowerCase();
  } catch {
    return undefined;
  }
}

const verdictTone: Record<Verdict, string> = {
  danger: "border-critical/50 bg-critical/14 text-critical",
  warning: "border-high/50 bg-high/14 text-high",
  check: "border-medium/50 bg-medium/14 text-medium",
  noSigns: "border-border bg-muted text-foreground",
};

function VerdictBox({ verdict, strings }: { verdict: Verdict; strings: SignatureStrings }) {
  return (
    <div
      role="status"
      data-testid="signature-verdict"
      className={cn("rounded-xl border px-4 py-3", verdictTone[verdict])}
    >
      <p className="font-semibold">{strings.verdict[verdict].title}</p>
      <p className="mt-1 text-sm text-foreground">{strings.verdict[verdict].body}</p>
    </div>
  );
}

function ListAnswer({ result, strings }: { result: Extract<ListState, { kind: "done" }>; strings: SignatureStrings }) {
  const flagged = Object.entries(result.flagged);
  return (
    <div data-testid="signature-lists">
      {flagged.length === 0 ? (
        <p>{strings.lists.clean}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-critical">
          {flagged.map(([address, sources]) => (
            <li key={address}>
              {fill(strings.lists.flagged, {
                address,
                lists: sources.map((s) => (s === "scamsniffer" ? "ScamSniffer" : "CRYPY")).join(", "),
              })}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-muted-foreground">{strings.lists.late}</p>
    </div>
  );
}

function headline(value: Decoded, strings: SignatureStrings): string {
  if (value.kind === "message") return strings.kindMessage;
  if (value.kind === "hash") return strings.kindHash;
  if (value.kind === "authorization") return strings.kindAuthorization;
  if (value.kind === "transaction") return strings.txPatterns[value.pattern] ?? value.pattern;
  return strings.patterns[value.pattern] ?? value.primaryType;
}

function Details({
  value,
  strings,
  common,
  name,
  date,
}: {
  value: Decoded;
  strings: SignatureStrings;
  common: CommonStrings;
  name: (p: Party | null) => string;
  date: (s: number) => string;
}) {
  if (value.kind === "message")
    return (
      <div className="mt-4">
        <h3 className="text-sm font-semibold">{strings.message}</h3>
        <pre className="mt-2 rounded-xl bg-muted p-3 text-sm break-words whitespace-pre-wrap">{value.text}</pre>
      </div>
    );
  if (value.kind === "hash")
    return (
      <dl className="mt-4">
        <ValueRow label={strings.hash} value={value.hash} common={common} />
      </dl>
    );
  const chainName = (c: { id: number | null; name: string | null }) =>
    c.name ?? (c.id !== null ? fill(strings.unknownChain, { id: c.id }) : "—");
  if (value.kind === "authorization")
    return (
      <dl className="mt-4">
        <ValueRow label={strings.delegate} value={name(value.delegate)} common={common} />
        <ValueRow
          label={strings.chain}
          value={value.allChains ? strings.allChains : chainName(value.chain)}
          technical={false}
          common={common}
        />
      </dl>
    );
  if (value.kind === "transaction")
    return (
      <dl className="mt-4">
        <ValueRow label={strings.to} value={name(value.to)} common={common} />
        <ValueRow label={strings.chain} value={chainName(value.chain)} technical={false} common={common} />
        {value.functionName && <ValueRow label={strings.functionName} value={value.functionName} common={common} />}
        {value.spender && <ValueRow label={strings.spender} value={name(value.spender)} common={common} />}
        {value.amount !== null && (
          <ValueRow
            label={strings.amount}
            value={value.unlimited ? strings.unlimited : `${value.amount} ${strings.rawAmount}`}
            common={common}
          />
        )}
        {value.value !== "0" && <ValueRow label={strings.coinValue} value={`${value.value} wei`} common={common} />}
        {value.delegates.map((d) => (
          <ValueRow key={d.address} label={strings.delegate} value={name(d)} common={common} />
        ))}
      </dl>
    );
  return (
    <>
      <dl className="mt-4">
        <ValueRow label={strings.type} value={value.primaryType} common={common} />
        <ValueRow
          label={strings.chain}
          value={
            value.chain.name ?? (value.chain.id !== null ? fill(strings.unknownChain, { id: value.chain.id }) : "—")
          }
          technical={false}
          common={common}
        />
        <ValueRow label={strings.contract} value={name(value.verifyingContract)} common={common} />
        {value.spender && <ValueRow label={strings.spender} value={name(value.spender)} common={common} />}
        {value.allowances.map((a, i) => (
          <ValueRow
            key={`${a.token.address}-${i}`}
            label={strings.tokens}
            value={`${name(a.token)} · ${a.unlimited ? strings.unlimited : `${a.amount} ${strings.rawAmount}`}`}
            common={common}
          />
        ))}
        {(value.allowances.length > 0 || value.pattern === "seaport") && (
          <ValueRow
            label={strings.until}
            value={value.deadline !== null && value.deadline > 0 ? date(value.deadline) : strings.noDeadline}
            technical={false}
            common={common}
          />
        )}
        {value.offer.map((o, i) => (
          <ValueRow
            key={`o-${i}`}
            label={strings.gives}
            value={`${strings.itemTypes[o.itemType] ?? o.itemType} · ${name(o.token)} · ${o.amount}`}
            common={common}
          />
        ))}
        {value.consideration.map((c, i) => (
          <ValueRow
            key={`c-${i}`}
            label={fill(strings.receives, { recipient: name(c.recipient) })}
            value={`${strings.itemTypes[c.itemType] ?? c.itemType} · ${c.token.address === "0x0000000000000000000000000000000000000000" ? "ETH / native coin" : name(c.token)} · ${c.amount}`}
            common={common}
          />
        ))}
        {value.hash && <ValueRow label={strings.hash} value={value.hash} note={strings.hashHelp} common={common} />}
      </dl>
      <details className="mt-4 rounded-xl border border-border">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{strings.allFields}</summary>
        <dl className="px-4 pb-4">
          {value.fields.map((f) => (
            <div key={f.path} className="flex flex-wrap gap-x-3 border-t border-border py-1.5 text-sm first:border-t-0">
              <dt className="technical text-muted-foreground">{f.path}</dt>
              <dd className="technical min-w-0 break-all">{f.value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}
