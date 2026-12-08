"use client";

import { Check, Loader2, Plus, Sparkles, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { formatEther } from "viem";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey, TokenKind } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import { usePlan } from "@/lib/plans/use-plan";
import {
  type FormField,
  type FormIssue,
  type TokenForm,
  cannotList,
  cleanWhole,
  emptyForm,
  exampleForm,
  ownerPowers,
  percentToBps,
  toCreateArgs,
  validateForm,
} from "@/lib/token-creator/form";
import { cn } from "@/lib/utils";
import type { CreateOrder, CreatePreview, CreateStep } from "@/wallets/types";
import { useWallet } from "@/wallets/wallet-root";
import { fill, inputClass } from "../shared/ui";
import type { CreateStrings, TrustStrings } from "./strings";
import { HelpProvider, InfoTip } from "./info-tip";
import { NetworkCards } from "./network-cards";
import { type NetworkHelpStrings, NetworkHelper } from "./network-helper";
import { coinToRaw } from "@/lib/token-creator/network-help";
import { focusField } from "@/lib/focus-field";
import type { HelpTexts, ScannerView } from "./strings";
import { type BuyerCheck, buyerChecks } from "@/lib/token-creator/buyers";

export interface KindState {
  /** A CRYPY factory is configured for this network and kind. */
  configured: boolean;
  /** The factory's fee in wei, as read on the server (null when not configured or not readable). */
  fee: string | null;
  paused: boolean;
}

export interface ChainOption {
  key: TcChainKey;
  name: string;
  /** Name inside the network picker (a test network is grouped and tagged, so "BNB Chain" is enough). */
  shortName: string;
  /** Logo key (/public/chains). */
  icon: string;
  testnet: boolean;
  symbol: string;
  evmChainId: number;
  kinds: Record<TokenKind, KindState>;
  /** Owner-approved fee in the coin ("0.1"), shown while the factory isn't deployed. */
  approved: Record<TokenKind, string>;
}

/** A main network CRYPY's contracts aren't on yet: listed as "Coming soon", never picked. */
export function chainSoon(c: Pick<ChainOption, "testnet" | "kinds">): boolean {
  return !c.testnet && !c.kinds.standard.configured && !c.kinds.tax.configured;
}

type Step = 1 | 2 | 3;

const STEP_FIELDS: Record<1 | 2, FormField[]> = {
  1: ["name", "symbol", "supply", "decimals"],
  2: ["cap", "recipient", "buyTax", "sellTax", "transferTax", "taxWallets", "maxTx", "maxWallet", "cooldown", "exempt"],
};

function randomSalt(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Ether-style amount for display: at most 6 decimals, no trailing zeros. */
function coin(wei: string | bigint): string {
  const s = formatEther(BigInt(wei));
  const [whole, fraction = ""] = s.split(".");
  const cut = fraction.slice(0, 6).replace(/0+$/, "");
  return cut ? `${whole}.${cut}` : whole;
}

export function CreateFlow({
  chains,
  strings: s,
  locale,
  links,
  audited,
  trustLine,
  sourceVerified,
  help,
  scanner,
  networkHelp,
  testnetBar = null,
}: {
  chains: ChainOption[];
  strings: CreateStrings;
  /** The "test networks have no value" note: shown only while a test network is picked. */
  testnetBar?: ReactNode;
  /** The helper under the network cards (wallet network, test coins, faucets). */
  networkHelp: NetworkHelpStrings;
  locale: string;
  links: { pro: string; doneBase: string; guide: string };
  help: HelpTexts;
  /** For "What buyers will see": the scanner's own words and the powers it finds in each template. */
  scanner: ScannerView;
  /** A real audit report is configured (TOKEN_CREATOR_AUDITS): only then may the page say "audited". */
  audited: boolean;
  trustLine: TrustStrings["compact"];
  /** Sourcify has answered that the templates' code is verified: only then the "verified source code" line. */
  sourceVerified: boolean;
}) {
  const router = useRouter();
  const wallet = useWallet();
  const plan = usePlan();
  const [step, setStep] = useState<Step>(1);
  // The first network CRYPY's contracts are on (test networks while the main ones are coming).
  const [form, setForm] = useState<TokenForm>(() =>
    emptyForm((chains.find((c) => !chainSoon(c)) ?? chains[0])?.key ?? "bsc"),
  );
  const [shown, setShown] = useState<Record<1 | 2, boolean>>({ 1: false, 2: false });
  const [salt] = useState(randomSalt);
  const [exampleNote, setExampleNote] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const chain = chains.find((c) => c.key === form.chain) ?? chains[0]!;
  const kindState = chain.kinds[form.kind];
  const address = wallet.state.status === "connected" ? wallet.state.address : undefined;
  const issues = useMemo(() => validateForm(form, address), [form, address]);
  const issueFor = (field: FormField, onStep: 1 | 2): FormIssue | undefined =>
    shown[onStep] ? issues.find((i) => i.field === field) : undefined;
  const set = <K extends keyof TokenForm>(key: K, value: TokenForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const go = (next: Step) => {
    if (next > step && step !== 3) {
      const blocking = issues.filter((i) => STEP_FIELDS[step as 1 | 2].includes(i.field));
      if (blocking.length > 0) {
        setShown((v) => ({ ...v, [step]: true }));
        focusField(`tc-${blocking[0]!.field}`);
        return;
      }
    }
    setStep(next);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const errorText = (issue?: FormIssue) => (issue ? s.errors[issue.code] : "");
  const isPro = plan.loaded && plan.tier === "pro";
  const feeWei = kindState.fee;
  const proWei = feeWei ? String(BigInt(feeWei) / 2n) : null;

  // "Load example": fills the form only (never sends anything). The tax example leaves the tax wallet empty on purpose.
  const loadExample = (kind: TokenKind) => {
    setForm((old) => exampleForm(old.chain, kind));
    setShown({ 1: false, 2: false });
    setExampleNote(kind === "tax" ? s.example.taxLoaded : s.example.loaded);
  };

  const networkHelper = (
    <NetworkHelper
      chain={{
        key: chain.key,
        name: chain.name,
        evmChainId: chain.evmChainId,
        symbol: chain.symbol,
        testnet: chain.testnet,
      }}
      need={feeWei ? BigInt(feeWei) : coinToRaw(chain.approved[form.kind], 18)}
      action="create"
      strings={networkHelp}
      locale={locale}
    />
  );

  return (
    <HelpProvider
      strings={{ moreInfo: s.details.moreInfo, example: help.example, learnMore: help.learnMore, guide: links.guide }}
    >
      <div className="flex flex-col gap-6">
        {chain.testnet && testnetBar}
        <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <ol aria-label={s.steps.label} className="flex items-center gap-2">
              {([1, 2, 3] as const).map((n) => {
                const label = n === 1 ? s.steps.details : n === 2 ? s.steps.features : s.steps.review;
                const done = n < step;
                return (
                  <li
                    key={n}
                    aria-current={n === step ? "step" : undefined}
                    className={cn("flex items-center gap-2", n < 3 && "flex-1")}
                  >
                    <button
                      type="button"
                      disabled={n > step}
                      onClick={() => go(n)}
                      className={cn(
                        "flex min-h-11 items-center gap-2 text-sm",
                        n === step ? "font-semibold" : "text-muted-foreground",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                          n === step
                            ? "bg-primary text-primary-foreground"
                            : done
                              ? "bg-low/15 text-low"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {done ? <Check className="size-4" /> : n}
                      </span>
                      <span className={cn(n !== step && "sr-only sm:not-sr-only")}>{label}</span>
                    </button>
                    {n < 3 && <span aria-hidden="true" className="flex-1 border-t border-border" />}
                  </li>
                );
              })}
            </ol>
            <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
              {fill(s.steps.stepOf, { n: step })}:{" "}
              {step === 1 ? s.steps.details : step === 2 ? s.steps.features : s.steps.review}
            </h2>

            {step !== 3 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/8 p-4 text-sm">
                <p className="min-w-0 grow basis-64">
                  <strong>{s.example.title}</strong> <span className="text-muted-foreground">{s.example.text}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => loadExample("standard")}
                    className={cn(buttonVariants({ variant: "outline", size: "md" }), "font-semibold")}
                  >
                    <Sparkles aria-hidden="true" />
                    {s.example.load}
                  </button>
                  <button
                    type="button"
                    onClick={() => loadExample("tax")}
                    className={buttonVariants({ variant: "ghost", size: "md" })}
                  >
                    {s.example.loadTax}
                  </button>
                </div>
                <p role="status" className="w-full text-low empty:hidden">
                  {exampleNote}
                </p>
                <p className="w-full text-muted-foreground">
                  {help.guideText}{" "}
                  <Link href={links.guide} prefetch={false} className="font-medium text-primary hover:underline">
                    {help.guide}
                  </Link>
                </p>
              </div>
            )}

            {step === 1 && (
              <DetailsStep
                s={s}
                form={form}
                chains={chains}
                set={set}
                locale={locale}
                issueFor={(f) => errorText(issueFor(f, 1))}
                helper={networkHelper}
              />
            )}
            {step === 2 && (
              <FeaturesStep
                s={s}
                form={form}
                chain={chain}
                setForm={setForm}
                set={set}
                issueFor={(f) => errorText(issueFor(f, 2))}
              />
            )}
            {/* Step 3: the wallet's network again (a wallet on another network gets a switch button). */}
            {step === 3 && networkHelper}
            {step === 3 && (
              <ReviewStep
                s={s}
                form={form}
                chain={chain}
                salt={salt}
                locale={locale}
                isPro={isPro}
                proAddress={plan.address}
                issues={issues}
                onEdit={(n) => go(n)}
                onDone={(chainKey, hash) => router.push(`${links.doneBase}/${chainKey}/${hash}`)}
                trustLine={trustLine}
                sourceVerified={sourceVerified}
                scanner={scanner}
              />
            )}

            {step !== 3 && (
              <div className="flex flex-wrap justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => go((step - 1) as Step)}
                    className={buttonVariants({ variant: "outline", size: "md" })}
                  >
                    {s.nav.back}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => go((step + 1) as Step)}
                  className={cn(buttonVariants({ size: "md" }), "font-semibold")}
                >
                  {step === 2 ? s.nav.toReview : s.nav.toFeatures}
                </button>
              </div>
            )}
          </div>

          <aside aria-label={s.preview.title} className="flex flex-col gap-4 lg:sticky lg:top-20">
            <PreviewCard s={s} form={form} chain={chain} locale={locale}>
              {step !== 3 && (
                <div className="flex flex-col gap-2 border-t border-border pt-3">
                  <h4 className="sr-only">{s.cost.title}</h4>
                  <Row label={s.cost.fee}>
                    {!kindState.configured ? (
                      <span className="text-muted-foreground">
                        {fill(s.cost.feeValue, { amount: chain.approved[form.kind], symbol: chain.symbol })}
                      </span>
                    ) : feeWei ? (
                      <strong>{fill(s.cost.feeValue, { amount: coin(feeWei), symbol: chain.symbol })}</strong>
                    ) : (
                      <span className="text-muted-foreground">{s.cost.feeUnknown}</span>
                    )}
                  </Row>
                  <Row label={s.cost.gas}>
                    <span className="text-muted-foreground">{s.cost.gasLater}</span>
                  </Row>
                  {!kindState.configured && (
                    <p className="text-muted-foreground">{fill(s.cost.notDeployed, { network: chain.name })}</p>
                  )}
                  {kindState.paused && <p className="text-high">{fill(s.cost.paused, { network: chain.name })}</p>}
                  {proWei && !isPro && (
                    <p className="text-muted-foreground">
                      {fill(s.cost.pro, { amount: coin(proWei), symbol: chain.symbol })}{" "}
                      <Link href={links.pro} className="font-medium text-primary hover:underline">
                        {s.cost.seePro}
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </PreviewCard>
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
              <h3 className="font-semibold">{s.how.title}</h3>
              <ol className="flex flex-col gap-2.5">
                {[s.how.s1, audited ? s.how.s2Audited : s.how.s2, s.how.s3].map((line, i) => (
                  <li key={line} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary"
                    >
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{line}</span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </div>
    </HelpProvider>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span>{label}</span>
      <span className="text-end">{children}</span>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  info,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Longer explanation behind a "?" button. */
  info?: { text: string; example?: string; learn?: string };
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="text-sm font-medium">
        <label htmlFor={id}>{label}</label>
        {info && <InfoTip id={id} label={label} text={info.text} example={info.example} learn={info.learn} />}
      </div>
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

const describedBy = (id: string, hint?: boolean) => `${id}-error${hint ? ` ${id}-hint` : ""}`;

function DetailsStep({
  s,
  form,
  chains,
  set,
  locale,
  issueFor,
  helper,
}: {
  s: CreateStrings;
  form: TokenForm;
  chains: ChainOption[];
  helper: ReactNode;
  set: <K extends keyof TokenForm>(key: K, value: TokenForm[K]) => void;
  locale: string;
  issueFor: (field: FormField) => string;
}) {
  const supply = cleanWhole(form.supply);
  const reading =
    supply && BigInt(supply) > 0n && BigInt(supply) <= 10n ** 15n
      ? fill(s.details.supplyReading, {
          words: new Intl.NumberFormat(locale, { notation: "compact", compactDisplay: "long" }).format(Number(supply)),
        })
      : "";
  const d = s.details;
  const info = (text: string, example?: string, learn = "basics") => ({ text, example, learn });
  return (
    <div className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <NetworkCards
        name="tc-chain"
        legend={
          <>
            {d.network}
            <InfoTip
              id="tc-network"
              label={d.network}
              text={d.networkInfo}
              example={d.examples.network}
              learn="before"
            />
            <span className="block text-xs font-normal text-muted-foreground">{d.networkHint}</span>
          </>
        }
        options={chains.map((c) => ({
          key: c.key,
          label: c.shortName,
          icon: c.icon,
          testnet: c.testnet,
          soon: chainSoon(c),
        }))}
        value={form.chain}
        onChange={(key) => set("chain", key as TcChainKey)}
        titles={{ mainnets: d.mainnets, testnets: d.testnets, testnetTag: d.testnetTag, soonTag: d.soonTag }}
      />
      {helper}
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="min-w-0 flex-1">
          <Field
            id="tc-name"
            label={d.name}
            hint={d.nameHint}
            error={issueFor("name")}
            info={info(d.nameInfo, d.examples.name)}
          >
            <input
              id="tc-name"
              value={form.name}
              maxLength={60}
              autoComplete="off"
              aria-invalid={Boolean(issueFor("name")) || undefined}
              aria-describedby={describedBy("tc-name", true)}
              onChange={(e) => set("name", e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="sm:w-48">
          <Field
            id="tc-symbol"
            label={d.symbol}
            hint={d.symbolHint}
            error={issueFor("symbol")}
            info={info(d.symbolInfo, d.examples.symbol)}
          >
            <input
              id="tc-symbol"
              value={form.symbol}
              maxLength={16}
              autoComplete="off"
              dir="ltr"
              aria-invalid={Boolean(issueFor("symbol")) || undefined}
              aria-describedby={describedBy("tc-symbol", true)}
              onChange={(e) => set("symbol", e.target.value.toUpperCase())}
              className={cn(inputClass, "technical")}
            />
          </Field>
        </div>
      </div>
      <Field
        id="tc-supply"
        label={d.supply}
        hint={d.supplyNote}
        error={issueFor("supply")}
        info={info(d.supplyInfo, d.examples.supply)}
      >
        <div className="relative">
          <input
            id="tc-supply"
            value={form.supply}
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            aria-invalid={Boolean(issueFor("supply")) || undefined}
            aria-describedby={`${describedBy("tc-supply", true)} tc-supply-reading`}
            onChange={(e) => set("supply", e.target.value)}
            className={cn(inputClass, "technical h-14 pe-24 text-xl font-semibold")}
          />
          {form.symbol && (
            <span
              aria-hidden="true"
              className="technical pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 font-semibold text-muted-foreground"
            >
              {form.symbol}
            </span>
          )}
        </div>
        <p id="tc-supply-reading" aria-live="polite" className="text-sm font-medium text-low empty:hidden">
          {reading}
        </p>
      </Field>
      <details className="rounded-xl border border-border px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">
          {d.advanced}{" "}
          <span className="font-normal text-muted-foreground">
            · {fill(d.advancedSummary, { decimals: form.decimals })}
          </span>
        </summary>
        <div className="mt-3">
          <Field
            id="tc-decimals"
            label={d.decimals}
            hint={d.decimalsHint}
            error={issueFor("decimals")}
            info={info(d.decimalsInfo, d.examples.decimals)}
          >
            <select
              id="tc-decimals"
              value={form.decimals}
              aria-describedby={describedBy("tc-decimals", true)}
              onChange={(e) => set("decimals", Number(e.target.value))}
              className={cn(inputClass, "technical")}
            >
              {Array.from({ length: 13 }, (_, i) => 18 - i).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </details>
    </div>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full transition-colors",
        checked ? "bg-primary" : "bg-muted-foreground/30",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-0.5 size-5 rounded-full bg-white transition-all",
          checked ? "start-[1.125rem]" : "start-0.5",
        )}
      />
    </button>
  );
}

interface Help {
  id: string;
  label: string;
  text: string;
  example?: string;
  learn?: string;
}

const tip = (h: Help) => <InfoTip id={h.id} label={h.label} text={h.text} example={h.example} learn={h.learn} />;

/** A gentle note next to a choice buyers often see as risky: it informs, it never blocks. */
function Warn({ text }: { text: string | null | false }) {
  if (!text) return null;
  return (
    <p role="note" className="flex w-full gap-2 rounded-lg border border-high/40 bg-high/8 p-3 text-xs">
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-high" />
      {text}
    </p>
  );
}

function OptionRow({
  title,
  hint,
  help,
  warn,
  children,
}: {
  title: ReactNode;
  hint?: string;
  help?: Help;
  warn?: string | null | false;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border py-4 first:border-t-0 first:pt-0">
      <div className="flex min-w-48 flex-1 flex-col gap-0.5">
        <span className="font-medium">
          {title}
          {help && tip(help)}
        </span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
      <Warn text={warn ?? null} />
    </div>
  );
}

function PercentInput({
  id,
  value,
  onChange,
  invalid,
  label,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  label?: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <input
        id={id}
        value={value}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-error`}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass, "technical w-24 px-3 py-2 text-end")}
      />
      <span aria-hidden="true">%</span>
    </span>
  );
}

function AddressList({
  idBase,
  values,
  onChange,
  max,
  labels,
  shares,
  onShares,
}: {
  idBase: string;
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  labels: { wallet: string; share?: string; add: string; remove: string };
  shares?: string[];
  onShares?: (v: string[]) => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      {values.map((v, i) => (
        <div key={i} className="flex gap-2">
          <input
            id={i === 0 ? idBase : undefined}
            value={v}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            placeholder="0x…"
            aria-label={fill(labels.wallet, { n: i + 1 })}
            onChange={(e) => onChange(values.map((x, j) => (j === i ? e.target.value.trim() : x)))}
            className={cn(inputClass, "technical min-w-0 flex-1 px-3 py-2 text-sm")}
          />
          {shares && onShares && labels.share && (
            <input
              value={shares[i] ?? ""}
              dir="ltr"
              inputMode="decimal"
              aria-label={fill(labels.share, { n: i + 1 })}
              onChange={(e) => onShares(shares.map((x, j) => (j === i ? e.target.value : x)))}
              className={cn(inputClass, "technical w-24 px-3 py-2 text-end text-sm")}
            />
          )}
          <button
            type="button"
            aria-label={fill(labels.remove, { n: i + 1 })}
            onClick={() => {
              onChange(values.filter((_, j) => j !== i));
              if (shares && onShares) onShares(shares.filter((_, j) => j !== i));
            }}
            className={buttonVariants({ variant: "ghost", size: "icon-md" })}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      ))}
      {values.length < max && (
        <button
          type="button"
          onClick={() => {
            onChange([...values, ""]);
            if (shares && onShares) onShares([...shares, ""]);
          }}
          className="flex h-10 items-center gap-1 self-start text-sm font-semibold text-primary"
        >
          <Plus aria-hidden="true" className="size-4" />
          {labels.add}
        </button>
      )}
    </div>
  );
}

function FeaturesStep({
  s,
  form,
  chain,
  setForm,
  set,
  issueFor,
}: {
  s: CreateStrings;
  form: TokenForm;
  chain: ChainOption;
  setForm: (f: (old: TokenForm) => TokenForm) => void;
  set: <K extends keyof TokenForm>(key: K, value: TokenForm[K]) => void;
  issueFor: (field: FormField) => string;
}) {
  const f = s.features;
  const help = (key: keyof typeof f.info, label: string, learn: string): Help => ({
    id: `tc-help-${key}`,
    label,
    text: f.info[key],
    example: (f.examples as Record<string, string | undefined>)[key],
    learn,
  });
  const num = (v: string) => Number(v.replace(",", "."));
  const highTax = num(form.buyTax) > 5 || num(form.sellTax) > 5;
  const tightLimits =
    (form.maxTx.trim() !== "" && num(form.maxTx) < 1) || (form.maxWallet.trim() !== "" && num(form.maxWallet) < 2);
  const feeOf = (kind: TokenKind) => {
    const k = chain.kinds[kind];
    return fill(s.cost.feeValue, { amount: k.fee ? coin(k.fee) : chain.approved[kind], symbol: chain.symbol });
  };
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="rounded-2xl border border-border bg-card p-5">
        <legend className="sr-only">{f.type}</legend>
        <div className="mb-3 font-semibold">
          <span aria-hidden="true">{f.type}</span>
          {tip(help("type", f.type, "taxes"))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["standard", "tax"] as const).map((kind) => (
            <label
              key={kind}
              className={cn(
                "flex cursor-pointer flex-col gap-1.5 rounded-xl border p-4",
                form.kind === kind ? "border-2 border-primary bg-primary/8" : "border-border",
              )}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="tc-kind"
                  checked={form.kind === kind}
                  onChange={() => set("kind", kind)}
                  className="size-4"
                />
                <strong>{kind === "standard" ? f.standard : f.tax}</strong>
              </span>
              <span className="text-xs text-muted-foreground">{kind === "standard" ? f.standardHint : f.taxHint}</span>
              <span className="text-sm font-semibold">{feeOf(kind)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h3 className="mb-3 font-semibold">{f.supplyTitle}</h3>
        <OptionRow
          title={f.supplyType}
          hint={f.supplyTypeHint}
          help={help("supplyType", f.supplyType, "supply")}
          warn={form.supplyType === "capped" && f.warn.capped}
        >
          <div role="radiogroup" aria-label={f.supplyType} className="flex flex-wrap gap-4">
            {(["fixed", "capped"] as const).map((t) => (
              <label key={t} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="tc-supply-type"
                  checked={form.supplyType === t}
                  onChange={() =>
                    setForm((old) => ({ ...old, supplyType: t, owner: t === "capped" ? "me" : old.owner }))
                  }
                  className="size-4"
                />
                {t === "fixed" ? f.fixed : f.capped}
              </label>
            ))}
          </div>
        </OptionRow>
        {form.supplyType === "capped" && (
          <div className="pb-4">
            <Field
              id="tc-cap"
              label={f.cap}
              hint={f.capHint}
              error={issueFor("cap")}
              info={{ text: f.info.cap, example: f.examples.cap, learn: "supply" }}
            >
              <input
                id="tc-cap"
                value={form.cap}
                inputMode="numeric"
                dir="ltr"
                autoComplete="off"
                aria-invalid={Boolean(issueFor("cap")) || undefined}
                aria-describedby={describedBy("tc-cap", true)}
                onChange={(e) => set("cap", e.target.value)}
                className={cn(inputClass, "technical")}
              />
            </Field>
          </div>
        )}
        <OptionRow
          title={<label htmlFor="tc-burn">{f.burn}</label>}
          hint={f.burnHint}
          help={help("burn", f.burn, "supply")}
        >
          <Toggle id="tc-burn" checked={form.burnable} onChange={(v) => set("burnable", v)} label={f.burn} />
        </OptionRow>
        <OptionRow
          title={<label htmlFor="tc-owner">{f.owner}</label>}
          hint={f.ownerHint}
          help={help("owner", f.owner, "owner")}
          warn={form.owner === "me" && f.warn.ownerKept}
        >
          <select
            id="tc-owner"
            value={form.owner}
            onChange={(e) => set("owner", e.target.value as "me" | "none")}
            className={cn(inputClass, "w-fit px-3 py-2")}
          >
            <option value="me">{f.ownerMe}</option>
            <option value="none" disabled={form.supplyType === "capped"}>
              {f.ownerNone}
            </option>
          </select>
        </OptionRow>
        <div className="border-t border-border pt-4">
          <Field
            id="tc-recipient"
            label={f.recipient}
            hint={f.recipientHint}
            error={issueFor("recipient")}
            info={{ text: f.info.recipient, learn: "basics" }}
          >
            <input
              id="tc-recipient"
              value={form.recipient}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              placeholder="0x…"
              aria-invalid={Boolean(issueFor("recipient")) || undefined}
              aria-describedby={describedBy("tc-recipient", true)}
              onChange={(e) => set("recipient", e.target.value.trim())}
              className={cn(inputClass, "technical")}
            />
          </Field>
        </div>
      </section>

      {form.kind === "tax" && (
        <>
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-semibold">{f.taxesTitle}</h3>
            <p className="mb-3 text-xs text-muted-foreground">{f.taxesHint}</p>
            <Warn text={highTax && f.warn.highTax} />
            {(
              [
                ["buyTax", f.buyTax, f.limitBuy],
                ["sellTax", f.sellTax, f.limitSell],
                ["transferTax", f.transferTax, f.limitTransfer],
              ] as const
            ).map(([key, label, limit]) => (
              <OptionRow
                key={key}
                title={<label htmlFor={`tc-${key}`}>{label}</label>}
                hint={limit}
                help={help(key, label, "taxes")}
                warn={key === "transferTax" && num(form.transferTax) > 0 && f.warn.transferTax}
              >
                <div className="flex flex-col items-end">
                  <PercentInput
                    id={`tc-${key}`}
                    value={form[key]}
                    onChange={(v) => set(key, v)}
                    invalid={Boolean(issueFor(key))}
                  />
                  <p id={`tc-${key}-error`} role="alert" className="text-sm text-critical empty:hidden">
                    {issueFor(key)}
                  </p>
                </div>
              </OptionRow>
            ))}
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <span className="font-medium">
                {f.taxWallets}
                {tip(help("taxWallets", f.taxWallets, "taxes"))}
              </span>
              <span className="text-xs text-muted-foreground">{f.taxWalletsHint}</span>
              <AddressList
                idBase="tc-taxWallets"
                values={form.taxWallets.map((w) => w.address)}
                shares={form.taxWallets.map((w) => w.share)}
                max={3}
                labels={{ wallet: f.wallet, share: f.share, add: f.addWallet, remove: f.removeWallet }}
                onChange={(list) =>
                  setForm((old) => ({
                    ...old,
                    taxWallets: list.map((address, i) => ({ address, share: old.taxWallets[i]?.share ?? "" })),
                  }))
                }
                onShares={(list) =>
                  setForm((old) => ({
                    ...old,
                    taxWallets: list.map((share, i) => ({ address: old.taxWallets[i]?.address ?? "", share })),
                  }))
                }
              />
              <p id="tc-taxWallets-error" role="alert" className="text-sm text-critical empty:hidden">
                {issueFor("taxWallets")}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-semibold">{f.limitsTitle}</h3>
            <p className="mb-3 text-xs text-muted-foreground">{f.limitsHint}</p>
            <Warn text={tightLimits && f.warn.tightLimits} />
            {(
              [
                ["maxTx", f.maxTx, f.maxTxHint],
                ["maxWallet", f.maxWallet, f.maxWalletHint],
              ] as const
            ).map(([key, label, hint]) => (
              <OptionRow
                key={key}
                title={<label htmlFor={`tc-${key}`}>{label}</label>}
                hint={hint}
                help={help(key, label, "limits")}
              >
                <div className="flex flex-col items-end">
                  <PercentInput
                    id={`tc-${key}`}
                    value={form[key]}
                    onChange={(v) => set(key, v)}
                    invalid={Boolean(issueFor(key))}
                  />
                  <p id={`tc-${key}-error`} role="alert" className="text-sm text-critical empty:hidden">
                    {issueFor(key)}
                  </p>
                </div>
              </OptionRow>
            ))}
            <OptionRow
              title={<label htmlFor="tc-cooldown">{f.cooldown}</label>}
              hint={f.cooldownHint}
              help={help("cooldown", f.cooldown, "limits")}
            >
              <div className="flex flex-col items-end">
                <span className="flex items-center gap-2">
                  <input
                    id="tc-cooldown"
                    value={form.cooldown}
                    inputMode="numeric"
                    dir="ltr"
                    autoComplete="off"
                    aria-invalid={Boolean(issueFor("cooldown")) || undefined}
                    aria-describedby="tc-cooldown-error"
                    onChange={(e) => set("cooldown", e.target.value)}
                    className={cn(inputClass, "technical w-24 px-3 py-2 text-end")}
                  />
                  <span>{f.seconds}</span>
                </span>
                <p id="tc-cooldown-error" role="alert" className="text-sm text-critical empty:hidden">
                  {issueFor("cooldown")}
                </p>
              </div>
            </OptionRow>
            <OptionRow
              title={f.tradingTitle}
              hint={form.owner === "none" ? f.tradingNoOwner : f.tradingText}
              help={help("trading", f.tradingTitle, "limits")}
            >
              <span className="text-sm font-medium">{form.owner === "none" ? f.tradingOpen : f.tradingClosed}</span>
            </OptionRow>
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <span className="font-medium">
                {f.exempt}
                {tip(help("exempt", f.exempt, "taxes"))}
              </span>
              <span className="text-xs text-muted-foreground">{f.exemptHint}</span>
              <AddressList
                idBase="tc-exempt"
                values={form.exempt}
                max={form.owner === "me" ? 9 : 10}
                labels={{ wallet: f.exemptWallet, add: f.addExempt, remove: f.removeExempt }}
                onChange={(list) => set("exempt", list)}
              />
              <p role="alert" className="text-sm text-critical empty:hidden">
                {issueFor("exempt")}
              </p>
            </div>
          </section>
        </>
      )}

      <div role="note" className="flex gap-3 rounded-xl border border-border bg-card p-4 text-sm">
        <span aria-hidden="true" className="font-bold text-high">
          !
        </span>
        <span>
          <strong>{f.notAvailableTitle}</strong> {f.notAvailable}
        </span>
      </div>
    </div>
  );
}

function PreviewCard({
  s,
  form,
  chain,
  locale,
  children,
}: {
  s: CreateStrings;
  form: TokenForm;
  chain: ChainOption;
  locale: string;
  /** Cost rows, under the token summary. */
  children?: ReactNode;
}) {
  const p = s.preview;
  const supply = cleanWhole(form.supply);
  const nf = new Intl.NumberFormat(locale);
  const powers = ownerPowers(form);
  const cannot = cannotList(form);
  const pct = (v: string) => {
    const bps = percentToBps(v);
    return bps === null ? "?" : nf.format(bps / 100);
  };
  const supplyType =
    form.supplyType === "fixed"
      ? p.fixed
      : fill(p.capped, { cap: cleanWhole(form.cap) ? nf.format(Number(cleanWhole(form.cap))) : "?" });
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-sm">
      <h3 className="text-sm font-medium text-muted-foreground">{p.title}</h3>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/12 text-base font-bold text-primary"
        >
          {(form.symbol || form.name || "?").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">
            <bdi>{form.name || p.placeholderName}</bdi>{" "}
            <span className="technical font-medium text-muted-foreground">{form.symbol}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {fill(p.supplyLine, {
              supply: supply ? nf.format(Number(supply)) : "?",
              symbol: form.symbol || "",
              supplyType,
              network: chain.name,
            })}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <strong className="text-xs">
          {powers.length ? fill(p.ownerPowers, { count: powers.length }) : p.noOwnerTitle}
        </strong>
        <span className="text-xs text-muted-foreground">
          {powers.length ? powers.map((k) => p.powers[k]).join(" · ") : p.noOwner}
        </span>
      </div>
      {form.kind === "tax" && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                [p.buy, form.buyTax],
                [p.sell, form.sellTax],
                [p.transfer, form.transferTax],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted p-2">
                <div className="text-xs text-muted-foreground">{label}</div>
                <strong className="technical">{pct(value)}%</strong>
              </div>
            ))}
          </div>
          <span className="text-xs text-low">{p.oneWay}</span>
        </>
      )}
      <div className="flex flex-col gap-2 rounded-xl border border-low/40 bg-low/8 p-3">
        <strong className="text-xs">{p.cannotTitle}</strong>
        <ul className="grid gap-x-3 gap-y-1.5 text-xs grid-cols-2">
          {cannot.map((k) => (
            <li key={k} className="flex items-start gap-1.5">
              <Check aria-hidden="true" className="mt-px size-4 shrink-0 text-low" />
              {p.cannot[k]}
            </li>
          ))}
        </ul>
      </div>
      {children}
      <p className="text-xs text-muted-foreground">{p.verifiedNote}</p>
    </section>
  );
}

type PreviewState = { status: "idle" } | { status: "testing" } | { status: "done"; result: CreatePreview };

function ReviewStep({
  s,
  form,
  chain,
  salt,
  locale,
  isPro,
  proAddress,
  issues,
  onEdit,
  onDone,
  trustLine,
  sourceVerified,
  scanner,
}: {
  s: CreateStrings;
  form: TokenForm;
  chain: ChainOption;
  salt: `0x${string}`;
  locale: string;
  isPro: boolean;
  proAddress: string | null;
  issues: FormIssue[];
  onEdit: (step: Step) => void;
  onDone: (chain: string, hash: string) => void;
  trustLine: TrustStrings["compact"];
  sourceVerified: boolean;
  scanner: ScannerView;
}) {
  const r = s.review;
  const { state, openWallet, actions } = useWallet();
  const kindState = chain.kinds[form.kind];
  const address = state.status === "connected" ? state.address : undefined;
  const onChain = state.status === "connected" && state.chainId === chain.evmChainId;
  const [preview, setPreview] = useState<PreviewState>({ status: "idle" });
  const [order, setOrder] = useState<CreateOrder | null>(null);
  const [passNote, setPassNote] = useState<"applied" | "failed" | "off" | "other-wallet" | null>(null);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState<CreateStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentHash, setSentHash] = useState<string | null>(null);
  // Set once the creation was sent: the button stays off while the result page loads, so a second click can't send a
  // second creation (it would revert on the same salt, but still cost gas).
  const [submitted, setSubmitted] = useState(false);
  const nf = new Intl.NumberFormat(locale);
  const valid = issues.length === 0;
  const canTest = valid && kindState.configured && Boolean(kindState.fee) && !kindState.paused && Boolean(address);

  const reasonText = (reason: string | null | undefined) =>
    reason && reason in s.errors.reasons
      ? s.errors.reasons[reason as keyof typeof s.errors.reasons]
      : s.errors.reasons.unknown;

  async function runTest() {
    if (!actions || !address || !kindState.fee) return;
    setPreview({ status: "testing" });
    setError(null);
    let pass: CreateOrder["pass"] = null;
    setPassNote(null);
    if (isPro) {
      if (proAddress && proAddress.toLowerCase() === address.toLowerCase()) {
        try {
          const response = await fetch("/api/v1/token-creator/pass", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chain: chain.key, kind: form.kind, wallet: address }),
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
    let next: CreateOrder;
    try {
      next = {
        chainId: chain.evmChainId,
        creator: address,
        args: toCreateArgs(form, address),
        salt,
        fee: kindState.fee,
        pass,
      };
    } catch {
      setPreview({
        status: "done",
        result: { tested: false, token: null, fee: null, gasCost: null, reason: "invalid-order" },
      });
      return;
    }
    setOrder(next);
    const result = await actions.previewCreateToken(next);
    setPreview({ status: "done", result });
  }

  // Test automatically once the wallet is connected (and again when it changes, or when the plan arrives: a Pro
  // discount needs its pass in the order before the wallet is asked).
  const testKey = `${address ?? ""}|${chain.key}|${form.kind}|${actions ? 1 : 0}|${isPro ? 1 : 0}|${proAddress ?? ""}`;
  const lastKey = useRef("");
  useEffect(() => {
    if (!canTest || !actions || lastKey.current === testKey) return;
    lastKey.current = testKey;
    void runTest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testKey, canTest, actions]);

  async function create() {
    if (!actions || !order || submitted) return;
    setError(null);
    setBusy("checking");
    const outcome = await actions.createToken(order, setBusy);
    if (outcome.status === "created" || outcome.status === "sent") setSubmitted(true);
    setBusy(null);
    if (outcome.status === "created" || outcome.status === "sent") {
      setSentHash(outcome.hash);
      onDone(chain.key, outcome.hash);
      return;
    }
    if (outcome.status === "rejected") setError(s.errors.rejected);
    else if (outcome.status === "insufficient-funds")
      setError(fill(s.errors.insufficientFunds, { symbol: chain.symbol }));
    else if (outcome.status === "wrong-account") setError(s.errors.wrongAccount);
    else if (outcome.status === "wrong-network") setError(fill(s.errors.wrongNetwork, { network: chain.name }));
    else if (outcome.status === "test-failed") setError(fill(r.testFailed, { reason: reasonText(outcome.reason) }));
    else if (outcome.status === "reverted") setError(s.errors.reverted);
    else if (outcome.reason === "unseen") {
      // A transaction from this wallet went through but its answer never came: no second token.
      setSubmitted(true);
      setError(s.errors.unseen);
    } else if (outcome.reason === "slow") setError(s.errors.noAnswer);
    else setError(s.errors.failed);
    if (outcome.hash) setSentHash(outcome.hash);
    lastKey.current = "";
  }

  const result = preview.status === "done" ? preview.result : null;
  const fee = order ? (order.pass ? order.pass.fee : order.fee) : kindState.fee;
  const total = fee && result?.gasCost ? BigInt(fee) + BigInt(result.gasCost) : null;
  const ready = Boolean(result?.tested) && ticked && !busy && !submitted && Boolean(actions);
  const powers = ownerPowers(form);
  const pctText = (v: string) => `${nf.format((percentToBps(v) ?? 0) / 100)}%`;
  const limitText = (v: string) => (v.trim() === "" ? r.noLimit : pctText(v));
  const supply = cleanWhole(form.supply) ?? "0";
  const recipient = form.recipient.trim() || address || "";

  return (
    <div className="flex flex-col gap-5">
      {!valid && (
        <p role="alert" className="rounded-xl border border-critical/50 bg-critical/8 p-4 text-sm">
          {s.errors.fixForm}
        </p>
      )}
      <section className="rounded-2xl border border-border bg-card p-5 text-sm">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-base font-semibold">{r.tokenTitle}</h3>
          <button type="button" onClick={() => onEdit(1)} className="font-medium text-primary hover:underline">
            {r.edit}
          </button>
        </div>
        <dl>
          <KV label={r.network}>{chain.name}</KV>
          <KV label={r.nameSymbol}>
            <bdi>{form.name}</bdi> (<span className="technical">{form.symbol}</span>)
          </KV>
          <KV label={r.supply} help={{ id: "tc-r-supply", label: r.supply, text: r.info.supply, learn: "supply" }}>
            <span className="technical">{nf.format(Number(supply))}</span>{" "}
            {form.supplyType === "fixed"
              ? r.fixed
              : fill(r.cappedAt, { cap: nf.format(Number(cleanWhole(form.cap) ?? 0)) })}
          </KV>
          <KV label={r.decimals}>
            <span className="technical">{form.decimals}</span>
          </KV>
          <KV label={r.recipient}>
            <span className="technical">{recipient ? shortenId(recipient, 10, 8) : r.connectedWallet}</span>
            {recipient && address && recipient.toLowerCase() === address.toLowerCase() ? ` ${r.you}` : ""}
          </KV>
          <KV label={r.type}>
            {form.kind === "tax" ? r.typeTax : r.typeStandard} · {form.burnable ? r.burnable : r.notBurnable}
          </KV>
        </dl>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 text-sm">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-base font-semibold">{r.powersTitle}</h3>
          <button type="button" onClick={() => onEdit(2)} className="font-medium text-primary hover:underline">
            {r.edit}
          </button>
        </div>
        {powers.length === 0 ? (
          <p className="text-muted-foreground">{r.powersNone}</p>
        ) : (
          <dl>
            {form.supplyType === "capped" && (
              <KV label={r.mint}>
                {fill(r.mintValue, { cap: nf.format(Number(cleanWhole(form.cap) ?? 0)), symbol: form.symbol })}
              </KV>
            )}
            {form.kind === "tax" && (
              <>
                <KV label={r.taxes} help={{ id: "tc-r-taxes", label: r.taxes, text: r.info.taxes, learn: "taxes" }}>
                  {fill(r.taxesValue, {
                    buy: pctText(form.buyTax),
                    sell: pctText(form.sellTax),
                    transfer: pctText(form.transferTax),
                  })}
                </KV>
                <KV
                  label={r.limits}
                  help={{ id: "tc-r-limits", label: r.limits, text: r.info.limits, learn: "limits" }}
                >
                  {fill(r.limitsValue, { tx: limitText(form.maxTx), wallet: limitText(form.maxWallet) })}
                  {Number(form.cooldown || 0) > 0 ? ` · ${fill(r.cooldownValue, { seconds: form.cooldown })}` : ""}
                </KV>
                <KV
                  label={r.trading}
                  help={{ id: "tc-r-trading", label: r.trading, text: r.info.trading, learn: "limits" }}
                >
                  {r.tradingClosed}
                </KV>
              </>
            )}
            <KV
              label={r.ownership}
              help={{ id: "tc-r-owner", label: r.ownership, text: r.info.ownership, learn: "owner" }}
            >
              {r.ownershipMe}
            </KV>
          </dl>
        )}
      </section>

      <section className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-5 text-sm">
        <h3 className="mb-1 text-base font-semibold">
          {r.pay}
          {tip({ id: "tc-r-pay", label: r.pay, text: r.info.pay, learn: "before" })}
        </h3>
        <dl>
          <KV label={s.cost.fee}>
            {fee ? (
              <strong>{fill(s.cost.feeValue, { amount: coin(fee), symbol: chain.symbol })}</strong>
            ) : !kindState.configured ? (
              <span className="text-muted-foreground">
                {fill(s.cost.feeValue, { amount: chain.approved[form.kind], symbol: chain.symbol })}
              </span>
            ) : (
              <span className="text-muted-foreground">{s.cost.feeUnknown}</span>
            )}
          </KV>
          <KV label={s.cost.gas}>
            {result?.gasCost ? (
              fill(s.cost.feeValue, { amount: coin(result.gasCost), symbol: chain.symbol })
            ) : (
              <span className="text-muted-foreground">{result ? s.cost.gasUnknown : s.cost.gasLater}</span>
            )}
          </KV>
          {total !== null && (
            <KV label={s.cost.total}>
              <strong>{fill(s.cost.feeValue, { amount: coin(total), symbol: chain.symbol })}</strong>
            </KV>
          )}
        </dl>
        {passNote === "applied" && <p className="text-low">{s.cost.proApplied}</p>}
        {passNote === "failed" && <p className="text-high">{s.errors.passFailed}</p>}
        {passNote === "off" && (
          <p className="text-muted-foreground">{fill(s.errors.passOff, { network: chain.name })}</p>
        )}
        {passNote === "other-wallet" && <p className="text-muted-foreground">{s.cost.proOtherWallet}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{s.cost.treasuryNote}</p>
      </section>

      <BuyersBox s={s} form={form} scanner={scanner} />

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
        <h3 className="text-base font-semibold">{r.how.title}</h3>
        <ol className="flex flex-col gap-2.5">
          {[r.how.s1, r.how.s2, r.how.s3, r.how.s4].map((line, i) => (
            <li key={line} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary"
              >
                {i + 1}
              </span>
              <span className="pt-0.5">{line}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-sm">
        {!kindState.configured || kindState.paused ? (
          <>
            <p className={kindState.paused ? "text-high" : "text-muted-foreground"}>
              {fill(kindState.paused ? s.cost.paused : s.cost.notDeployed, { network: chain.name })}
            </p>
            {/* No factory on this network (or creation paused): the button is shown, but stays off. */}
            <button
              type="button"
              disabled
              data-testid="tc-create"
              className={cn(buttonVariants({ size: "xl" }), "font-bold")}
            >
              {r.create}
            </button>
          </>
        ) : !address ? (
          <>
            <button type="button" onClick={openWallet} className={cn(buttonVariants({ size: "xl" }), "font-semibold")}>
              {r.connect}
            </button>
            <p className="text-xs text-muted-foreground">{r.connectNote}</p>
          </>
        ) : preview.status === "testing" ? (
          <p role="status" className="flex items-center gap-2">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            {r.testing}
          </p>
        ) : result?.tested ? (
          <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-low/10 p-3 text-low">
            <Check aria-hidden="true" className="size-4" />
            {r.tested}
            {result.token && <span className="technical">{shortenId(result.token, 8, 6)}</span>}
          </p>
        ) : result ? (
          <div role="alert" className="flex flex-col gap-2 rounded-lg bg-critical/8 p-3">
            <span>
              {result.reason === "insufficient-funds" && result.balance && result.need
                ? fill(s.errors.lowBalance, {
                    need: coin(result.need),
                    have: coin(result.balance),
                    symbol: chain.symbol,
                  })
                : result.reason === "insufficient-funds"
                  ? fill(s.errors.insufficientFunds, { symbol: chain.symbol })
                  : result.reason === "fee-changed"
                    ? s.errors.feeChanged
                    : result.reason === "unreachable"
                      ? s.errors.unreachable
                      : fill(r.testFailed, { reason: reasonText(result.reason) })}
            </span>
            <button
              type="button"
              onClick={() => void runTest()}
              className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
            >
              {r.retest}
            </button>
          </div>
        ) : null}

        {address && kindState.configured && !kindState.paused && (
          <>
            <label className="flex items-start gap-3 leading-relaxed">
              <input
                type="checkbox"
                checked={ticked}
                onChange={(e) => setTicked(e.target.checked)}
                className="mt-1 size-5 shrink-0"
              />
              {r.understand}
            </label>
            <button
              type="button"
              disabled={!ready}
              data-testid="tc-create"
              onClick={() => void create()}
              className={cn(buttonVariants({ size: "xl" }), "font-bold")}
            >
              {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {busy
                ? s.status[busy]
                : !onChain
                  ? `${r.create} · ${fill(r.onNetwork, { network: chain.name })}`
                  : r.create}
            </button>
            <p className="text-center text-xs text-muted-foreground">
              {onChain ? r.walletNote : fill(r.switchNote, { network: chain.name })}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="text-critical">
            {error}
          </p>
        )}
        {sentHash && !busy && error && (
          <p className="technical text-xs text-muted-foreground">{shortenId(sentHash, 10, 8)}</p>
        )}
        <ul
          aria-label={trustLine.label}
          className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground"
        >
          {[sourceVerified ? trustLine.verified : null, trustLine.oz, trustLine.custody, trustLine.timelock]
            .filter((line): line is string => line !== null)
            .map((line) => (
              <li key={line} className="flex items-center gap-1.5">
                <Check aria-hidden="true" className="size-3.5 text-low" />
                {line}
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}

function KV({ label, help, children }: { label: string; help?: Help; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-2.5 first:border-t-0">
      <dt className="text-muted-foreground">
        {label}
        {help && tip(help)}
      </dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

/** Plain-words preview of what CRYPY's token scanner will show buyers (see lib/token-creator/buyers.ts). */
function BuyersBox({ s, form, scanner }: { s: CreateStrings; form: TokenForm; scanner: ScannerView }) {
  const b = s.buyers;
  const checks = buyerChecks(form, scanner.powers[form.kind]);
  type Texts = { risk?: { title: string }; pass?: { title: string }; templateClosed?: { title: string } };
  type Ownerless = Record<string, { title?: string } | string>;
  const titleOf = (c: BuyerCheck): string => {
    const passed = c.severity === null;
    const [group, power] = c.id.split(".");
    const all = scanner.checks as unknown as Record<string, Record<string, Texts> & Texts>;
    // The scanner's wording for confirmed CRYPY templates (lib/security/template.ts).
    if (c.template && c.id === "buy") return all.buy?.templateClosed?.title ?? c.id;
    if (c.ownerless) {
      const entry = (all.templateOwnerless as unknown as Ownerless | undefined)?.[power!];
      return (typeof entry === "object" ? entry.title : undefined) ?? c.id;
    }
    const entry: Texts | undefined = c.template
      ? all.template?.[power!]
      : group === "power"
        ? all.power?.[power!]
        : all[group!];
    return (passed ? entry?.pass?.title : entry?.risk?.title) ?? c.id;
  };
  return (
    <section
      aria-labelledby="tc-buyers"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm"
    >
      <div>
        <h3 id="tc-buyers" className="text-base font-semibold">
          {b.title}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">{b.intro}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {checks.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {fill(titleOf(c), c.values ?? {})}
              {c.untilOpen && <span className="text-muted-foreground"> · {b.untilOpen}</span>}
            </span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                c.severity === null
                  ? "bg-low/15 text-low"
                  : c.severity === "low"
                    ? "bg-muted text-muted-foreground"
                    : "bg-high/15 text-high",
              )}
            >
              {c.severity === null ? b.levels.pass : b.levels[c.severity as "low" | "medium" | "high"]}
            </span>
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-1 border-t border-border pt-3 text-xs text-muted-foreground">
        {form.owner === "me" && <li>{b.renounceNote}</li>}
        <li>{b.later}</li>
        <li>{b.madeWith}</li>
      </ul>
    </section>
  );
}
