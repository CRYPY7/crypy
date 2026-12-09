"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { CopyButton } from "@/components/entity/copy-button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  type HostError,
  type HostSignal,
  NEW_DOMAIN_DAYS,
  type SiteCheck,
  hostFromInput,
} from "@/lib/site-check/domain";
import { type LookalikeTrick, type NameSegment, lookalikeDiff } from "@/lib/site-check/lookalike";
import { cn } from "@/lib/utils";
import { type ResultTone, ResultVerdict, type SourceRow, SourcesTable } from "../shared/result";
import { type CommonStrings, FieldError, LinkButton, Panel, fill, inputClass } from "../shared/ui";

export interface SiteCheckerStrings {
  label: string;
  placeholder: string;
  check: string;
  checking: string;
  examples: string;
  willSend: string;
  verdict: Record<SiteCheck["verdict"], { title: string; body: string }>;
  actions: { approvals: string; token: string };
  host: string;
  hostNote: string;
  share: string;
  shareCopied: string;
  explainer: {
    title: string;
    copy: string;
    real: string;
    open: string;
    tricks: Record<LookalikeTrick | "brand" | "punycode", string>;
  };
  signals: { punycode: string; ip: string; openHost: string; brand: string; young: string };
  signalsTitle: string;
  table: {
    title: string;
    cols: { source: string; status: string; detail: string };
    rows: { metamaskBlock: string; metamaskReal: string; scamsniffer: string; name: string; age: string };
    status: {
      listed: string;
      notListed: string;
      real: string;
      noCopy: string;
      found: string;
      none: string;
      registered: string;
      newDomain: string;
      unavailable: string;
      skipped: string;
    };
    copyFrom: string;
    nameDetail: string;
    ageUnknown: string;
    ageSkipped: string;
  };
  delayNote: string;
  report: { title: string; text: string };
  credit: string;
  always: string;
  errors: Record<HostError | "rateLimited" | "unavailable" | "daily", string>;
}

type State =
  | { kind: "idle" }
  | { kind: "loading"; host: string }
  | { kind: "done"; result: SiteCheck }
  | { kind: "error"; message: string };

const EXAMPLES = ["app.uniswap.org", "metamaks.io", "uniswap-claim-rewards.netlify.app"];

/** Red for a blocklist hit; amber for a look-alike, free hosting or a new domain; neutral when no list knows it. */
const tone: Record<SiteCheck["verdict"], ResultTone> = {
  blocked: "critical",
  lookalike: "medium",
  caution: "medium",
  known: "low",
  unknown: "info",
};

const REPORT = [
  { name: "MetaMask (eth-phishing-detect)", href: "https://github.com/MetaMask/eth-phishing-detect/issues/new" },
  { name: "Google Safe Browsing", href: "https://safebrowsing.google.com/safebrowsing/report_phish/" },
  { name: "Chainabuse", href: "https://www.chainabuse.com/report" },
];

function Name({ segments, testId }: { segments: NameSegment[]; testId?: string }) {
  return (
    <span className="technical text-sm break-all" data-testid={testId}>
      {segments.map((s, i) =>
        s.kind === "diff" ? (
          <mark key={i} className="rounded-sm bg-critical/14 font-semibold text-critical">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </span>
  );
}

export function SiteChecker({
  strings,
  common,
  locale,
  links,
}: {
  strings: SiteCheckerStrings;
  common: CommonStrings;
  locale: string;
  links: { approvals: string; token: string };
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [shareUrl, setShareUrl] = useState("");
  const parsed = text.trim() ? hostFromInput(text) : null;
  const date = (iso: string, time = true) =>
    new Intl.DateTimeFormat(
      locale,
      time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" },
    ).format(new Date(iso));

  async function check(value = text) {
    const host = hostFromInput(value);
    if (!host.ok) {
      setState({ kind: "error", message: strings.errors[host.error] });
      return;
    }
    setState({ kind: "loading", host: host.host });
    try {
      // Only the host name leaves the browser: never the path, query or fragment of the link.
      const response = await fetch(`/api/v1/site-check?host=${encodeURIComponent(host.host)}`);
      const body = (await response.json()) as { ok: true; data: SiteCheck } | { ok: false; error: { code: string } };
      if (body.ok) {
        setState({ kind: "done", result: body.data });
        // A link to this result: the host name only, like the request.
        const url = new URL(window.location.href);
        url.search = `?site=${encodeURIComponent(body.data.host)}`;
        url.hash = "";
        window.history.replaceState(null, "", url);
        setShareUrl(url.toString());
      } else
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

  // A shared link (?site=example.com) fills the box and runs the check once.
  useEffect(() => {
    const site = new URLSearchParams(window.location.search).get("site");
    if (!site || !hostFromInput(site).ok) return;
    const timer = window.setTimeout(() => {
      setText(site);
      void check(site);
    }, 0);
    return () => window.clearTimeout(timer);
    // Only on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signalText = (s: HostSignal) =>
    s.kind === "brand"
      ? fill(strings.signals.brand, { brand: s.brand, official: s.official })
      : s.kind === "openHost"
        ? fill(strings.signals.openHost, { host: s.host })
        : strings.signals[s.kind];

  return (
    <Panel>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <label htmlFor={`${id}-input`} className="mb-1.5 block text-sm font-medium">
          {strings.label}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={`${id}-input`}
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            value={text}
            placeholder={strings.placeholder}
            aria-invalid={(parsed && !parsed.ok) || undefined}
            aria-describedby={`${id}-hint ${id}-error`}
            onChange={(e) => {
              setText(e.target.value);
              if (state.kind !== "loading") setState({ kind: "idle" });
            }}
            className={cn(inputClass, "technical")}
          />
          <button
            type="submit"
            disabled={state.kind === "loading" || !parsed?.ok}
            className={cn(buttonVariants({ size: "lg" }), "h-auto shrink-0 px-5 py-3")}
          >
            {state.kind === "loading" ? strings.checking : strings.check}
          </button>
        </div>
        <p id={`${id}-hint`} className="mt-2 text-sm text-muted-foreground">
          {parsed?.ok ? fill(strings.willSend, { host: parsed.host }) : ""}
        </p>
        <FieldError id={`${id}-error`}>
          {parsed && !parsed.ok ? strings.errors[parsed.error] : state.kind === "error" ? state.message : ""}
        </FieldError>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{strings.examples}</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setText(example);
              void check(example);
            }}
            className="technical rounded-full border border-border px-3 py-1 text-xs hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
          >
            {example}
          </button>
        ))}
        <span className="flex-1" />
        <LinkButton
          onClick={() => {
            setText("");
            setState({ kind: "idle" });
          }}
        >
          {common.clear}
        </LinkButton>
      </div>

      {state.kind === "done" && (
        <Result
          result={state.result}
          strings={strings}
          common={common}
          links={links}
          shareUrl={shareUrl}
          date={date}
          signalText={signalText}
        />
      )}
      <p className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">{strings.always}</p>
      <p className="mt-2 text-xs text-muted-foreground">{strings.credit}</p>
    </Panel>
  );
}

function Result({
  result,
  strings,
  common,
  links,
  shareUrl,
  date,
  signalText,
}: {
  result: SiteCheck;
  strings: SiteCheckerStrings;
  common: CommonStrings;
  links: { approvals: string; token: string };
  shareUrl: string;
  date: (iso: string, time?: boolean) => string;
  signalText: (s: HostSignal) => string;
}) {
  const t = strings.table;
  const verdict = result.verdict;
  const action =
    verdict === "blocked" || verdict === "lookalike"
      ? { href: links.approvals, text: strings.actions.approvals }
      : verdict === "known"
        ? null
        : { href: links.token, text: strings.actions.token };

  const brand = result.signals.find((s) => s.kind === "brand");
  const punycode = result.signals.some((s) => s.kind === "punycode");
  const real = result.lookalike ?? brand?.official ?? null;
  const diff = result.lookalike ? lookalikeDiff(result.host, result.lookalike) : null;
  const age = result.age;
  const young = age?.status === "found" && age.days < NEW_DOMAIN_DAYS;
  const listedBy = (source: "metamask" | "scamsniffer") => result.blocked.find((b) => b.source === source);
  const copyDetail = (at: string | null) => (at ? fill(t.copyFrom, { date: date(at) }) : undefined);
  const nameCount = result.signals.length + (result.lookalike ? 1 : 0);

  const rows: SourceRow[] = [
    {
      key: "metamask-block",
      source: t.rows.metamaskBlock,
      status: !result.lists.metamask
        ? { tone: "info", text: t.status.noCopy }
        : listedBy("metamask")
          ? { tone: "critical", text: t.status.listed }
          : { tone: "info", text: t.status.notListed },
      detail: copyDetail(result.lists.metamask),
    },
    {
      key: "metamask-real",
      source: t.rows.metamaskReal,
      status: !result.lists.metamask
        ? { tone: "info", text: t.status.noCopy }
        : result.known
          ? { tone: "low", text: t.status.real }
          : { tone: "info", text: t.status.notListed },
      detail: copyDetail(result.lists.metamask),
    },
    {
      key: "scamsniffer",
      source: `${t.rows.scamsniffer} *`,
      status: !result.lists.scamsniffer
        ? { tone: "info", text: t.status.noCopy }
        : listedBy("scamsniffer")
          ? { tone: "critical", text: t.status.listed }
          : { tone: "info", text: t.status.notListed },
      detail: copyDetail(result.lists.scamsniffer),
    },
    {
      key: "name",
      source: t.rows.name,
      status:
        nameCount > 0
          ? { tone: "medium", text: fill(t.status.found, { count: nameCount }) }
          : { tone: "info", text: t.status.none },
      detail: t.nameDetail,
    },
  ];
  if (age)
    rows.push({
      key: "age",
      source: t.rows.age,
      status:
        age.status === "found"
          ? young
            ? { tone: "medium", text: t.status.newDomain }
            : { tone: "info", text: t.status.registered }
          : age.status === "unknown"
            ? { tone: "info", text: t.status.unavailable }
            : { tone: "info", text: t.status.skipped },
      detail:
        age.status === "found" ? date(age.registered, false) : age.status === "unknown" ? t.ageUnknown : t.ageSkipped,
    });

  return (
    <section aria-live="polite" className="mt-6 flex flex-col gap-5 border-t border-border pt-5">
      <ResultVerdict
        tone={tone[verdict]}
        title={strings.verdict[verdict].title}
        testId="site-verdict"
        action={
          action && (
            <Link
              prefetch={false}
              href={action.href}
              className={buttonVariants({ variant: verdict === "blocked" ? "default" : "outline" })}
              data-testid="site-action"
            >
              {action.text}
            </Link>
          )
        }
      >
        <p>{strings.verdict[verdict].body}</p>
      </ResultVerdict>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{strings.host}</span>
          <span
            className="technical rounded-full border border-border px-3 py-1 text-sm break-all"
            data-testid="site-host"
          >
            {result.host}
          </span>
          <CopyButton value={result.host} label={`${common.copy}: ${strings.host}`} copiedLabel={common.copied} />
          {shareUrl && (
            <span className="ms-auto inline-flex items-center gap-2 text-sm text-muted-foreground">
              {strings.share}
              <CopyButton value={shareUrl} label={strings.share} copiedLabel={strings.shareCopied} />
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{strings.hostNote}</p>
      </div>

      {(real || punycode) && (
        <div className="rounded-xl border border-border p-4" data-testid="site-explainer">
          <h2 className="font-sans text-sm font-semibold">
            {real ? fill(strings.explainer.title, { site: real }) : strings.signals.punycode}
          </h2>
          {real && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
              <dt className="text-sm text-muted-foreground">{strings.explainer.copy}</dt>
              <dd>
                {diff ? (
                  <Name segments={diff.copy} testId="site-copy-name" />
                ) : (
                  <span className="technical text-sm break-all">{result.host}</span>
                )}
              </dd>
              <dt className="text-sm text-muted-foreground">{strings.explainer.real}</dt>
              <dd>{diff ? <Name segments={diff.real} /> : <span className="technical text-sm">{real}</span>}</dd>
            </dl>
          )}
          {real && (
            <p className="mt-3 text-sm">
              {diff ? strings.explainer.tricks[diff.trick] : strings.explainer.tricks.brand}
            </p>
          )}
          {punycode && <p className="mt-2 text-sm">{strings.explainer.tricks.punycode}</p>}
          {real && (
            <a
              href={`https://${real}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {fill(strings.explainer.open, { site: real })}
            </a>
          )}
        </div>
      )}

      {(result.signals.length > 0 || young) && (
        <div>
          <h2 className="font-sans text-sm font-semibold">{strings.signalsTitle}</h2>
          <ul className="mt-2 list-disc ps-5 text-sm">
            {result.signals.map((s) => (
              <li key={s.kind}>{signalText(s)}</li>
            ))}
            {young && age?.status === "found" && <li>{fill(strings.signals.young, { days: age.days })}</li>}
          </ul>
        </div>
      )}

      <div>
        <h2 className="font-sans text-sm font-semibold">{t.title}</h2>
        <div className="mt-2">
          <SourcesTable caption={t.title} head={t.cols} rows={rows} testId="site-sources" />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">* {strings.delayNote}</p>
      </div>

      <div>
        <h2 className="font-sans text-sm font-semibold">{strings.report.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{strings.report.text}</p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {REPORT.map((r) => (
            <li key={r.href}>
              <a
                href={r.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {r.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
