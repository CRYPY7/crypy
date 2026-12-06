import { Check, Code, KeyRound, Library, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { CONTRACT_TESTS } from "@/config/token-creator";
import { shortenId } from "@/lib/format/amount";
import type { ContractRole, TransparencyFacts } from "@/server/token-creator/transparency";
import { cn } from "@/lib/utils";
import { fillText } from "../token-lock/format";
import type { TrustStrings } from "./strings";

/**
 * Trust and transparency blocks of the Token Creator and Token Lock pages (approved design "CreatePro", 2026-12-05).
 * Every claim is a checkable fact: the audit badge and card appear only when a real report is configured
 * (TOKEN_CREATOR_AUDITS), and a "verified" tick only when Sourcify says so.
 */

function Badge({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-low/10 text-low"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <strong className="text-sm">{title}</strong>
        <span className="text-xs text-muted-foreground">{children}</span>
      </span>
    </li>
  );
}

const external = {
  target: "_blank",
  rel: "noopener noreferrer",
  className: "font-medium text-primary hover:underline",
};

export function TrustStrip({
  facts,
  s,
  variant,
}: {
  facts: TransparencyFacts;
  s: TrustStrings;
  variant: "create" | "lock";
}) {
  const custody = variant === "lock" ? s.lockCustody : s.custody;
  return (
    <ul
      aria-label={s.label}
      className={cn(
        "grid gap-3 sm:grid-cols-2",
        2 + Number(facts.audits.length > 0) + Number(facts.sourcifyLink !== null) === 4
          ? "lg:grid-cols-4"
          : 2 + Number(facts.audits.length > 0) + Number(facts.sourcifyLink !== null) === 3
            ? "lg:grid-cols-3"
            : "lg:grid-cols-2",
      )}
    >
      {facts.audits.length > 0 && (
        <Badge icon={<ShieldCheck className="size-5" />} title={s.audited.title}>
          {fillText(s.audited.text, { count: facts.audits.length })} ·{" "}
          <a href="#tc-audits" className={external.className}>
            {s.audited.link}
          </a>
        </Badge>
      )}
      {/* Only with Sourcify's answer: no "verified" badge before the templates are on Sourcify or while it's down. */}
      {facts.sourcifyLink && (
        <Badge icon={<Code className="size-5" />} title={s.verified.title}>
          {s.verified.text} ·{" "}
          <a href={facts.sourcifyLink} {...external}>
            {s.verified.link}
          </a>
        </Badge>
      )}
      <Badge icon={<Library className="size-5" />} title={s.oz.title}>
        {s.oz.text}
      </Badge>
      <Badge icon={<KeyRound className="size-5" />} title={custody.title}>
        {custody.text}
      </Badge>
    </ul>
  );
}

const ROLE_LABEL: Record<ContractRole, keyof TrustStrings["section"]> = {
  standard: "standard",
  tax: "tax",
  lock: "lock",
  timelock: "timelock",
};

export function SecuritySection({
  facts,
  s,
  variant,
  chainNames,
  chainIcons,
}: {
  facts: TransparencyFacts;
  s: TrustStrings;
  variant: "create" | "lock";
  chainNames: Record<string, string>;
  /** Logo key per network (a test network shows its mainnet's logo). */
  chainIcons: Record<string, string>;
}) {
  const t = s.section;
  const rules = variant === "lock" ? Object.values(t.lockRules) : Object.values(t.rules);
  return (
    <section aria-labelledby="tc-security" className="flex flex-col gap-4 pt-4">
      <div>
        <h2 id="tc-security" className="text-2xl font-bold">
          {t.title}
        </h2>
        <p className="mt-1 text-muted-foreground">{t.intro}</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {facts.audits.length > 0 ? (
          <div id="tc-audits" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
            <h3 className="font-semibold">{t.audits}</h3>
            <ul className="flex flex-col gap-2">
              {facts.audits.map((a) => (
                <li key={a.url} className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3">
                  <span className="flex flex-col">
                    <strong>{a.firm}</strong>
                    <span className="text-xs text-muted-foreground">{a.date}</span>
                  </span>
                  <a href={a.url} {...external}>
                    {t.report}
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t.auditCovers}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
            <h3 className="font-semibold">{t.testedTitle}</h3>
            <ul className="flex flex-col gap-2">
              {[
                fillText(t.tests, { count: CONTRACT_TESTS.tests }),
                fillText(t.coverage, { percent: CONTRACT_TESTS.coveragePercent }),
                t.forkTested,
                t.review,
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
                  {line}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t.testedNote}</p>
          </div>
        )}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
          <h3 className="font-semibold">{t.rulesTitle}</h3>
          <ul className="flex flex-col gap-2">
            {rules.map((rule) => (
              <li key={rule} className="flex items-start gap-2">
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
                {rule}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
          <h3 className="font-semibold">{t.addressesTitle}</h3>
          {facts.chains.length === 0 ? (
            <p className="text-muted-foreground">{t.noneDeployed}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pe-3 text-start font-medium">
                        {t.contract}
                      </th>
                      {facts.chains.map((c) => (
                        <th key={c.key} scope="col" className="py-2 pe-3 text-start font-medium">
                          <span className="flex items-center gap-1.5">
                            <ChainIcon chain={chainIcons[c.key] ?? c.key} size={14} />
                            {chainNames[c.key] ?? c.key}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {facts.rows.map((row) => (
                      <tr key={row.role} className="border-b border-border last:border-b-0">
                        <th scope="row" className="py-2.5 pe-3 text-start font-normal">
                          {t[ROLE_LABEL[row.role]] as string}
                        </th>
                        {facts.chains.map((c) => {
                          const cell = row.cells[c.key];
                          return (
                            <td key={c.key} className="py-2.5 pe-3 whitespace-nowrap">
                              {cell ? (
                                <span className="flex items-center gap-1.5">
                                  <a
                                    href={cell.explorer}
                                    {...external}
                                    className="technical text-primary hover:underline"
                                  >
                                    {shortenId(cell.address, 6, 4)}
                                  </a>
                                  {cell.verified && (
                                    <a
                                      href={cell.sourcify}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={t.verifiedMark}
                                    >
                                      <Check aria-label={t.verifiedMark} className="size-4 text-low" />
                                    </a>
                                  )}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">{t.verifiedNote}</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** Page header of the Token Creator and Token Lock pages: icon tile, title and one line under it. */
export function ToolHero({ icon, title, intro }: { icon: ReactNode; title: string; intro: string }) {
  return (
    <header className="flex items-center gap-4">
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-muted-foreground">{intro}</p>
      </div>
    </header>
  );
}

/** One-line note shown only while the server offers test networks. */
export function TestnetBar({ tag, text }: { tag: string; text: string }) {
  return (
    <p
      role="note"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm"
    >
      <span className="rounded-full border border-high/40 bg-background px-2.5 py-0.5 text-xs font-semibold text-high">
        {tag}
      </span>
      {text}
    </p>
  );
}
