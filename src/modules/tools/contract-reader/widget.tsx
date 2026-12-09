"use client";

import Link from "next/link";
import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useState } from "react";
import type { AbiEvent, AbiFunction } from "viem";
import { type ContractAbi, isRead, signatureOf } from "@/lib/contracts/abi";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { FieldError, Panel, inputClass } from "../shared/ui";
import { type Usage, isFailure, postReads, readShareParams } from "./api";
import { ContractHeader } from "./header";
import { type ReadState, ReadTab } from "./read-tab";
import type { ChainInfo, ContractReaderStrings, Loaded } from "./types";
import { PasteAbi } from "./unverified";

export type { ContractReaderStrings } from "./types";
export { ValueView } from "./values";

// Heavier parts load only when opened.
const SourceTab = lazy(() => import("./source-tab"));
const EventsTab = lazy(() => import("./events-tab"));
const Unverified = lazy(() => import("./unverified"));

type ErrorKey = keyof ContractReaderStrings["errors"];
type Tab = "read" | "events" | "source" | "write";

const MAX_AUTO = 40;
const EMPTY: ReadState = { answers: {}, kinds: {}, usage: null, at: null };

function errorKey(code: string | undefined): ErrorKey {
  return code === "DAILY_LIMIT" ? "daily" : code === "RATE_LIMITED" ? "rate-limited" : "unavailable";
}

/**
 * Contract Reader (F-186, upgraded 2026-12-08 to the approved design): loads a contract's verified ABI (Sourcify,
 * else the Etherscan explorer; proxies followed to their current code) and reads its view functions with eth_call.
 * No wallet is needed and nothing is ever signed or sent: write functions are listed for reference only, and "Use my
 * wallet" only fills an address field. Unverified contracts show the functions found in their bytecode.
 */
export function ContractReader({
  strings,
  chains,
  locale,
  example,
}: {
  strings: ContractReaderStrings;
  chains: ChainInfo[];
  locale: string;
  example: { chain: string; address: string };
}) {
  const id = useId();
  const wallet = useWallet();
  const walletAddress = wallet.state.status === "connected" ? (wallet.state.address ?? null) : null;
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [unverified, setUnverified] = useState<{ chain: string; address: string } | null>(null);
  const [pasting, setPasting] = useState(false);
  const [readState, setReadState] = useState<ReadState>(EMPTY);
  const [tab, setTab] = useState<Tab>("read");
  const [initialCall, setInitialCall] = useState<{ signature: string; args: string[] } | null>(null);

  const autoRead = useCallback(async (contract: Loaded) => {
    const auto = contract.functions.filter((fn) => isRead(fn) && fn.inputs.length === 0).slice(0, MAX_AUTO);
    if (auto.length === 0) return;
    const calls = auto.map((fn) => ({ signature: signatureOf(fn), args: [], ...(contract.pasted ? { fn } : {}) }));
    const reply = await postReads(contract.chain, contract.address, calls, { auto: true }).catch(() => null);
    setReadState((prev) =>
      reply && !isFailure(reply)
        ? {
            ...prev,
            answers: { ...prev.answers, ...Object.fromEntries(reply.results.map((r) => [r.signature, r])) },
            kinds: { ...prev.kinds, ...reply.kinds },
          }
        : { ...prev, answers: Object.fromEntries(calls.map((c) => [c.signature, "failed" as const])) },
    );
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const body = (await (await fetch("/api/v1/contract/read")).json()) as {
        ok: boolean;
        data?: { usage: Usage | null };
      };
      if (body.ok && body.data?.usage) setReadState((prev) => ({ ...prev, usage: body.data!.usage }));
    } catch {
      // The counter is a convenience; reads still work.
    }
  }, []);

  const load = useCallback(
    async (nextChain: string, nextAddress: string, keepCall = false) => {
      const value = nextAddress.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(value)) return setError("address");
      setError(null);
      setBusy(true);
      setLoaded(null);
      setUnverified(null);
      setPasting(false);
      setReadState(EMPTY);
      setTab("read");
      if (!keepCall) setInitialCall(null);
      try {
        const response = await fetch(`/api/v1/contract/abi?chain=${nextChain}&address=${value}&full=1`);
        const body = (await response.json()) as {
          ok: boolean;
          data?: { status: string; abi?: ContractAbi } & Partial<Omit<Loaded, "functions" | "events">>;
          error?: { code?: string };
        };
        if (!body.ok || !body.data) return setError(errorKey(body.error?.code));
        const data = body.data;
        if (data.status === "no-code") return setError("no-code");
        // The page's own address shows what was opened, so a reload or a shared link reopens it.
        if (!keepCall) {
          const url = new URL(window.location.href);
          url.search = new URLSearchParams({ chain: nextChain, address: value }).toString();
          window.history.replaceState(null, "", url);
        }
        if (data.status !== "verified" || !data.abi) {
          setUnverified({ chain: nextChain, address: value });
          return;
        }
        const contract: Loaded = {
          chain: nextChain,
          address: value,
          name: data.abi.name,
          exact: Boolean(data.exact),
          verification: data.verification ?? { sourcify: "unknown", etherscan: "unknown" },
          compiler: data.compiler ?? null,
          proxy: data.proxy ?? null,
          functions: data.abi.functions,
          events: (data.abi.events ?? []) as AbiEvent[],
        };
        setLoaded(contract);
        void refreshUsage();
        await autoRead(contract);
      } catch {
        setError("unavailable");
      } finally {
        setBusy(false);
      }
    },
    [autoRead, refreshUsage],
  );

  // Opened from another page or a shared link: ?chain=bsc&address=0x…[&fn=balanceOf(address)&args=["0x…"]]
  useEffect(() => {
    const shared = readShareParams(window.location.search);
    if (!shared.address) return;
    const nextChain = shared.chain && chains.some((x) => x.key === shared.chain) ? shared.chain : chain;
    // Reading the URL once on arrival; the form then shows what was opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChain(nextChain);
    setAddress(shared.address);
    setInitialCall(shared.call);
    void load(nextChain, shared.address, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usePasted = (abi: ContractAbi) => {
    const target =
      unverified ?? (/^0x[0-9a-fA-F]{40}$/.test(address.trim()) ? { chain, address: address.trim() } : null);
    if (!target) return setError("address");
    const contract: Loaded = {
      chain: target.chain,
      address: target.address,
      name: "",
      exact: false,
      verification: { sourcify: "unknown", etherscan: "unknown" },
      compiler: null,
      proxy: null,
      functions: abi.functions,
      events: abi.events ?? [],
      pasted: true,
    };
    setUnverified(null);
    setPasting(false);
    setReadState(EMPTY);
    setTab("read");
    setLoaded(contract);
    void refreshUsage();
    void autoRead(contract);
  };

  const reads = useMemo(() => loaded?.functions.filter(isRead) ?? [], [loaded]);
  const writes = useMemo(() => loaded?.functions.filter((fn) => !isRead(fn)) ?? [], [loaded]);
  /** ERC-20 details from the no-input reads: decimals() and symbol(). */
  const token = useMemo(() => {
    const value = (signature: string) => {
      const answer = readState.answers[signature];
      return answer && answer !== "failed" && answer.ok ? answer.fields[0]?.value : undefined;
    };
    const decimals = value("decimals()");
    const symbol = value("symbol()");
    const n = decimals?.kind === "number" ? Number(decimals.value) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > 36 || !loaded?.functions.some((fn) => fn.name === "balanceOf"))
      return null;
    return { decimals: n, symbol: symbol?.kind === "string" ? symbol.value.slice(0, 16) : "" };
  }, [readState.answers, loaded]);
  const chainInfo = chains.find((c) => c.key === (loaded?.chain ?? unverified?.chain ?? chain)) ?? chains[0]!;

  const tabs: { key: Tab; label: string }[] = [
    { key: "read", label: `${strings.tabs.read} (${reads.length})` },
    { key: "events", label: strings.tabs.events },
    { key: "source", label: strings.tabs.source },
    { key: "write", label: `${strings.tabs.write} (${writes.length}) · ${strings.tabs.viewOnly}` },
  ];
  const visibleTabs = loaded?.pasted ? tabs.filter((t) => t.key === "read" || t.key === "write") : tabs;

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
            <button
              type="button"
              onClick={() => setPasting(true)}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {strings.unverified.paste}
            </button>
          </div>
          <FieldError id={`${id}-error`}>{error ? strings.errors[error] : ""}</FieldError>
        </form>
      </Panel>

      {pasting && <PasteAbi strings={strings} onUse={usePasted} onCancel={() => setPasting(false)} />}

      {unverified && !pasting && (
        <Suspense fallback={<p className="text-sm text-muted-foreground">{strings.loading}</p>}>
          <Unverified
            chain={unverified.chain}
            address={unverified.address}
            strings={strings}
            locale={locale}
            onPaste={() => setPasting(true)}
            onError={(code) => setError(errorKey(code))}
          />
        </Suspense>
      )}

      {loaded && (
        <>
          <ContractHeader
            loaded={loaded}
            chain={chainInfo}
            token={token}
            strings={strings}
            locale={locale}
            walletAddress={walletAddress}
          />
          {loaded.pasted && (
            <p className="rounded-xl border border-medium/40 bg-medium/14 px-3 py-2 text-sm" role="status">
              {strings.paste.note}
            </p>
          )}

          <div role="tablist" aria-label={strings.readTitle} className="flex flex-wrap gap-1 border-b">
            {visibleTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`${id}-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`${id}-panel`}
                onClick={() => setTab(t.key)}
                className={cn(
                  "min-h-11 border-b-2 px-3 text-sm font-medium",
                  tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
            {tab === "read" && (
              <ReadTab
                loaded={loaded}
                state={readState}
                setState={setReadState}
                token={token}
                strings={strings}
                locale={locale}
                walletAddress={walletAddress}
                onConnect={wallet.openWallet}
                initialCall={initialCall}
                onError={(code) => setError(errorKey(code))}
              />
            )}
            <Suspense fallback={<p className="text-sm text-muted-foreground">{strings.loading}</p>}>
              {tab === "events" && (
                <EventsTab loaded={loaded} chain={chainInfo} token={token} strings={strings} locale={locale} />
              )}
              {tab === "source" && <SourceTab loaded={loaded} chain={chainInfo} strings={strings} />}
            </Suspense>
            {tab === "write" && <WriteList functions={writes} strings={strings} locale={locale} loaded={loaded} />}
          </div>
        </>
      )}
    </div>
  );
}

function WriteList({
  functions,
  strings,
  locale,
  loaded,
}: {
  functions: AbiFunction[];
  strings: ContractReaderStrings;
  locale: string;
  loaded: Loaded;
}) {
  return (
    <Panel data-testid="contract-writes">
      <p className="rounded-xl bg-muted px-3 py-2 text-sm font-medium">{strings.writeNever}</p>
      <p className="mt-2 text-sm text-muted-foreground">{strings.writeNote}</p>
      <ul dir="ltr" className="technical mt-3 flex flex-col gap-1 text-sm">
        {functions.map((fn) => (
          <li key={signatureOf(fn)} className="break-all">
            {signatureOf(fn)}
            {fn.stateMutability === "payable" && <span className="ms-2 text-xs text-high">payable</span>}
          </li>
        ))}
      </ul>
      <Link
        href={`${localePath(locale as never, "/tools/tx-decoder")}#contract=${loaded.chain}:${loaded.address}`}
        className="mt-3 inline-block text-sm text-primary underline underline-offset-2"
      >
        {strings.decodeLink}
      </Link>
    </Panel>
  );
}
