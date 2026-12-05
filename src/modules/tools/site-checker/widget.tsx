"use client";

import { useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { type HostError, type HostSignal, type SiteCheck, hostFromInput } from "@/lib/site-check/domain";
import { cn } from "@/lib/utils";
import { type CommonStrings, FieldError, LinkButton, Notice, Panel, ValueRow, fill, inputClass } from "../shared/ui";

export interface SiteCheckerStrings {
  label: string;
  placeholder: string;
  check: string;
  checking: string;
  examples: string;
  willSend: string;
  verdict: Record<SiteCheck["verdict"], { title: string; body: string }>;
  blockedBy: string;
  sources: { metamask: string; scamsniffer: string };
  lookalike: string;
  signals: { punycode: string; ip: string; openHost: string; brand: string };
  signalsTitle: string;
  host: string;
  listsTitle: string;
  listAt: string;
  listMissing: string;
  delayNote: string;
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

const tone: Record<SiteCheck["verdict"], "critical" | "medium" | "low" | "info"> = {
  blocked: "critical",
  lookalike: "critical",
  caution: "medium",
  known: "low",
  unknown: "info",
};

export function SiteChecker({
  strings,
  common,
  locale,
}: {
  strings: SiteCheckerStrings;
  common: CommonStrings;
  locale: string;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const parsed = text.trim() ? hostFromInput(text) : null;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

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
        <section aria-live="polite" className="mt-6 flex flex-col gap-4 border-t border-border pt-5">
          <Notice
            tone={tone[state.result.verdict]}
            title={strings.verdict[state.result.verdict].title}
            testId="site-verdict"
          >
            <p>{strings.verdict[state.result.verdict].body}</p>
          </Notice>
          <dl>
            <ValueRow label={strings.host} value={state.result.host} common={common} />
          </dl>
          {state.result.blocked.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">{strings.blockedBy}</h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {state.result.blocked.map((m) => (
                  <li key={`${m.source}-${m.domain}`}>{fill(strings.sources[m.source], { domain: m.domain })}</li>
                ))}
              </ul>
            </div>
          )}
          {state.result.lookalike && (
            <p className="text-sm">{fill(strings.lookalike, { site: state.result.lookalike })}</p>
          )}
          {state.result.signals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">{strings.signalsTitle}</h3>
              <ul className="mt-2 list-disc ps-5 text-sm">
                {state.result.signals.map((s) => (
                  <li key={s.kind}>{signalText(s)}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="text-sm text-muted-foreground">
            <h3 className="font-semibold text-foreground">{strings.listsTitle}</h3>
            <ul className="mt-1">
              {(["metamask", "scamsniffer"] as const).map((source) => (
                <li key={source}>
                  {state.result.lists[source]
                    ? fill(strings.listAt, {
                        list: source === "metamask" ? "MetaMask" : "ScamSniffer",
                        date: date(state.result.lists[source]!),
                      })
                    : fill(strings.listMissing, { list: source === "metamask" ? "MetaMask" : "ScamSniffer" })}
                </li>
              ))}
            </ul>
            <p className="mt-1">{strings.delayNote}</p>
          </div>
        </section>
      )}
      <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">{strings.always}</p>
      <p className="mt-2 text-xs text-muted-foreground">{strings.credit}</p>
    </Panel>
  );
}
