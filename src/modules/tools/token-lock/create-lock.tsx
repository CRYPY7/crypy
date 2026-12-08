"use client";

import { Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { getChain } from "@/config/chains";
import type { TcChainKey } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import { usePlan } from "@/lib/plans/use-plan";
import {
  type LockIssue,
  formTimes,
  parseTokenAmount,
  secondsToDate,
  validateLockForm,
} from "@/lib/token-lock/schedule";
import { cn } from "@/lib/utils";
import type { LockOrder, LockPreview, LockStep } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill, inputClass } from "../shared/ui";
import { coinAmount, lockDate, percentScale, sharePercent, tokenAmount } from "./format";
import { ScheduleChart } from "./schedule-chart";
import type { LockCreateStrings } from "./strings";
import { type HelpStrings, HelpProvider, InfoTip } from "../token-creator/info-tip";
import { type PickerTab, TokenPicker } from "./token-picker";
import { NetworkCards } from "../token-creator/network-cards";
import { type NetworkHelpStrings, NetworkHelper } from "../token-creator/network-helper";
import { coinToRaw } from "@/lib/token-creator/network-help";
import { focusField } from "@/lib/focus-field";
import { type WaitIssue, WaitNotice, waitIssueOf } from "../shared/wait-notice";

export interface LockChainOption {
  key: TcChainKey;
  name: string;
  /** Name on the network card (test networks are grouped and tagged). */
  shortName: string;
  /** Logo key (/public/chains). */
  icon: string;
  testnet: boolean;
  symbol: string;
  evmChainId: number;
  /** A CRYPY lock contract is configured on this network. */
  configured: boolean;
  /** The lock's fee in wei, read on the server (null when not configured or not readable). */
  fee: string | null;
  paused: boolean;
  /** Owner-approved fee in the coin ("0.05"), shown while the lock isn't deployed. */
  approved: string;
  /** Test network only: its explorer (test tokens have no CRYPY token page, so "open" goes there). */
  testnetExplorer: string | null;
}

interface TokenInfo {
  meta: {
    token: string;
    name: string;
    symbol: string;
    decimals: number;
    totalSupply: string;
    lp: { symbol0: string; symbol1: string } | null;
  };
  balance: string | null;
}

type InfoLoad =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" | "notContract" | "notToken" }
  | { status: "done"; info: TokenInfo };

type PreviewLoad = { status: "idle" } | { status: "checking" } | { status: "done"; result: LockPreview };

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const DAY = 86_400;
const MONTH = 2_629_746;
const SHARES = [10, 15, 25, 50] as const;

type Field = "token" | "amount" | "start" | "end" | "owner";

export function CreateLock({
  chains,
  strings: s,
  locale,
  today,
  links,
  prefill = null,
  help,
  networkTitles,
  networkHelp,
  testnetBar = null,
}: {
  /** The "test networks have no value" note: shown only while a test network is picked. */
  testnetBar?: ReactNode;
  chains: LockChainOption[];
  /** The helper under the network cards (wallet network, test coins, faucets). */
  networkHelp: NetworkHelpStrings;
  /** Group titles and the test network tag of the network cards. */
  networkTitles: { mainnets: string; testnets: string; testnetTag: string; soonTag: string };
  strings: LockCreateStrings;
  locale: string;
  /** Midnight UTC of today, in seconds (from the server, so the form's default dates are stable). */
  today: number;
  links: { pro: string; lockBase: string; tokenBase: string; mine: string; vesting: string };
  /** From a link (e.g. the Token Creator result page): network and token to lock, still checked like typed input. */
  prefill?: { chain: TcChainKey; token: string; amount?: string } | null;
  /** Words of the "?" panels and the guide their "Learn more" links open. */
  help: HelpStrings;
}) {
  const router = useRouter();
  const { state, openWallet, actions } = useWallet();
  const plan = usePlan();
  const address = state.status === "connected" ? state.address : undefined;

  const [chainKey, setChainKey] = useState<TcChainKey>(
    chains.some((c) => c.key === prefill?.chain)
      ? prefill!.chain
      : // The first network the lock contract is on (test networks while the main ones are coming).
        ((chains.find((c) => c.testnet || c.configured) ?? chains[0])?.key ?? "bsc"),
  );
  const chain = chains.find((c) => c.key === chainKey) ?? chains[0]!;
  const [tokenText, setTokenText] = useState(prefill?.token ?? "");
  const [amount, setAmount] = useState(prefill?.amount ?? "");
  const [gradual, setGradual] = useState(false);
  const [start, setStart] = useState(() => secondsToDate(today + 182 * DAY));
  const [end, setEnd] = useState(() => secondsToDate(today + 182 * DAY));
  const [gradualEnd, setGradualEnd] = useState(() => secondsToDate(today + 547 * DAY));
  const [ownerText, setOwnerText] = useState<string | null>(null);
  // null: the picker chooses (a link's token shows as pasted; a connected wallet starts on its CRYPY tokens).
  const [pickerTab, setPickerTab] = useState<PickerTab | null>(null);
  const [exampleNote, setExampleNote] = useState(false);
  const [shown, setShown] = useState(false);
  // A field shows its problem once it was edited, or for every field after a Lock attempt.
  const [touched, setTouched] = useState<ReadonlySet<Field>>(new Set());
  const touch = (field: Field) => !touched.has(field) && setTouched(new Set([...touched, field]));
  const [busy, setBusy] = useState<LockStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [passNote, setPassNote] = useState<"applied" | "other-wallet" | "failed" | "off" | null>(null);
  const [retry, setRetry] = useState(0);
  const [waitIssue, setWaitIssue] = useState<WaitIssue | null>(null);
  // The last wallet step reached (a slow answer after the lock was sent must not allow a second lock).
  const busyStep = useRef<LockStep | null>(null);
  // Set once a lock was sent: the button stays off while the next page loads or the sent lock confirms, so a second
  // click can't send a second lock.
  const [submitted, setSubmitted] = useState(false);

  const owner = ownerText ?? address ?? "";
  const tab: PickerTab = pickerTab ?? (prefill || !address ? "paste" : "crypy");
  const endDate = gradual ? gradualEnd : end;
  const token = tokenText.trim();
  const validToken = ADDRESS.test(token);

  // ---- the token's facts (name, symbol, decimals, supply, the wallet's balance), read on the server ----
  const [info, setInfo] = useState<InfoLoad>({ status: "idle" });
  const infoKey = validToken ? `${chain.key}|${token.toLowerCase()}|${address ?? ""}|${retry}` : "";
  const [infoFor, setInfoFor] = useState("");
  if (infoKey !== infoFor) {
    setInfoFor(infoKey);
    setInfo(infoKey ? { status: "loading" } : { status: "idle" });
  }
  useEffect(() => {
    if (!infoKey) return;
    const [c, t, w] = infoKey.split("|");
    let active = true;
    const query = new URLSearchParams({ chain: c!, token: t!, ...(w ? { wallet: w } : {}) });
    void fetch(`/api/v1/token-lock/token?${query}`)
      .then(
        (response) =>
          response.json() as Promise<{
            ok: boolean;
            data?: { contract: false } | ({ contract: true; erc20: boolean } & TokenInfo);
          }>,
      )
      .then(
        (body) => {
          if (!active) return;
          const data = body.data;
          if (!body.ok || !data) setInfo({ status: "error" });
          else if (!data.contract) setInfo({ status: "notContract" });
          else if (!data.erc20) setInfo({ status: "notToken" });
          else setInfo({ status: "done", info: { meta: data.meta, balance: data.balance } });
        },
        () => active && setInfo({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [infoKey]);

  const tokenInfo = info.status === "done" ? info.info : null;
  const decimals = tokenInfo?.meta.decimals ?? 18;
  const symbol = tokenInfo?.meta.symbol || "";
  const balance = tokenInfo?.balance != null ? BigInt(tokenInfo.balance) : null;

  // ---- form checks ----
  const issues = useMemo(
    () =>
      validateLockForm({
        amount,
        decimals,
        balance,
        gradual,
        start,
        end: endDate,
        owner,
        now: today,
      }),
    [amount, decimals, balance, gradual, start, endDate, owner, today],
  );
  const tokenIssue = !validToken || info.status !== "done";
  const issueText = (field: Field): string => {
    if (!shown && !touched.has(field)) return "";
    if (field === "token") return token === "" ? s.errors.tokenRequired : !validToken ? s.errors.tokenAddress : "";
    const issue = issues.find((i) => i.field === field);
    return issue ? s.errors[issue.code as LockIssue] : "";
  };
  const raw = parseTokenAmount(amount, decimals);
  const times = formTimes({ gradual, start, end: endDate });

  // ---- the exact order, and a read-only check of it in the wallet's network (no signature) ----
  const order: LockOrder | null =
    address && chain.configured && chain.fee && tokenInfo && raw && times && issues.length === 0
      ? {
          chainId: chain.evmChainId,
          creator: address,
          token: tokenInfo.meta.token,
          amount: String(raw),
          owner: owner.trim(),
          startTime: times.start,
          endTime: times.end,
          fee: chain.fee,
          pass: null,
        }
      : null;
  const [preview, setPreview] = useState<PreviewLoad>({ status: "idle" });
  const previewKey = order && actions ? `${JSON.stringify(order)}|${retry}` : "";
  const [previewFor, setPreviewFor] = useState("");
  if (previewKey !== previewFor) {
    setPreviewFor(previewKey);
    setPreview(previewKey ? { status: "checking" } : { status: "idle" });
  }
  useEffect(() => {
    if (!previewKey || !actions) return;
    let active = true;
    const next = JSON.parse(previewKey.slice(0, previewKey.lastIndexOf("|"))) as LockOrder;
    // Waits for typing to settle before reading from the network.
    const timer = setTimeout(() => {
      void actions.previewLock(next).then((result) => active && setPreview({ status: "done", result }));
    }, 700);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [previewKey, actions]);

  const result = preview.status === "done" ? preview.result : null;
  const isPro = plan.loaded && plan.tier === "pro";
  const proWei = chain.fee ? String(BigInt(chain.fee) / 2n) : null;
  const onChain = state.status === "connected" && state.chainId === chain.evmChainId;

  const reasonText = (reason: string | null | undefined) =>
    reason && reason in s.errors.reasons
      ? s.errors.reasons[reason as keyof typeof s.errors.reasons]
      : s.errors.reasons.unknown;
  const previewProblem = (r: LockPreview): string | null => {
    if (r.tested || r.needsApproval) return null;
    if (r.reason === "fee-changed") return s.errors.feeChanged;
    if (r.reason === "unreachable") return s.errors.unreachable;
    if (r.reason === "not-enough-tokens") return s.errors.notEnoughTokens;
    if (r.reason === "insufficient-funds")
      return r.balance && r.need
        ? fill(s.errors.lowBalance, {
            need: coinAmount(r.need, locale),
            have: coinAmount(r.balance, locale),
            symbol: chain.symbol,
          })
        : fill(s.errors.insufficientFunds, { symbol: chain.symbol });
    return fill(s.errors.testFailed, { reason: reasonText(r.reason) });
  };
  const problem = result ? previewProblem(result) : null;

  async function lock() {
    if (submitted) return;
    setError(null);
    setNotice(null);
    setWaitIssue(null);
    if (!order || !actions || !address) {
      setShown(true);
      const first: Field | undefined = tokenIssue ? "token" : issues[0]?.field;
      if (first) focusField(`tl-${first}`);
      return;
    }
    setBusy("checking");
    let pass: LockOrder["pass"] = null;
    setPassNote(null);
    if (isPro) {
      if (plan.address && plan.address.toLowerCase() === address.toLowerCase()) {
        try {
          const response = await fetch("/api/v1/token-creator/pass", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chain: chain.key, kind: "lock", wallet: address }),
          });
          const body = (await response.json()) as {
            ok: boolean;
            data?: { fee: string; nonce: string; expiry: string; signature: string };
            error?: { code?: string };
          };
          if (body.ok && body.data) {
            pass = body.data;
            setPassNote("applied");
          }
          // CONFLICT: Pro passes are off on this network (no pass signer set on its contract yet), by design.
          else setPassNote(body.error?.code === "CONFLICT" ? "off" : "failed");
        } catch {
          setPassNote("failed");
        }
      } else setPassNote("other-wallet");
    }
    busyStep.current = null;
    const outcome = await actions.createLock({ ...order, pass }, (step) => {
      busyStep.current = step;
      setBusy(step);
    });
    if (outcome.status === "locked" || outcome.status === "sent") setSubmitted(true);
    setBusy(null);
    if (outcome.status === "locked") {
      router.push(`${links.lockBase}/${chain.key}/${outcome.lockId}`);
      return;
    }
    if (outcome.status === "sent") {
      setNotice(s.summary.sent);
      return;
    }
    const issue = waitIssueOf(outcome);
    if (issue) {
      // The lock may already be on the chain (its tokens left the wallet, or its transaction was sent): no second lock.
      if (issue.reason === "unseen" || (issue.hash && busyStep.current === "pending")) setSubmitted(true);
      setWaitIssue(issue);
      setRetry((n) => n + 1);
      return;
    }
    if (outcome.status === "rejected") setError(s.errors.rejected);
    else if (outcome.status === "insufficient-funds")
      setError(fill(s.errors.insufficientFunds, { symbol: chain.symbol }));
    else if (outcome.status === "wrong-account") setError(s.errors.wrongAccount);
    else if (outcome.status === "wrong-network") setError(fill(s.errors.wrongNetwork, { network: chain.name }));
    else if (outcome.status === "test-failed")
      setError(fill(s.errors.testFailed, { reason: reasonText(outcome.reason) }));
    else if (outcome.status === "reverted") setError(s.errors.reverted);
    else setError(s.errors.failed);
    setRetry((n) => n + 1);
  }

  // ---- texts for the schedule and the summary ----
  const fmt = (seconds: number) => lockDate(seconds, locale);
  const amountText = raw ? tokenAmount(String(raw), decimals, locale) : "";
  const supply = tokenInfo ? BigInt(tokenInfo.meta.totalSupply) : 0n;
  const supplyShare = raw && supply > 0n ? sharePercent(raw, supply, locale) : "";
  let caption = "";
  if (times && times.end > today) {
    if (!gradual) caption = fill(s.schedule.captionOnce, { date: fmt(times.end) });
    else if (times.end - times.start >= 2 * MONTH && raw) {
      const perMonth = (raw * BigInt(MONTH)) / BigInt(times.end - times.start);
      const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(
        Number(perMonth) / 10 ** decimals,
      );
      caption = fill(s.schedule.captionGradual, {
        start: fmt(times.start),
        end: fmt(times.end),
        perMonth: compact,
        symbol,
      });
    } else if (times.end > times.start)
      caption = fill(s.schedule.captionGradualShort, { start: fmt(times.start), end: fmt(times.end) });
  }
  const chartTimes = times && times.end > today && times.start >= today ? times : null;

  const feeText = chain.configured
    ? chain.fee
      ? fill(s.summary.feeValue, { amount: coinAmount(chain.fee, locale), symbol: chain.symbol })
      : s.summary.feeUnknown
    : fill(s.summary.feeValue, { amount: chain.approved, symbol: chain.symbol });
  const lockLabel =
    amountText && symbol ? fill(s.summary.lockButton, { amount: amountText, symbol }) : s.summary.lockButtonEmpty;
  const approveDone = result?.tested === true && !result.needsApproval;

  return (
    <HelpProvider strings={help}>
      {chain.testnet && testnetBar}
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. Token */}
          <Section n={1} title={s.sections.token} help={{ text: s.help.token, example: s.help.tokenExample }}>
            {chains.length > 1 && (
              <NetworkCards
                name="tl-chain"
                legend={s.network}
                options={chains.map((c) => ({
                  key: c.key,
                  label: c.shortName,
                  icon: c.icon,
                  testnet: c.testnet,
                  soon: !c.testnet && !c.configured,
                }))}
                value={chain.key}
                onChange={(key) => setChainKey(key as TcChainKey)}
                titles={networkTitles}
              />
            )}
            <NetworkHelper
              chain={{
                key: chain.key,
                name: chain.name,
                evmChainId: chain.evmChainId,
                symbol: chain.symbol,
                testnet: chain.testnet,
              }}
              need={chain.fee ? BigInt(chain.fee) : coinToRaw(chain.approved, 18)}
              action="lock"
              strings={networkHelp}
              locale={locale}
            />
            <TokenPicker
              chain={chain.key}
              wallet={address}
              tab={tab}
              onTab={setPickerTab}
              selected={token}
              onPick={(picked) => {
                setTokenText(picked);
                touch("token");
              }}
              onConnect={openWallet}
              strings={s.picker}
              locale={locale}
            >
              <Field id="tl-token" label={s.token.label} hint={s.token.hint} error={issueText("token")}>
                <input
                  id="tl-token"
                  value={tokenText}
                  onChange={(e) => setTokenText(e.target.value)}
                  onBlur={() => touch("token")}
                  placeholder={s.token.placeholder}
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby="tl-token-error tl-token-hint"
                  className={cn(inputClass, "technical")}
                />
              </Field>
            </TokenPicker>
            {tab !== "paste" && issueText("token") && (
              <p id="tl-token-error" role="alert" className="text-sm text-critical">
                {issueText("token")}
              </p>
            )}
            {info.status === "loading" && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {s.token.checking}
              </p>
            )}
            {(info.status === "notContract" || info.status === "notToken" || info.status === "error") && (
              <p role="alert" className="text-sm text-critical">
                {info.status === "notContract"
                  ? fill(s.token.notContract, { network: chain.name })
                  : info.status === "notToken"
                    ? s.token.notToken
                    : s.token.error}
              </p>
            )}
            {tokenInfo && (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-muted/40 p-4">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/12 font-bold text-primary"
                >
                  {(symbol || "?").slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    <bdi>{tokenInfo.meta.name || s.token.unnamed}</bdi>{" "}
                    {symbol && <span className="technical text-muted-foreground">{symbol}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {tokenInfo.meta.lp
                      ? fill(s.token.lp, { pair: `${tokenInfo.meta.lp.symbol0}/${tokenInfo.meta.lp.symbol1}` })
                      : s.token.erc20}{" "}
                    ·{" "}
                    <Link
                      href={
                        chain.testnetExplorer
                          ? `${chain.testnetExplorer}/token/${tokenInfo.meta.token}`
                          : `${links.tokenBase}/${chain.key}/${tokenInfo.meta.token}`
                      }
                      prefetch={false}
                      target="_blank"
                      className="font-medium text-primary hover:underline"
                    >
                      {s.token.open}
                    </Link>
                  </p>
                </div>
                <div className="text-end text-sm">
                  <p className="text-muted-foreground">{s.token.balance}</p>
                  <p className="technical font-semibold">
                    {balance !== null ? `${tokenAmount(String(balance), decimals, locale)} ${symbol}` : "—"}
                  </p>
                </div>
                {balance === null && <p className="w-full text-xs text-muted-foreground">{s.token.balanceUnknown}</p>}
              </div>
            )}
          </Section>

          {/* 2. Amount */}
          <Section n={2} title={s.sections.amount} help={{ text: s.help.amount, example: s.help.amountExample }}>
            <Field id="tl-amount" label={s.amount.label} error={issueText("amount")}>
              <div className="relative">
                <input
                  id="tl-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    touch("amount");
                  }}
                  placeholder="0"
                  autoComplete="off"
                  aria-describedby="tl-amount-error"
                  className={cn(inputClass, "technical h-14 pe-24 text-2xl font-semibold")}
                />
                {symbol && (
                  <span className="technical pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                    {symbol}
                  </span>
                )}
              </div>
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              {SHARES.map((share) => (
                <button
                  key={share}
                  type="button"
                  disabled={balance === null}
                  onClick={() =>
                    balance !== null && setAmount(tokenAmountPlain((balance * BigInt(share)) / 100n, decimals))
                  }
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {new Intl.NumberFormat(locale, { style: "percent" }).format(share / 100)}
                </button>
              ))}
              <button
                type="button"
                disabled={balance === null}
                onClick={() => balance !== null && setAmount(tokenAmountPlain(balance, decimals))}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {s.amount.max}
              </button>
              {supplyShare && (
                <span className="ms-auto text-sm text-muted-foreground">
                  {fill(s.amount.ofSupply, { percent: supplyShare })}
                </span>
              )}
            </div>
          </Section>

          {/* 3. Unlock schedule */}
          <Section n={3} title={s.sections.schedule} help={{ text: s.help.schedule, example: s.help.scheduleExample }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label={s.schedule.label}
                className="flex w-fit rounded-lg border border-border p-1"
              >
                {([false, true] as const).map((g) => (
                  <button
                    key={String(g)}
                    type="button"
                    aria-pressed={gradual === g}
                    onClick={() => setGradual(g)}
                    className={cn(
                      "h-9 rounded-md px-4 text-sm",
                      gradual === g ? "bg-primary/12 font-semibold text-primary" : "text-muted-foreground",
                    )}
                  >
                    {g ? s.schedule.gradual : s.schedule.once}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  // Fills the schedule only: never a token or an amount it can't check.
                  setGradual(true);
                  setStart(secondsToDate(today + 182 * DAY));
                  setGradualEnd(secondsToDate(today + 547 * DAY));
                  setExampleNote(true);
                }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {s.schedule.example}
              </button>
            </div>
            <div role="group" aria-label={s.schedule.presets} className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">{s.schedule.presets}</span>
              {(
                [
                  ["m3", 91],
                  ["m6", 182],
                  ["y1", 365],
                  ["y2", 730],
                ] as const
              ).map(([key, days]) => {
                const date = secondsToDate(today + days * DAY);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={endDate === date}
                    onClick={() => {
                      if (gradual) setGradualEnd(date);
                      else setEnd(date);
                      touch("end");
                    }}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      endDate === date && "border-primary bg-primary/8 text-primary",
                    )}
                  >
                    {s.schedule.preset[key]}
                  </button>
                );
              })}
            </div>
            {exampleNote && (
              <p role="status" className="text-sm text-low">
                {s.schedule.exampleNote}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {gradual && (
                <Field id="tl-start" label={s.schedule.start} error={issueText("start")}>
                  <input
                    id="tl-start"
                    type="date"
                    value={start}
                    min={secondsToDate(today + DAY)}
                    onChange={(e) => {
                      setStart(e.target.value);
                      touch("start");
                    }}
                    aria-describedby="tl-start-error"
                    className={inputClass}
                  />
                </Field>
              )}
              <Field id="tl-end" label={gradual ? s.schedule.end : s.schedule.unlockDate} error={issueText("end")}>
                <input
                  id="tl-end"
                  type="date"
                  value={endDate}
                  min={secondsToDate(today + DAY)}
                  onChange={(e) => {
                    if (gradual) setGradualEnd(e.target.value);
                    else setEnd(e.target.value);
                    touch("end");
                  }}
                  aria-describedby="tl-end-error"
                  className={inputClass}
                />
              </Field>
            </div>
            {chartTimes && (
              <ScheduleChart
                times={chartTimes}
                from={today}
                today={today}
                todayLabel={s.schedule.today}
                label={s.schedule.chartLabel}
                scale={percentScale(locale)}
                dates={{ from: fmt(today), start: fmt(chartTimes.start), end: fmt(chartTimes.end) }}
              />
            )}
            {caption && <p className="text-sm">{caption}</p>}
            {gradual && (
              <p className="text-xs text-muted-foreground">
                <Link href={links.vesting} prefetch={false} className="font-medium text-primary hover:underline">
                  {s.schedule.calculator}
                </Link>
              </p>
            )}
            <p className="text-xs text-muted-foreground">{s.schedule.utc}</p>
          </Section>

          {/* 4. Withdrawal wallet */}
          <Section n={4} title={s.sections.owner} help={{ text: s.help.owner, example: s.help.ownerExample }}>
            <Field id="tl-owner" label={s.owner.label} hint={s.owner.hint} error={issueText("owner")}>
              <input
                id="tl-owner"
                value={owner}
                onChange={(e) => setOwnerText(e.target.value)}
                onBlur={() => touch("owner")}
                placeholder={s.token.placeholder}
                spellCheck={false}
                autoComplete="off"
                aria-describedby="tl-owner-error tl-owner-hint"
                className={cn(inputClass, "technical")}
              />
            </Field>
            {address && owner.toLowerCase() !== address.toLowerCase() && (
              <button
                type="button"
                onClick={() => setOwnerText(null)}
                className="w-fit text-sm font-medium text-primary hover:underline"
              >
                {s.owner.useMine}
              </button>
            )}
          </Section>
        </div>

        {/* Lock summary */}
        <aside aria-label={s.summary.title} className="flex flex-col gap-4 lg:sticky lg:top-20">
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-sm">
            <h2 className="text-base font-semibold">{s.summary.title}</h2>
            <dl>
              <KV label={s.summary.token}>
                {tokenInfo ? <bdi>{symbol || shortenId(tokenInfo.meta.token, 8, 6)}</bdi> : "—"}
              </KV>
              <KV label={s.summary.amount}>
                {amountText ? (
                  <span className="technical font-semibold">
                    {amountText} {symbol}
                  </span>
                ) : (
                  "—"
                )}
              </KV>
              <KV label={s.summary.unlocks}>
                {times && times.end > today
                  ? gradual
                    ? fill(s.summary.unlocksGradual, { start: fmt(times.start), end: fmt(times.end) })
                    : fill(s.summary.unlocksOnce, { date: fmt(times.end) })
                  : "—"}
              </KV>
              <KV label={s.summary.owner}>
                {ADDRESS.test(owner.trim()) ? (
                  <>
                    <span className="technical">{shortenId(owner.trim(), 8, 6)}</span>
                    {address && owner.trim().toLowerCase() === address.toLowerCase() ? ` ${s.summary.you}` : ""}
                  </>
                ) : (
                  "—"
                )}
              </KV>
              <KV label={s.summary.fee}>
                <strong className={chain.configured ? undefined : "font-normal text-muted-foreground"}>
                  {feeText}
                </strong>
              </KV>
              <KV label={s.summary.gas}>
                {result?.gasCost ? (
                  fill(s.summary.gasValue, { amount: coinAmount(result.gasCost, locale), symbol: chain.symbol })
                ) : (
                  <span className="text-muted-foreground">{s.summary.gasLater}</span>
                )}
              </KV>
            </dl>

            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">{s.summary.stepsTitle}</h3>
              <ol className="flex flex-col gap-2">
                <StepItem n={1} done={approveDone} active={busy === "approve" || busy === "approving"}>
                  {fill(s.summary.stepApprove, { symbol: symbol || s.summary.token })}
                  <span className="block text-xs text-muted-foreground">
                    {approveDone
                      ? s.summary.stepApproveDone
                      : fill(s.summary.stepApproveHint, { amount: amountText ? `${amountText} ${symbol}` : "—" })}
                  </span>
                </StepItem>
                <StepItem n={2} done={false} active={busy === "testing" || busy === "confirm" || busy === "pending"}>
                  {s.summary.stepLock}
                </StepItem>
              </ol>
            </div>

            {preview.status === "checking" && (
              <p role="status" className="flex items-center gap-2 text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {s.summary.checking}
              </p>
            )}
            {result && !problem && (
              <p role="status" className="flex items-center gap-2 rounded-lg bg-low/10 p-3 text-low">
                <Check aria-hidden="true" className="size-4 shrink-0" />
                {result.needsApproval ? s.summary.needsApproval : s.summary.ready}
              </p>
            )}
            {problem && (
              <div role="alert" className="flex flex-col gap-2 rounded-lg bg-critical/8 p-3">
                <span>{problem}</span>
                <button
                  type="button"
                  onClick={() => setRetry((n) => n + 1)}
                  className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
                >
                  {s.summary.retest}
                </button>
              </div>
            )}

            {!chain.configured || chain.paused ? (
              <>
                {/* No lock contract on this network (or locking paused): the button is shown, but stays off. */}
                <button
                  type="button"
                  disabled
                  data-testid="tl-lock"
                  className={cn(buttonVariants({ size: "xl" }), "font-bold")}
                >
                  {lockLabel}
                </button>
                <p className={chain.paused ? "text-high" : "text-muted-foreground"}>
                  {fill(chain.paused ? s.summary.paused : s.summary.notDeployed, { network: chain.name })}
                </p>
              </>
            ) : !address ? (
              <button
                type="button"
                onClick={openWallet}
                className={cn(buttonVariants({ size: "xl" }), "font-semibold")}
              >
                {s.summary.connect}
              </button>
            ) : (
              <button
                type="button"
                data-testid="tl-lock"
                disabled={submitted || Boolean(busy) || Boolean(problem) || preview.status === "checking"}
                onClick={() => void lock()}
                className={cn(buttonVariants({ size: "xl" }), "font-bold")}
              >
                {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                {busy
                  ? s.status[busy]
                  : onChain
                    ? lockLabel
                    : `${lockLabel} · ${fill(s.summary.onNetwork, { network: chain.name })}`}
              </button>
            )}
            {shown && (tokenIssue || issues.length > 0) && (
              <p role="alert" className="text-critical">
                {s.summary.fixForm}
              </p>
            )}
            {error && (
              <p role="alert" className="text-critical">
                {error}
              </p>
            )}
            {waitIssue && !busy && (
              <WaitNotice
                issue={waitIssue}
                strings={s.wait}
                explorer={chain.testnetExplorer ?? getChain(chain.key)?.explorer.url ?? null}
                onCheck={() => {
                  setWaitIssue(null);
                  setRetry((n) => n + 1);
                }}
              />
            )}
            {notice && (
              <p role="status">
                {notice}{" "}
                <Link href={links.mine} prefetch={false} className="font-medium text-primary hover:underline">
                  {s.summary.mine}
                </Link>
              </p>
            )}
            {passNote === "applied" && <p className="text-low">{s.summary.proApplied}</p>}
            {passNote === "failed" && <p className="text-high">{s.errors.passFailed}</p>}
            {passNote === "off" && (
              <p className="text-muted-foreground">{fill(s.errors.passOff, { network: chain.name })}</p>
            )}
            {passNote === "other-wallet" && <p className="text-muted-foreground">{s.summary.proOtherWallet}</p>}
            {proWei && !isPro && (
              <p className="text-muted-foreground">
                {fill(s.summary.pro, { amount: coinAmount(proWei, locale), symbol: chain.symbol })}{" "}
                <Link href={links.pro} className="font-medium text-primary hover:underline">
                  {s.summary.seePro}
                </Link>
              </p>
            )}
            <p className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              {s.summary.final}
            </p>
          </section>
        </aside>
      </div>
    </HelpProvider>
  );
}

/** A raw amount as plain digits for the input ("1234.5"), without grouping. */
function tokenAmountPlain(raw: bigint, decimals: number): string {
  if (decimals === 0) return String(raw);
  const base = 10n ** BigInt(decimals);
  const fraction = (raw % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${raw / base}.${fraction}` : String(raw / base);
}

function Section({
  n,
  title,
  help,
  children,
}: {
  n: number;
  title: string;
  help: { text: string; example: string };
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
        >
          {n}
        </span>
        <span>
          {title}
          <InfoTip id={`tl-help-${n}`} label={title} text={help.text} example={help.example} learn="lock" />
        </span>
      </h2>
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <p id={`${id}-error`} role="alert" className="text-sm text-critical empty:hidden">
        {error}
      </p>
    </div>
  );
}

function StepItem({ n, done, active, children }: { n: number; done: boolean; active: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
          done ? "border-low bg-low/10 text-low" : active ? "border-primary text-primary" : "border-border",
        )}
      >
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <span>{children}</span>
    </li>
  );
}

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-2.5 first:border-t-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}
