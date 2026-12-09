"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { type AbiFunction, decodeEventLog, maxUint256 } from "viem";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button-variants";
import { signatureOf } from "@/lib/contracts/abi";
import {
  type DecodedRevert,
  buildWrite,
  canBeUnlimited,
  isWrite,
  needsTick,
  riskOf,
  tokenAmountIndex,
} from "@/lib/contracts/write";
import type { TxPreview } from "@/lib/tx-preview/interpret";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { LIMITS } from "@/lib/plans/plans";
import { cn } from "@/lib/utils";
import type { ContractWriteOutcome, ContractWriteStep } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { Panel, fill } from "../shared/ui";
import type { ChainInfo, ContractReaderStrings, Loaded, WriteStrings } from "./types";
import { type AmountInfo, formatUnits } from "./values";

type Gate = "open" | "owner-only" | "role-missing" | "unknown";

interface WriteTest {
  from: string;
  to: string;
  data: string;
  value: string;
  status: "success" | "reverted";
  revert: DecodedRevert | null;
  revertText: string | null;
  gas: string | null;
  fee: string | null;
  preview: Pick<TxPreview, "changes" | "approvals" | "findings"> | null;
  warnings: { unverified: boolean; flagged: boolean; young: boolean };
  supply: string | null;
  /** When the answer arrived, on this browser's clock (the server's clock may differ). */
  testedAt: number;
  usage: { used: number; max: number | null } | null;
}

/** Gas assumed for "Max" before a test has measured the real call. */
const TYPICAL_GAS = 150_000n;

/** A test is used for sending only while it is this fresh; older ones are run again first. */
const FRESH_MS = 30_000;

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

async function postJson<T>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; code: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await response.json()) as { ok: boolean; data?: T; error?: { code?: string } };
    return json.ok && json.data ? { ok: true, data: json.data } : { ok: false, code: json.error?.code ?? "ERROR" };
  } catch {
    return { ok: false, code: "UPSTREAM_UNAVAILABLE" };
  }
}

function revertText(w: WriteStrings, test: Pick<WriteTest, "revert" | "revertText">): string {
  const r = test.revert;
  if (r?.kind === "reason") return r.text || w.unknownRevert;
  if (r?.kind === "panic") return fill(w.panic, { code: r.code });
  if (r?.kind === "error") return `${r.name}(${r.args.join(", ")})`;
  return test.revertText || w.unknownRevert;
}

/**
 * Contract Reader, Write tab (step 3, approved design "Write tab"): the contract's write functions with a risk chip
 * each. A person fills in the inputs, presses "Test and review": CRYPY's server builds the calldata with the ABI
 * encoder and tests it from the person's address; only a passing test opens the review, and only "Confirm in wallet"
 * there asks the wallet to send exactly that transaction. Nothing here is filled in from a link or sent by itself.
 */
export default function WriteTab({
  loaded,
  chain,
  token,
  strings,
  locale,
  onWritten,
}: {
  loaded: Loaded;
  chain: ChainInfo;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
  onWritten: () => void;
}) {
  const w = strings.write;
  const id = useId();
  const wallet = useWallet();
  const connected = wallet.state.status === "connected" ? wallet.state : null;
  const account = connected?.address ?? null;
  const wrongNetwork = connected !== null && connected.chainId !== chain.id;
  const [query, setQuery] = useState("");
  const [gates, setGates] = useState<Record<string, Gate>>({});
  const [switchFailed, setSwitchFailed] = useState(false);
  const [usage, setUsage] = useState<WriteTest["usage"]>(null);

  const writes = useMemo(() => loaded.functions.filter(isWrite), [loaded]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? writes.filter((fn) => fn.name.toLowerCase().includes(q)) : writes;
  }, [writes, query]);

  // Who may call what, for the connected wallet (reads only; not counted).
  useEffect(() => {
    if (!account) return;
    let live = true;
    void postJson<{ gates: Record<string, Gate> }>("/api/v1/contract/write/access", {
      chain: loaded.chain,
      address: loaded.address,
      wallet: account,
      ...(loaded.pasted ? { abi: [...loaded.functions, ...(loaded.errors ?? [])] } : {}),
    }).then((answer) => {
      if (live && answer.ok) setGates(answer.data.gates);
    });
    return () => {
      live = false;
    };
  }, [account, loaded]);

  const switchNetwork = async () => {
    setSwitchFailed(false);
    const done = await wallet.actions?.switchNetwork(chain.id);
    if (!done) setSwitchFailed(true);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]" data-testid="contract-writes">
      <div className="flex min-w-0 flex-col gap-3">
        <p className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm" role="note">
          {w.intro}
        </p>
        {loaded.pasted && (
          <p className="rounded-xl border border-critical/40 bg-critical/8 px-3 py-2 text-sm">{w.pastedNote}</p>
        )}
        {!account && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted px-3 py-2 text-sm">
            <span className="flex-1">{w.connect}</span>
            <button type="button" onClick={wallet.openWallet} className={buttonVariants({ size: "md" })}>
              {w.connectButton}
            </button>
          </div>
        )}
        {wrongNetwork && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-xl border border-medium/40 bg-medium/14 px-3 py-2 text-sm"
            role="status"
            data-testid="write-wrong-network"
          >
            <span className="flex-1">{fill(w.wrongNetwork, { network: chain.name })}</span>
            <button type="button" onClick={() => void switchNetwork()} className={buttonVariants({ size: "md" })}>
              {fill(w.switchButton, { network: chain.name })}
            </button>
            {switchFailed && <span className="w-full text-high">{fill(w.switchFailed, { network: chain.name })}</span>}
          </div>
        )}
        <label htmlFor={`${id}-find`} className="sr-only">
          {w.find}
        </label>
        <input
          id={`${id}-find`}
          type="search"
          value={query}
          placeholder={w.find}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
        />
        {shown.length === 0 && <p className="text-sm text-muted-foreground">{w.none}</p>}
        <ul className="flex flex-col gap-3">
          {shown.map((fn) => (
            <WriteCard
              key={signatureOf(fn)}
              fn={fn}
              loaded={loaded}
              chain={chain}
              token={token}
              strings={strings}
              locale={locale}
              account={account}
              blocked={wrongNetwork}
              gate={account ? (gates[signatureOf(fn)] ?? "unknown") : "unknown"}
              onConnect={wallet.openWallet}
              onUsage={setUsage}
              onWritten={onWritten}
            />
          ))}
        </ul>
      </div>
      <aside className="flex flex-col gap-3">
        <Panel>
          <h3 className="font-heading text-base font-semibold">{w.rulesTitle}</h3>
          <ul className="mt-2 flex list-disc flex-col gap-1 ps-5 text-sm">
            {w.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Panel>
        {usage && usage.max !== null && (
          <Panel>
            <p className="text-sm" data-testid="tests-today">
              {fill(w.testsToday, { used: usage.used, max: usage.max })}
            </p>
          </Panel>
        )}
      </aside>
    </div>
  );
}

function WriteCard({
  fn,
  loaded,
  chain,
  token,
  strings,
  locale,
  account,
  blocked,
  gate,
  onConnect,
  onUsage,
  onWritten,
}: {
  fn: AbiFunction;
  loaded: Loaded;
  chain: ChainInfo;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
  account: string | null;
  blocked: boolean;
  gate: Gate;
  onConnect: () => void;
  onUsage: (usage: WriteTest["usage"]) => void;
  onWritten: () => void;
}) {
  const w = strings.write;
  const id = useId();
  const wallet = useWallet();
  const signature = signatureOf(fn);
  const risk = riskOf(fn);
  const amountAt = token ? tokenAmountIndex(fn) : -1;
  const payable = fn.stateMutability === "payable";
  const [args, setArgs] = useState<string[]>(() => fn.inputs.map(() => ""));
  const [unlimited, setUnlimited] = useState(false);
  const [value, setValue] = useState("");
  /** "Max" kept some coin back for the network fee: say so under the field. */
  const [feeKept, setFeeKept] = useState(false);
  const [bad, setBad] = useState<number | "value" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<{ test: WriteTest; args: unknown[]; key: string } | null>(null);
  const disabled = gate === "owner-only" || gate === "role-missing";

  /** What the inputs say now; a test only counts for exactly these inputs. */
  const inputsKey = JSON.stringify([args, unlimited, value, account, token?.decimals ?? null]);

  const built = useCallback(() => {
    const texts = args.map((a, i) => (i === amountAt && unlimited ? "unlimited" : a));
    return buildWrite(
      fn,
      { args: texts, value },
      { decimals: amountAt >= 0 ? token!.decimals : null, nativeDecimals: chain.native.decimals },
    );
  }, [args, amountAt, unlimited, value, fn, token, chain.native.decimals]);

  const runTest = useCallback(async (): Promise<{ test: WriteTest; args: unknown[] } | null> => {
    if (!account) return null;
    const write = built();
    if (!write.ok) {
      setBad(write.field);
      return null;
    }
    setBad(null);
    // Arguments in the form the server parses (numbers as strings); the server builds the calldata itself.
    const serverArgs = write.args.map((a) =>
      JSON.parse(JSON.stringify(a, (_, v) => (typeof v === "bigint" ? v.toString() : v))),
    );
    const answer = await postJson<WriteTest>("/api/v1/contract/write/test", {
      chain: loaded.chain,
      address: loaded.address,
      from: account,
      signature,
      args: serverArgs,
      value: write.value.toString(),
      ...(loaded.pasted ? { fn, errors: loaded.errors ?? [] } : {}),
    });
    if (!answer.ok) {
      setError(
        answer.code === "DAILY_LIMIT"
          ? fill(w.noTests, { max: LIMITS.free.writeTestsPerDay })
          : strings.errors.unavailable,
      );
      return null;
    }
    onUsage(answer.data.usage);
    // The server's calldata must be what the inputs make here too.
    if (answer.data.data.toLowerCase() !== write.data.toLowerCase()) {
      setError(w.changedAfterTest);
      return null;
    }
    return { test: { ...answer.data, testedAt: Date.now() }, args: serverArgs };
  }, [account, built, loaded, signature, fn, onUsage, strings.errors.unavailable, w]);

  const start = async () => {
    if (!account) return onConnect();
    setBusy(true);
    setError(null);
    setTest(null);
    const result = await runTest();
    setBusy(false);
    if (!result) return;
    if (result.test.status !== "success") return setError(`${w.testFailed} ${revertText(w, result.test)}`);
    setTest({ ...result, key: inputsKey });
  };

  // Changing an input after a test makes that test useless.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (test && test.key !== inputsKey) setTest(null);
  }, [inputsKey, test]);

  const fillMax = async (target: number | "value") => {
    if (!account || !wallet.actions) return onConnect();
    const balances = await wallet.actions.writeBalances(chain.id, account, target === "value" ? null : loaded.address);
    if (target === "value") {
      if (!balances.native) return;
      // Keep back the network fee: the tested gas (or a typical call's) × the current gas price × 1.5.
      const gas = test?.test.gas ? BigInt(test.test.gas) : TYPICAL_GAS;
      const reserve = balances.gasPrice ? (gas * BigInt(balances.gasPrice) * 3n) / 2n : 0n;
      const left = BigInt(balances.native) - reserve;
      setValue(formatUnits((left > 0n ? left : 0n).toString(), chain.native.decimals, "en").replace(/,/g, ""));
      setFeeKept(reserve > 0n);
      return;
    }
    if (balances.token && token)
      setArgs((prev) =>
        prev.map((v, j) => (j === target ? formatUnits(balances.token!, token.decimals, "en").replace(/,/g, "") : v)),
      );
  };

  const chip =
    risk === "final"
      ? "bg-critical/14 text-critical"
      : risk === "access"
        ? "bg-high/14 text-high"
        : "bg-low/14 text-low";

  return (
    <li className={cn("rounded-xl border bg-card p-4", disabled && "opacity-70")} data-testid={`write-${fn.name}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p dir="ltr" className="technical text-sm font-semibold break-all">
          {fn.name}
          <span className="font-normal text-muted-foreground">
            ({fn.inputs.map((p) => `${p.type}${p.name ? ` ${p.name}` : ""}`).join(", ")})
          </span>
        </p>
        {disabled ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
            {gate === "owner-only" ? w.ownerOnly : w.roleMissing}
          </span>
        ) : (
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", chip)}>{w.risk[risk]}</span>
        )}
      </div>
      {disabled && (
        <p className="mt-1 text-sm text-muted-foreground">
          {gate === "owner-only" ? w.ownerOnlyNote : w.roleMissingNote}
        </p>
      )}
      {!disabled && risk !== "normal" && <p className="mt-1 text-xs text-muted-foreground">{w.riskHelp[risk]}</p>}
      {!disabled && (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void start();
          }}
        >
          {fn.inputs.map((p, i) => (
            <div key={i}>
              <label htmlFor={`${id}-${i}`} className="mb-1 block text-xs text-muted-foreground">
                <span dir="ltr" className="technical">
                  {p.name || `${p.type}_${i}`} · {p.type}
                </span>
                {i === amountAt && token && (
                  <span> · {fill(w.amountHint, { symbol: token.symbol || "", decimals: token.decimals })}</span>
                )}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id={`${id}-${i}`}
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  inputMode={i === amountAt ? "decimal" : undefined}
                  value={i === amountAt && unlimited ? "" : (args[i] ?? "")}
                  disabled={i === amountAt && unlimited}
                  aria-invalid={bad === i || undefined}
                  placeholder={p.type === "address" ? "0x…" : p.type}
                  onChange={(e) => setArgs((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                  className="technical h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring aria-invalid:border-critical"
                />
                {p.type === "address" && account && (
                  <button
                    type="button"
                    onClick={() => setArgs((prev) => prev.map((v, j) => (j === i ? account : v)))}
                    className={buttonVariants({ variant: "outline", size: "md" })}
                  >
                    {strings.cards.useWallet}
                  </button>
                )}
                {i === amountAt && !canBeUnlimited(fn) && (
                  <button
                    type="button"
                    onClick={() => void fillMax(i)}
                    className={buttonVariants({ variant: "outline", size: "md" })}
                  >
                    {w.max}
                  </button>
                )}
              </div>
              {i === amountAt && canBeUnlimited(fn) && (
                <label className="mt-1 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />
                  {w.unlimited}
                </label>
              )}
              {i === amountAt && token && (
                <RawHint text={unlimited ? "unlimited" : (args[i] ?? "")} token={token} w={w} />
              )}
              {bad === i && (
                <p className="mt-1 text-sm text-critical">
                  {i === amountAt && (args[i] ?? "").includes(",") ? w.useDot : w.badInput}
                </p>
              )}
            </div>
          ))}
          {payable && (
            <div>
              <label htmlFor={`${id}-value`} className="mb-1 block text-xs text-muted-foreground">
                {fill(w.value, { coin: chain.native.symbol })} ·{" "}
                {fill(w.valueHint, { coin: chain.native.symbol, decimals: chain.native.decimals })}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id={`${id}-value`}
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  value={value}
                  aria-invalid={bad === "value" || undefined}
                  placeholder="0"
                  onChange={(e) => {
                    setValue(e.target.value);
                    setFeeKept(false);
                  }}
                  className="technical h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring aria-invalid:border-critical"
                />
                <button
                  type="button"
                  onClick={() => void fillMax("value")}
                  className={buttonVariants({ variant: "outline", size: "md" })}
                >
                  {w.max}
                </button>
              </div>
              {feeKept && (
                <p className="mt-1 text-xs text-muted-foreground">{fill(w.feeKept, { coin: chain.native.symbol })}</p>
              )}
              {bad === "value" && (
                <p className="mt-1 text-sm text-critical">{value.includes(",") ? w.useDot : w.badInput}</p>
              )}
            </div>
          )}
          <button type="submit" disabled={busy || blocked} className={cn(buttonVariants({ size: "md" }), "w-fit")}>
            {busy ? w.testing : account ? w.test : w.connectButton}
          </button>
        </form>
      )}
      <div aria-live="polite">
        {error && (
          <p className="mt-2 text-sm text-critical" data-testid="write-error">
            {error}
          </p>
        )}
      </div>
      {test && (
        <ReviewDialog
          fn={fn}
          loaded={loaded}
          chain={chain}
          token={token}
          strings={strings}
          locale={locale}
          tested={test}
          retest={runTest}
          onRetested={(next) => setTest({ ...next, key: inputsKey })}
          onClose={() => setTest(null)}
          onWritten={onWritten}
        />
      )}
    </li>
  );
}

function RawHint({ text, token, w }: { text: string; token: AmountInfo; w: WriteStrings }) {
  if (!text.trim()) return null;
  const write = buildWrite(
    {
      type: "function",
      name: "transfer",
      stateMutability: "nonpayable",
      inputs: [{ name: "a", type: "uint256" }],
      outputs: [],
    },
    { args: [text], value: "" },
    { decimals: token.decimals, nativeDecimals: 18 },
  );
  if (!write.ok) return null;
  const raw = text === "unlimited" ? maxUint256 : (write.args[0] as bigint);
  return (
    <p dir="ltr" className="technical mt-1 text-xs break-all text-muted-foreground">
      {fill(w.rawValue, { raw: raw.toString() })}
    </p>
  );
}

function ReviewDialog({
  fn,
  loaded,
  chain,
  token,
  strings,
  locale,
  tested,
  retest,
  onRetested,
  onClose,
  onWritten,
}: {
  fn: AbiFunction;
  loaded: Loaded;
  chain: ChainInfo;
  token: AmountInfo | null;
  strings: ContractReaderStrings;
  locale: string;
  tested: { test: WriteTest; args: unknown[] };
  retest: () => Promise<{ test: WriteTest; args: unknown[] } | null>;
  onRetested: (next: { test: WriteTest; args: unknown[] }) => void;
  onClose: () => void;
  onWritten: () => void;
}) {
  const w = strings.write;
  const r = w.review;
  const wallet = useWallet();
  const { test, args } = tested;
  const [ticked, setTicked] = useState(false);
  const [step, setStep] = useState<ContractWriteStep | "retesting" | null>(null);
  const [outcome, setOutcome] = useState<ContractWriteOutcome | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);
  const tick = needsTick(
    fn,
    args.map((a) => (typeof a === "string" && /^\d+$/.test(a) ? BigInt(a) : a)),
    test.supply ? BigInt(test.supply) : null,
  );
  const busy = step !== null;
  const contractName = loaded.name || short(loaded.address);
  const amount = (raw: string) =>
    token ? `${formatUnits(raw, token.decimals, locale)}${token.symbol ? ` ${token.symbol}` : ""}` : raw;

  const summary = (() => {
    if (fn.name === "transfer" && args.length === 2)
      return fill(r.summaryTransfer, { amount: amount(String(args[1])), to: String(args[0]) });
    if (fn.name === "approve" && args.length === 2) {
      const raw = BigInt(String(args[1]));
      return raw >= 1n << 255n
        ? fill(r.summaryApproveUnlimited, { spender: String(args[0]) })
        : fill(r.summaryApprove, { amount: amount(raw.toString()), spender: String(args[0]) });
    }
    return fill(r.summaryCall, { fn: fn.name, contract: contractName });
  })();

  const warnings = [
    test.warnings.unverified && r.warnUnverified,
    test.warnings.flagged && r.warnFlagged,
    test.warnings.young && r.warnYoung,
  ].filter((x): x is string => Boolean(x));

  const confirm = async () => {
    if (sending.current || !wallet.actions) return;
    sending.current = true;
    setFailure(null);
    let current = tested;
    // A test older than 30 seconds is run again first; a failing one blocks the send.
    if (Date.now() - current.test.testedAt > FRESH_MS) {
      setStep("retesting");
      const next = await retest();
      if (!next || next.test.status !== "success") {
        setStep(null);
        sending.current = false;
        setFailure(next ? `${w.testFailed} ${revertText(w, next.test)}` : w.outcome.failed);
        return;
      }
      // Sent only if it is still exactly what was reviewed; otherwise the new result is shown for a second look.
      const same = (a: WriteTest, b: WriteTest) =>
        a.from === b.from &&
        a.to === b.to &&
        a.data.toLowerCase() === b.data.toLowerCase() &&
        a.value === b.value &&
        JSON.stringify([a.warnings, a.preview, a.supply]) === JSON.stringify([b.warnings, b.preview, b.supply]);
      if (!same(current.test, next.test)) {
        onRetested(next);
        setTicked(false);
        setStep(null);
        sending.current = false;
        setFailure(r.reviewAgain);
        return;
      }
      current = next;
      onRetested(next);
    }
    const result = await wallet.actions.contractWrite(
      {
        chainId: chain.id,
        from: current.test.from,
        to: current.test.to,
        data: current.test.data,
        value: current.test.value,
        fn,
        args: current.args,
      },
      setStep,
    );
    setStep(null);
    sending.current = false;
    if (result.status === "sent") {
      setOutcome(result);
      onWritten();
      return;
    }
    // Rejected in the wallet: back to the review as it was.
    if (result.status === "rejected") return setFailure(w.outcome.rejected);
    const key: Record<Exclude<ContractWriteOutcome["status"], "sent" | "rejected">, string> = {
      "wrong-account": w.outcome.wrongAccount,
      "wrong-network": w.outcome.wrongNetwork,
      changed: w.outcome.changed,
      "test-failed": w.outcome.testFailed,
      reverted: w.outcome.reverted,
      failed: result.reason === "slow" ? w.outcome.slow : w.outcome.failed,
    };
    setFailure(key[result.status]);
    if (result.hash) setOutcome({ status: "sent", hash: result.hash, block: null, feePaid: null, logs: [] });
  };

  const decoded = useMemo(() => {
    if (!outcome || outcome.status !== "sent") return [];
    return outcome.logs.flatMap((log) => {
      try {
        const event = decodeEventLog({
          abi: loaded.events,
          topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
          data: log.data as `0x${string}`,
        });
        const values = Object.entries((event.args ?? {}) as Record<string, unknown>).map(
          ([k, v]) => `${k}: ${typeof v === "bigint" ? v.toString() : sanitizeTokenText(String(v), 120)}`,
        );
        return [`${event.eventName}(${values.join(", ")})`];
      } catch {
        return [];
      }
    });
  }, [outcome, loaded.events]);

  const sent = outcome?.status === "sent" ? outcome : null;
  const fee = test.fee
    ? `${formatUnits(test.fee, chain.native.decimals, locale)} ${chain.native.symbol}`
    : r.feeUnknown;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-10rem)] overflow-y-auto sm:max-w-lg" showCloseButton={!busy}>
        <DialogTitle>{r.title}</DialogTitle>
        <DialogDescription className="sr-only">{summary}</DialogDescription>
        <div className="flex flex-col gap-4 text-sm" data-testid="write-review">
          {warnings.length > 0 && (
            <div className="rounded-xl border border-critical/40 bg-critical/8 px-3 py-2" role="alert">
              {warnings.map((text) => (
                <p key={text} className="font-medium text-critical">
                  {text}
                </p>
              ))}
            </div>
          )}
          <div className="rounded-xl border border-low/40 bg-low/14 px-3 py-2">
            <p className="font-semibold">{r.passed}</p>
            <p className="text-muted-foreground">{r.passedNote}</p>
          </div>
          <div>
            <p className="text-base font-semibold break-all" data-testid="write-summary">
              {summary}
            </p>
            <p className="mt-1 text-muted-foreground">
              {fill(r.from, { wallet: short(test.from), network: chain.name })}
            </p>
          </div>
          <section>
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{r.balances}</h3>
            {test.preview === null && <p className="py-2 text-muted-foreground">{r.noSimulation}</p>}
            {test.preview && test.preview.changes.length === 0 && test.preview.approvals.length === 0 && (
              <p className="py-2 text-muted-foreground">{r.noChanges}</p>
            )}
            {test.preview?.changes.map((c, i) => (
              <div key={i} className="flex justify-between gap-3 border-t py-2">
                <span className="text-muted-foreground">
                  {r.you} · {c.symbol ?? short(c.token)}
                </span>
                <strong className={c.direction === "out" ? "text-critical" : "text-low"}>
                  {c.direction === "out" ? "−" : "+"}
                  {c.decimals !== null ? formatUnits(c.amount, c.decimals, locale) : c.amount}
                </strong>
              </div>
            ))}
            {test.preview?.approvals.map((a, i) => (
              <div key={`a${i}`} className="flex justify-between gap-3 border-t py-2">
                <span className="text-muted-foreground">
                  {r.approvalRow} · <span className="technical">{short(a.spender)}</span>
                </span>
                <strong className={a.unlimited ? "text-critical" : undefined}>
                  {a.unlimited
                    ? w.unlimited
                    : a.decimals !== null
                      ? formatUnits(a.amount, a.decimals, locale)
                      : a.amount}
                </strong>
              </div>
            ))}
          </section>
          <section>
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{r.details}</h3>
            <div className="flex justify-between gap-3 border-t py-2">
              <span className="text-muted-foreground">{r.contract}</span>
              <span className="text-end">
                {contractName} · <span className="technical">{short(test.to)}</span> ·{" "}
                {test.warnings.unverified ? r.unverified : r.verified}
              </span>
            </div>
            <div className="flex justify-between gap-3 border-t py-2">
              <span className="text-muted-foreground">{r.function}</span>
              <span dir="ltr" className="technical break-all">
                {signatureOf(fn)}
              </span>
            </div>
            <div className="flex justify-between gap-3 border-t py-2">
              <span className="text-muted-foreground">{fill(w.value, { coin: chain.native.symbol })}</span>
              <span>{formatUnits(test.value, chain.native.decimals, locale)}</span>
            </div>
            <div className="flex justify-between gap-3 border-t py-2">
              <span className="text-muted-foreground">{r.fee}</span>
              <span>{fee}</span>
            </div>
            <details className="border-t pt-2">
              <summary className="cursor-pointer text-muted-foreground">{r.raw}</summary>
              <p dir="ltr" className="technical mt-2 text-xs break-all text-muted-foreground">
                {test.data}
              </p>
            </details>
          </section>
          {tick && !sent && (
            <div className="flex flex-col gap-2 rounded-xl border border-critical/40 bg-critical/8 px-3 py-2">
              <p className="font-semibold text-critical">{r.riskTitle[riskOf(fn) === "final" ? "final" : "access"]}</p>
              <p>{r.riskText[riskOf(fn) === "final" ? "final" : "access"]}</p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
                {r.tick}
              </label>
            </div>
          )}
          <div aria-live="polite">
            {step && <p className="font-medium">{step === "retesting" ? r.retesting : w.steps[step]}</p>}
            {failure && (
              <p className="text-critical" data-testid="write-failure">
                {failure}
              </p>
            )}
            {sent && (
              <div className="flex flex-col gap-1" data-testid="write-sent">
                <p className="font-semibold text-low">
                  {sent.block ? fill(w.outcome.sent, { block: sent.block }) : w.outcome.sentNoReceipt}
                </p>
                {sent.hash && (
                  <a
                    href={`${chain.explorer.url}/tx/${sent.hash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-2"
                  >
                    {fill(w.outcome.viewTx, { explorer: chain.explorer.name })}
                  </a>
                )}
                {decoded.length > 0 && (
                  <>
                    <p className="mt-1 font-medium">{w.outcome.events}</p>
                    <ul dir="ltr" className="technical text-xs break-all">
                      {decoded.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="text-muted-foreground">{w.outcome.reread}</p>
              </div>
            )}
          </div>
          {sent ? (
            <button type="button" onClick={onClose} className={buttonVariants({ variant: "outline", size: "md" })}>
              {r.close}
            </button>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className={buttonVariants({ variant: "outline", size: "md" })}
                >
                  {r.cancel}
                </button>
                <button
                  type="button"
                  disabled={busy || (tick && !ticked)}
                  onClick={() => void confirm()}
                  className={cn(buttonVariants({ size: "md" }), "col-span-2")}
                >
                  {r.confirm}
                </button>
              </div>
              <p className="text-center text-xs text-muted-foreground">{r.walletNote}</p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
