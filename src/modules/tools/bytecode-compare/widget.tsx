"use client";

import { useEffect, useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { type CommonStrings, FieldError, LinkButton, Notice, Panel, ValueRow, fill, inputClass } from "../shared/ui";
import { type CodeError, type CodeInfo, type Verdict, codeInfo, compareCode, readCode } from "./bytecode";

export interface BytecodeStrings {
  first: string;
  second: string;
  placeholder: string;
  hint: string;
  verdicts: Record<Verdict, { title: string; body: string }>;
  immutables: string;
  firstDifference: string;
  sideTitle: string;
  size: string;
  sizeValue: string;
  overLimit: string;
  hash: string;
  hashHelp: string;
  hashWithoutMetadata: string;
  metadataTitle: string;
  compiler: string;
  ipfs: string;
  swarm: string;
  experimental: string;
  noMetadata: string;
  kinds: {
    empty: string;
    "minimal-proxy": string;
    delegation: string;
    creation: string;
  };
  implementation: string;
  target: string;
  oneSide: string;
  note: string;
  local: string;
  errors: Record<CodeError, string>;
  fromAddress: string;
  network: string;
  address: string;
  load: string;
  loading: string;
  loadErrors: { invalid: string; noCode: string; failed: string };
  loadedFrom: string;
  settingsTitle: string;
  settings: { name: string; owner: string; implementation: string; admin: string; sourcify: string };
  values: { none: string; verified: string; notVerified: string; unknown: string; same: string; different: string };
  proxyHint: string;
}

interface CodeSettings {
  owner: string | null;
  implementation: string | null;
  admin: string | null;
  sourcify: "verified" | "not-verified" | "unknown";
  name: string | null;
}

interface Loaded {
  chain: string;
  address: string;
  code: string;
  settings: CodeSettings;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Address mode (F-073): reads a deployed contract's code and settings through CRYPY's server (free nodes). */
function AddressLoader({
  side,
  chains,
  strings,
  onLoaded,
}: {
  side: "a" | "b";
  chains: { key: string; name: string }[];
  strings: BytecodeStrings;
  onLoaded: (loaded: Loaded) => void;
}) {
  const id = useId();
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(nextChain = chain, nextAddress = address.trim()) {
    if (!ADDRESS.test(nextAddress)) {
      setError(strings.loadErrors.invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/contract/code?chain=${nextChain}&address=${nextAddress}`);
      const body = (await response.json()) as {
        data?: { status: "code" | "no-code"; code?: string; settings?: CodeSettings };
      };
      const data = body.data;
      if (!response.ok || !data) setError(strings.loadErrors.failed);
      else if (data.status === "no-code" || !data.code || !data.settings)
        setError(
          fill(strings.loadErrors.noCode, { chain: chains.find((c) => c.key === nextChain)?.name ?? nextChain }),
        );
      else onLoaded({ chain: nextChain, address: nextAddress.toLowerCase(), code: data.code, settings: data.settings });
    } catch {
      setError(strings.loadErrors.failed);
    } finally {
      setBusy(false);
    }
  }

  // Opened from the Contract Reader (an unverified contract): ?chain=&a=0x… fills and loads the first code.
  useEffect(() => {
    if (side !== "a") return;
    const params = new URLSearchParams(window.location.search);
    const a = params.get("a") ?? "";
    const c = params.get("chain");
    if (!ADDRESS.test(a)) return;
    const nextChain = c && chains.some((x) => x.key === c) ? c : chain;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChain(nextChain);
    setAddress(a);
    void load(nextChain, a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <fieldset className="mt-2 rounded-xl border border-border p-3" data-testid={`bytecode-load-${side}`}>
      <legend className="px-1 text-xs text-muted-foreground">{strings.fromAddress}</legend>
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
        <select
          aria-label={strings.network}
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
        <input
          aria-label={strings.address}
          aria-describedby={`${id}-error`}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="0x…"
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
          className={`${inputClass} technical`}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className={buttonVariants({ variant: "outline" })}
        >
          {busy ? strings.loading : strings.load}
        </button>
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </fieldset>
  );
}

function SettingsTable({ a, b, strings }: { a: Loaded; b: Loaded; strings: BytecodeStrings }) {
  const v = strings.values;
  const show = (x: string | null) => x ?? v.none;
  const source = (x: CodeSettings["sourcify"]) =>
    x === "verified" ? v.verified : x === "not-verified" ? v.notVerified : v.unknown;
  const rows: [string, string, string, boolean][] = [
    [strings.settings.name, show(a.settings.name), show(b.settings.name), false],
    [strings.settings.owner, show(a.settings.owner), show(b.settings.owner), true],
    [strings.settings.implementation, show(a.settings.implementation), show(b.settings.implementation), true],
    [strings.settings.admin, show(a.settings.admin), show(b.settings.admin), true],
    [strings.settings.sourcify, source(a.settings.sourcify), source(b.settings.sourcify), false],
  ];
  return (
    <section data-testid="bytecode-settings" className="min-w-0 rounded-xl border border-border p-4">
      <h3 className="mb-2 font-heading text-base font-semibold">{strings.settingsTitle}</h3>
      <dl>
        {rows.map(([label, x, y, technical]) => (
          <div key={label} className="grid gap-1 border-t border-border py-2 text-sm first:border-t-0 sm:grid-cols-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={technical ? "technical break-all" : undefined} dir={technical ? "ltr" : undefined}>
              {x}
            </dd>
            <dd className={technical ? "technical break-all" : undefined} dir={technical ? "ltr" : undefined}>
              {y}
            </dd>
            <dd className={x === y ? "text-muted-foreground" : "font-semibold text-medium"}>
              {x === y ? v.same : v.different}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Example: the same small contract built twice; only the metadata (source hash) differs.
const PROGRAM = "6080604052348015600e575f80fd5b5060043610601f575f80fd5b5f80fd";
const meta = (fill: string) => `a264697066735822${`1220${fill.repeat(32)}`}64736f6c634300081a0033`;
const EXAMPLE_A = `0x${PROGRAM}${meta("3c")}`;
const EXAMPLE_B = `0x${PROGRAM}${meta("7d")}`;

function Side({
  title,
  info,
  strings,
  common,
  n,
}: {
  title: string;
  info: CodeInfo;
  strings: BytecodeStrings;
  common: CommonStrings;
  n: Intl.NumberFormat;
}) {
  const k = info.kind;
  return (
    <section className="min-w-0 rounded-xl border border-border p-4">
      <h3 className="mb-2 font-heading text-base font-semibold">{title}</h3>
      {k.kind !== "code" && <p className="mb-2 text-sm">{strings.kinds[k.kind]}</p>}
      <dl>
        {k.kind === "minimal-proxy" && (
          <ValueRow label={strings.implementation} value={k.implementation} common={common} />
        )}
        {k.kind === "delegation" && <ValueRow label={strings.target} value={k.target} common={common} />}
        <div className="flex flex-col gap-1 border-t border-border py-3 first:border-t-0 first:pt-0">
          <dt className="text-sm text-muted-foreground">{strings.size}</dt>
          <dd className="text-sm">
            {fill(strings.sizeValue, { bytes: n.format(info.bytes) })}
            {info.overLimit && <span className="block text-medium">{strings.overLimit}</span>}
          </dd>
        </div>
        <ValueRow label={strings.hash} value={info.hash} note={strings.hashHelp} common={common} />
        {info.metadata && (
          <ValueRow label={strings.hashWithoutMetadata} value={info.hashWithoutMetadata} common={common} />
        )}
      </dl>
      <h4 className="mt-3 text-sm font-semibold">{strings.metadataTitle}</h4>
      {info.metadata ? (
        <dl className="mt-1">
          {info.metadata.solc && (
            <ValueRow label={strings.compiler} value={`solc ${info.metadata.solc}`} common={common} />
          )}
          {info.metadata.ipfs && <ValueRow label={strings.ipfs} value={info.metadata.ipfs} common={common} />}
          {info.metadata.swarm && <ValueRow label={strings.swarm} value={info.metadata.swarm} common={common} />}
          {info.metadata.experimental && <p className="text-sm text-medium">{strings.experimental}</p>}
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{strings.noMetadata}</p>
      )}
    </section>
  );
}

export function BytecodeCompare({
  strings,
  common,
  locale,
  chains,
}: {
  strings: BytecodeStrings;
  common: CommonStrings;
  locale: string;
  chains: { key: string; name: string }[];
}) {
  const id = useId();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [loadedA, setLoadedA] = useState<Loaded | null>(null);
  const [loadedB, setLoadedB] = useState<Loaded | null>(null);
  // A side loaded from an address keeps its settings only while its code is unchanged.
  const la = loadedA && loadedA.code === a ? loadedA : null;
  const lb = loadedB && loadedB.code === b ? loadedB : null;
  const ra = a.trim() ? readCode(a) : null;
  const rb = b.trim() ? readCode(b) : null;
  const n = new Intl.NumberFormat(locale);
  const both = ra?.ok && rb?.ok ? compareCode(ra.bytes, rb.bytes) : null;
  const single = !both ? (ra?.ok ? codeInfo(ra.bytes) : rb?.ok ? codeInfo(rb.bytes) : null) : null;
  const tone = both?.verdict === "identical" || both?.verdict === "same-code" ? "low" : "medium";

  const box = (
    key: "a" | "b",
    label: string,
    value: string,
    set: (v: string) => void,
    r: ReturnType<typeof readCode> | null,
    loaded: Loaded | null,
    setLoaded: (l: Loaded) => void,
  ) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <textarea
        id={`${id}-${key}`}
        rows={5}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        value={value}
        placeholder={strings.placeholder}
        aria-invalid={(r && !r.ok) || undefined}
        aria-describedby={`${id}-${key}-error ${id}-hint`}
        onChange={(e) => set(e.target.value)}
        className={`${inputClass} technical resize-y text-sm`}
      />
      <FieldError id={`${id}-${key}-error`}>{r && !r.ok ? strings.errors[r.error] : ""}</FieldError>
      {loaded && (
        <p className="text-xs text-muted-foreground">
          {fill(strings.loadedFrom, { chain: chains.find((c) => c.key === loaded.chain)?.name ?? loaded.chain })}{" "}
          <span className="technical" dir="ltr">
            {loaded.address}
          </span>
        </p>
      )}
      {chains.length > 0 && (
        <AddressLoader
          side={key}
          chains={chains}
          strings={strings}
          onLoaded={(l) => {
            set(l.code);
            setLoaded(l);
          }}
        />
      )}
    </div>
  );

  return (
    <Panel>
      <div className="grid gap-4 sm:grid-cols-2">
        {box("a", strings.first, a, setA, ra, la, setLoadedA)}
        {box("b", strings.second, b, setB, rb, lb, setLoadedB)}
      </div>
      <p id={`${id}-hint`} className="mt-2 text-xs text-muted-foreground">
        {strings.hint}
      </p>

      {both && (
        <div className="mt-5 grid gap-4 border-t border-border pt-5" aria-live="polite">
          <Notice tone={tone} title={strings.verdicts[both.verdict].title} testId="bytecode-verdict">
            <p>{strings.verdicts[both.verdict].body}</p>
            {both.verdict === "same-length" && both.allWordSized && (
              <p className="mt-1">{fill(strings.immutables, { regions: n.format(both.regions) })}</p>
            )}
            {both.firstDifference !== null && (
              <p className="mt-1">{fill(strings.firstDifference, { offset: n.format(both.firstDifference) })}</p>
            )}
          </Notice>
          {la && lb && <SettingsTable a={la} b={lb} strings={strings} />}
          {la?.settings.implementation && lb?.settings.implementation && (
            <p className="text-sm text-muted-foreground" data-testid="bytecode-proxy-hint">
              {strings.proxyHint}
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Side title={strings.first} info={both.a} strings={strings} common={common} n={n} />
            <Side title={strings.second} info={both.b} strings={strings} common={common} n={n} />
          </div>
        </div>
      )}
      {single && (
        <div className="mt-5 grid gap-3 border-t border-border pt-5" aria-live="polite">
          <p className="text-sm text-muted-foreground">{strings.oneSide}</p>
          <Side title={strings.sideTitle} info={single} strings={strings} common={common} n={n} />
        </div>
      )}

      <p className="mt-4 text-sm text-muted-foreground">{strings.note}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">{strings.local}</p>
        <div className="flex gap-4">
          <LinkButton
            onClick={() => {
              setA(EXAMPLE_A);
              setB(EXAMPLE_B);
            }}
          >
            {common.example}
          </LinkButton>
          <LinkButton
            onClick={() => {
              setA("");
              setB("");
            }}
          >
            {common.clear}
          </LinkButton>
        </div>
      </div>
    </Panel>
  );
}
