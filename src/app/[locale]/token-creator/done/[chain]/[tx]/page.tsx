import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Check, Clock, ExternalLink, Minus, X } from "lucide-react";
import { getAddress } from "viem";
import { AutoRefresh } from "@/components/entity/auto-refresh";
import { CopyButton } from "@/components/entity/copy-button";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { buttonVariants } from "@/components/ui/button-variants";
import { configuredFactories, lockFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath, toolPath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { NextSteps, ShareButton } from "@/modules/tools/token-creator/next-steps";
import type { CreateStrings, DoneStrings, TrustStrings } from "@/modules/tools/token-creator/strings";
import type { AddLiquidityStrings } from "@/modules/tools/add-liquidity/strings";
import { TestnetBar } from "@/modules/tools/token-creator/trust";
import { AddToWallet, type AddToWalletStrings } from "@/wallets/add-to-wallet";
import { PageAccessNotice } from "@/components/entity/page-access-notice";
import { pageAccess } from "@/server/page-guard";
import { poolsWithLiquidity, tokenFacts } from "@/server/token-creator/facts";
import { madeWithCrypy } from "@/server/token-creator/made-with";
import { tcChain, tcChainName, tcExplorerLink } from "@/server/token-creator/networks";
import { creationFromTx } from "@/server/token-creator/reader";
import { type CreatedToken, findCreatedByTx } from "@/server/token-creator/store";
import { verifyIfDue } from "@/server/token-creator/verify";
import { viewOf } from "@/server/token-creator/view";

type Props = PageProps<"/[locale]/token-creator/done/[chain]/[tx]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chain, tx } = await params;
  const t = await getTranslations("tools.token-creator.done");
  // The token's share card is the link's preview image on X and Telegram (the page itself stays out of search).
  const known = tcChain(chain);
  const card =
    known && /^0x[0-9a-fA-F]{64}$/.test(tx) ? `/api/v1/token-creator/card?chain=${known.key}&tx=${tx}` : null;
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
    ...(card
      ? {
          openGraph: { images: [card] },
          twitter: { card: "summary_large_image" as const, images: [card] },
        }
      : {}),
  };
}

/**
 * The result of a Token Creator transaction: read from the chain (the factory's TokenCreated event in the receipt),
 * never from what the browser says. While the transaction is pending, the page refreshes itself.
 */
export default function TokenCreatedPage(props: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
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
  if (access !== "ok") return <PageAccessNotice access={access} />;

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
  const [facts, liquidity] = await Promise.all([
    tokenFacts(chain.key, [{ token, kind: view.kind }])
      .then((all) => all.get(token.toLowerCase()))
      .catch(() => undefined),
    poolsWithLiquidity(chain.key, token, view.kind),
  ]);
  const name = facts?.name || t("entity.token.unnamed");
  const symbol = facts?.symbol ?? "";
  const tokenExplorer = tcExplorerLink(chain, "token", token);
  const txExplorer = tcExplorerLink(chain, "tx", view.txHash);
  // Test network tokens have no token page (no scanner there), so the template check is shown here instead.
  const madeWith = chain.testnet ? await madeWithCrypy(chain.key, token).catch(() => null) : null;
  const tokenPage = chain.testnet ? null : localePath(locale, `/token/${chain.key}/${token}`);
  const verifying = view.verification.sourcify === "pending" || view.verification.explorer === "pending";
  // Verification also runs from here, after the page is sent: it finishes even where the worker is off.
  if (verifying) after(() => verifyIfDue(row));
  const lockBase = lockFor(chain.key) ? localePath(locale, "/token-lock/new") : null;
  const trust = t.raw("tools.token-creator.trust") as TrustStrings;

  return (
    <div className="flex flex-col gap-6">
      {crumbs}
      {verifying && <AutoRefresh seconds={30} />}
      {chain.testnet && (
        <TestnetBar tag={t("tools.token-creator.testnets.badge")} text={t("tools.token-creator.testnets.notice")} />
      )}

      <section
        aria-labelledby="tc-created"
        className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary"
          >
            {(symbol || name).slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 id="tc-created" className="text-3xl font-bold tracking-tight">
              {t("tools.token-creator.done.createdTitle", { name, network: chainName })}
            </h1>
            <p className="mt-1 text-muted-foreground">{s.createdText}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{s.hero.contract}</span>
            <span className="technical text-sm break-all">{token}</span>
          </div>
          <CopyButton value={token} label={s.hero.copy} copiedLabel={s.hero.copied} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {facts && (
            <AddToWallet
              chain={chain.key}
              token={{ address: token, symbol, decimals: facts.decimals }}
              strings={t.raw("wallet.add") as AddToWalletStrings}
            />
          )}
          {tokenExplorer && (
            <a
              href={tokenExplorer}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "md" })}
            >
              <ExternalLink aria-hidden="true" />
              {t("tools.token-creator.done.facts.explorer", { explorer: chain.explorer.name })}
            </a>
          )}
          {tokenPage && (
            <Link href={tokenPage} prefetch={false} className={buttonVariants({ variant: "outline", size: "md" })}>
              {s.next.tokenPage}
            </Link>
          )}
          <ShareButton label={s.hero.share} copiedLabel={s.hero.shareCopied} />
          <Link
            href={localePath(locale, "/token-creator/mine")}
            prefetch={false}
            className={buttonVariants({ variant: "ghost", size: "md" })}
          >
            {s.next.mine}
          </Link>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
        {facts ? (
          <NextSteps
            chain={chain.key}
            chainName={chainName}
            nativeSymbol={chain.nativeSymbol}
            evmChainId={chain.evmChainId}
            token={token}
            symbol={symbol}
            kind={view.kind}
            owner={facts.owner}
            tradingOpen={facts.tradingOpen}
            pools={facts.pools}
            liquidity={liquidity}
            strings={s.next}
            help={{
              moreInfo: t.raw("tools.token-creator.create.details.moreInfo") as string,
              example: t("tools.token-creator.help.example"),
              learnMore: t("tools.token-creator.help.learnMore"),
              guide: localePath(locale, "/token-creator/guide"),
            }}
            status={t.raw("tools.token-creator.create.status") as CreateStrings["status"]}
            errors={t.raw("tools.token-creator.create.errors") as CreateStrings["errors"]}
            lockBase={lockBase}
            liquidityChain={{
              key: chain.key,
              name: chainName,
              evmChainId: chain.evmChainId,
              nativeSymbol: chain.nativeSymbol,
              testnet: Boolean(chain.testnet),
              explorer: chain.explorer.url,
            }}
            liquidityStrings={t.raw("tools.add-liquidity.panel") as AddLiquidityStrings}
            locale={locale}
          />
        ) : (
          <Notice tone="warning">{t("search.result.unavailable")}</Notice>
        )}

        <div className="flex flex-col gap-5">
          <section aria-labelledby="tc-facts" className="rounded-2xl border border-border bg-card p-5 text-sm">
            <h2 id="tc-facts" className="mb-2 text-lg font-semibold">
              {s.facts.title}
            </h2>
            <dl>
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
          </section>

          <section aria-labelledby="tc-verify" className="rounded-2xl border border-border bg-card p-5 text-sm">
            <h2 id="tc-verify" className="text-lg font-semibold">
              {s.verification.title}
            </h2>
            <p className="mt-1 text-muted-foreground">{s.verification.text}</p>
            <ul className="mt-3 flex flex-col gap-2.5">
              <VerifyRow
                name={s.verification.sourcify}
                state={view.verification.sourcify}
                s={s}
                link={view.verification.sourcify === "verified" ? view.verification.sourcifyUrl : null}
              />
              {/* The explorer separately: "verified" only once its getsourcecode shows the source; when CRYPY doesn't
                  submit there (setting off), it says so and links the explorer's code tab to check yourself. */}
              <VerifyRow
                name={view.verification.explorerName}
                state={view.verification.explorer ?? "off"}
                s={s}
                link={
                  view.verification.explorer === null || view.verification.explorer === "verified"
                    ? view.verification.explorerUrl
                    : null
                }
              />
              {chain.testnet && (
                <VerifyRow
                  name={t("tools.token-creator.testnets.madeWith")}
                  state={madeWith ? "verified" : "pending"}
                  s={s}
                  link={null}
                />
              )}
            </ul>
            {(view.verification.sourcify === "failed" || view.verification.explorer === "failed") && (
              <p className="mt-3 text-muted-foreground">{s.verification.failed}</p>
            )}
            {chain.testnet && (
              <p className="mt-3 text-muted-foreground">
                {t(madeWith ? "tools.token-creator.testnets.madeWithYes" : "tools.token-creator.testnets.madeWithNo")}
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 text-sm">
            <h2 className="font-semibold">{trust.compact.label}</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {[
                // Only once Sourcify has answered for this token: never "verified" before that.
                view.verification.sourcify === "verified" ? trust.compact.verified : null,
                trust.compact.oz,
                trust.compact.custody,
                trust.compact.timelock,
              ]
                .filter((line): line is string => line !== null)
                .map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
                    {line}
                  </li>
                ))}
            </ul>
          </section>
        </div>
      </div>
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

function VerifyRow({
  name,
  state,
  s,
  link,
}: {
  name: string;
  state: "pending" | "verified" | "failed" | "off";
  s: DoneStrings;
  link: string | null;
}) {
  const Icon = state === "verified" ? Check : state === "failed" ? X : state === "off" ? Minus : Clock;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-medium">{name}</span>
      <span className="flex items-center gap-2">
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            {s.verification.view}
          </a>
        )}
        <span
          className={cn(
            "flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
            state === "verified"
              ? "bg-low/15 text-low"
              : state === "failed"
                ? "bg-high/15 text-high"
                : "bg-muted text-muted-foreground",
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" />
          {state === "failed"
            ? s.verification.failedChip
            : state === "off"
              ? s.verification.notChecked
              : s.verification[state]}
        </span>
      </span>
    </li>
  );
}
