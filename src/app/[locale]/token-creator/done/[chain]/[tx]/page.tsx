import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Check, Clock, ExternalLink, X } from "lucide-react";
import { getAddress } from "viem";
import { AutoRefresh } from "@/components/entity/auto-refresh";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { configuredFactories } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath, toolPath } from "@/lib/routes";
import { NextSteps } from "@/modules/tools/token-creator/next-steps";
import type { CreateStrings, DoneStrings } from "@/modules/tools/token-creator/strings";
import type { AddToWalletStrings } from "@/wallets/add-to-wallet";
import { pageAccess } from "@/server/page-guard";
import { tokenFacts } from "@/server/token-creator/facts";
import { madeWithCrypy } from "@/server/token-creator/made-with";
import { tcChain, tcChainName, tcExplorerLink } from "@/server/token-creator/networks";
import { creationFromTx } from "@/server/token-creator/reader";
import { type CreatedToken, findCreatedByTx } from "@/server/token-creator/store";
import { viewOf } from "@/server/token-creator/view";

type Props = PageProps<"/[locale]/token-creator/done/[chain]/[tx]">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-creator.done");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * The result of a Token Creator transaction: read from the chain (the factory's TokenCreated event in the receipt),
 * never from what the browser says. While the transaction is pending, the page refreshes itself.
 */
export default function TokenCreatedPage(props: Props) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <DoneContent {...props} />
      </Suspense>
    </div>
  );
}

async function DoneContent({ params }: Props) {
  const [{ chain: chainKey, tx }, locale] = await Promise.all([params, localeParam()]);
  if (!isLocale(locale)) notFound();
  // Test networks exist here only when the server switched them on (TOKEN_CREATOR_TESTNETS); otherwise 404.
  const chain = tcChain(chainKey);
  if (!chain || !/^0x[0-9a-fA-F]{64}$/.test(tx)) notFound();
  const t = await getTranslations();
  const s = t.raw("tools.token-creator.done") as DoneStrings;
  const chainName = tcChainName(t as (key: string) => string, chain.key);

  const crumbs = (
    <Breadcrumbs
      label={t("nav.breadcrumb")}
      items={[
        { label: t("nav.home"), href: localePath(locale) },
        { label: t("tools.token-creator.name"), href: toolPath(locale, "token-creator") },
        { label: shortenId(tx), mono: true },
      ]}
    />
  );
  if (!configuredFactories().some((f) => f.chain === chain.key))
    return (
      <div className="flex flex-col gap-5">
        {crumbs}
        <Notice tone="info">{t("tools.token-creator.done.notOpen", { network: chainName })}</Notice>
      </div>
    );

  const access = await pageAccess();
  if (access !== "ok")
    return <Notice tone="warning">{t(access === "crawler" ? "entity.crawler" : "entity.rateLimited")}</Notice>;

  // Read first (no JSX inside try: render errors must reach the error boundary, not this catch).
  let row: CreatedToken | null = null;
  let status: "pending" | "failed" | "not-creation" | "not-found" | "unavailable" | null = null;
  try {
    row = await findCreatedByTx(chain.key, tx);
    if (!row) {
      const found = await creationFromTx(chain.key, tx);
      if (found.status === "created") row = found.token;
      else status = found.status;
    }
  } catch {
    status = "unavailable";
  }
  if (!row || status) {
    if (status === "unavailable" || !status)
      return (
        <div className="flex flex-col gap-5">
          {crumbs}
          <Notice tone="warning">{t("search.result.unavailable")}</Notice>
        </div>
      );
    const [title, text, tone] =
      status === "pending"
        ? [s.pendingTitle, s.pendingText, "info" as const]
        : status === "failed"
          ? [s.failedTitle, s.failedText, "danger" as const]
          : status === "not-creation"
            ? [s.notCreationTitle, s.notCreationText, "warning" as const]
            : [s.notFoundTitle, s.notFoundText, "warning" as const];
    return (
      <div className="flex flex-col gap-5">
        {crumbs}
        {/* A just-sent transaction may not have reached every node yet: keep looking for a while. */}
        {(status === "pending" || status === "not-found") && <AutoRefresh seconds={8} />}
        <Notice tone={tone} title={title}>
          {text}
          <span className="technical mt-2 block text-xs">{tx}</span>
        </Notice>
      </div>
    );
  }

  const view = viewOf(row);
  const token = getAddress(view.token);
  const facts = (await tokenFacts(chain.key, [{ token, kind: view.kind }]).catch(() => null))?.get(token.toLowerCase());
  const name = facts?.name || t("entity.token.unnamed");
  const symbol = facts?.symbol ?? "";
  const tokenExplorer = tcExplorerLink(chain, "token", token);
  const txExplorer = tcExplorerLink(chain, "tx", view.txHash);
  // Test network tokens have no token page (no scanner there), so the template check is shown here instead.
  const madeWith = chain.testnet ? await madeWithCrypy(chain.key, token).catch(() => null) : null;
  const tokenPage = chain.testnet ? null : localePath(locale, `/token/${chain.key}/${token}`);
  const verifying = view.verification.sourcify === "pending" || view.verification.explorer === "pending";

  return (
    <div className="flex flex-col gap-5">
      {crumbs}
      {verifying && <AutoRefresh seconds={30} />}
      {chain.testnet && (
        <Notice tone="warning" title={t("tools.token-creator.testnets.badge")}>
          {t("tools.token-creator.testnets.notice")} {t("tools.token-creator.testnets.noTokenPage")}
        </Notice>
      )}
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">
          {t("tools.token-creator.done.createdTitle", { name, network: chainName })}
        </h1>
        <p className="text-muted-foreground">{s.createdText}</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="tc-facts" className="rounded-2xl border border-border bg-card p-5 text-sm">
          <h2 id="tc-facts" className="mb-2 text-lg font-semibold">
            {s.facts.title}
          </h2>
          <dl>
            <Fact label={s.facts.contract}>
              <span className="technical break-all">{token}</span>
            </Fact>
            <Fact label={s.facts.network}>{chainName}</Fact>
            <Fact label={s.facts.type}>{view.kind === "tax" ? s.facts.tax : s.facts.standard}</Fact>
            {facts && (
              <Fact label={s.facts.supply}>
                <span className="technical">
                  {formatAmount(facts.totalSupply, facts.decimals, locale)} {symbol}
                </span>
              </Fact>
            )}
            {facts && (
              <Fact label={s.facts.owner}>
                {facts.owner ? <span className="technical">{shortenId(facts.owner, 8, 6)}</span> : s.facts.noOwner}
              </Fact>
            )}
            {facts && view.kind === "tax" && facts.tradingOpen !== null && (
              <Fact label={s.facts.trading}>{facts.tradingOpen ? s.facts.tradingOpen : s.facts.tradingClosed}</Fact>
            )}
            <Fact label={s.facts.creator}>
              <span className="technical">{shortenId(getAddress(view.creator), 8, 6)}</span>
            </Fact>
            <Fact label={s.transaction}>
              {txExplorer ? (
                <a
                  href={txExplorer}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="technical text-primary hover:underline"
                >
                  {shortenId(view.txHash, 10, 6)}
                </a>
              ) : (
                <span className="technical">{shortenId(view.txHash, 10, 6)}</span>
              )}
            </Fact>
          </dl>
          {tokenExplorer && (
            <a
              href={tokenExplorer}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 text-primary hover:underline"
            >
              <ExternalLink aria-hidden="true" className="size-4" />
              {t("tools.token-creator.done.facts.explorer", { explorer: chain.explorer.name })}
            </a>
          )}
        </section>

        <section aria-labelledby="tc-verify" className="rounded-2xl border border-border bg-card p-5 text-sm">
          <h2 id="tc-verify" className="text-lg font-semibold">
            {s.verification.title}
          </h2>
          <p className="mt-1 text-muted-foreground">{s.verification.text}</p>
          <ul className="mt-3 flex flex-col gap-2">
            <VerifyRow name={s.verification.sourcify} state={view.verification.sourcify} s={s} />
            {view.verification.explorer && (
              <VerifyRow name={view.verification.explorerName} state={view.verification.explorer} s={s} />
            )}
            {chain.testnet && (
              <VerifyRow
                name={t("tools.token-creator.testnets.madeWith")}
                state={madeWith ? "verified" : "pending"}
                s={s}
              />
            )}
          </ul>
          {chain.testnet && (
            <p className="mt-3 text-muted-foreground">
              {t(madeWith ? "tools.token-creator.testnets.madeWithYes" : "tools.token-creator.testnets.madeWithNo")}
            </p>
          )}
        </section>
      </div>

      {facts ? (
        <NextSteps
          chain={chain.key}
          chainName={chainName}
          nativeSymbol={chain.nativeSymbol}
          evmChainId={chain.evmChainId}
          token={token}
          symbol={symbol}
          decimals={facts.decimals}
          kind={view.kind}
          owner={facts.owner}
          tradingOpen={facts.tradingOpen}
          pool={facts.pool}
          strings={s.next}
          status={t.raw("tools.token-creator.create.status") as CreateStrings["status"]}
          errors={t.raw("tools.token-creator.create.errors") as CreateStrings["errors"]}
          addStrings={t.raw("wallet.add") as AddToWalletStrings}
          links={{ tokenPage, mine: localePath(locale, "/token-creator/mine") }}
        />
      ) : (
        tokenPage && (
          <Link href={tokenPage} prefetch={false} className="font-medium text-primary hover:underline">
            {s.next.tokenPage}
          </Link>
        )
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-2.5 first:border-t-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

function VerifyRow({ name, state, s }: { name: string; state: "pending" | "verified" | "failed"; s: DoneStrings }) {
  const Icon = state === "verified" ? Check : state === "failed" ? X : Clock;
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="font-medium">{name}</span>
      <span
        className={
          state === "verified"
            ? "flex items-center gap-1.5 text-low"
            : state === "failed"
              ? "flex items-center gap-1.5 text-high"
              : "flex items-center gap-1.5 text-muted-foreground"
        }
      >
        <Icon aria-hidden="true" className="size-4" />
        {s.verification[state]}
      </span>
    </li>
  );
}
