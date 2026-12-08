import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChainIcon } from "@/components/chain-icon";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { RecordVisit } from "@/components/recent/recent";
import { AddressTabs } from "@/components/entity/address-tabs";
import { EntityHeader, Notice } from "@/components/entity/entity-parts";
import { AddressLink } from "@/components/entity/tx-sections";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { MAX_PAIRS, PAGE_SIZE, PRO_PAGES, type TronApprovals } from "@/server/chains/tron/approvals";
import { cachedTronApprovals, tronExplorerLink } from "@/server/services/tron";

const K = "entity.tron.approvals";

/** Tabs a Tron address has in step 1 (no activity tab yet). */
export const TRON_TABS = ["overview", "approvals"] as const;

/**
 * A Tron wallet's open spending permissions, read-only (step 1 part E). Found from the wallet's own transactions and
 * checked live; the page says how far back it searched. Removing a permission needs TronLink (CRYPY's own revoke for
 * Tron is step 2).
 */
export async function TronApprovalsContent({
  address,
  locale,
  pages,
}: {
  address: string;
  locale: Locale;
  /** Pages of transactions to search: free 1, Pro more (see approvals.ts). */
  pages: number;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tron.approvals.note", values);
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  const basePath = localePath(locale, `/address/${address}`);

  let report: TronApprovals | null | undefined;
  try {
    report = await cachedTronApprovals(address, pages);
  } catch {
    report = undefined;
  }

  const header = (
    <>
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("entity.address.title"), href: basePath },
          { label: shortenId(address), mono: true, href: basePath },
          { label: t("entity.approvals.title") },
        ]}
      />
      <RecordVisit path={`/address/${address}`} kind="address" value={address} chain="tron" />
      <EntityHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <ChainIcon chain="tron" size={18} />
            {t("chains.tron")}
          </span>
        }
        title={t("entity.approvals.title")}
        id={address}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        links={[{ href: tronExplorerLink("address", address), label: t("entity.viewOn", { explorer: "Tronscan" }) }]}
      >
        <p className="max-w-3xl text-sm text-muted-foreground">{k("intro")}</p>
      </EntityHeader>
      <AddressTabs
        basePath={basePath}
        current="approvals"
        labels={t.raw("entity.tabs") as { label: string; overview: string; approvals: string; activity: string }}
        approvalsCount={report ? report.approvals.length : undefined}
        only={TRON_TABS}
      />
    </>
  );

  if (!report)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Notice tone="warning">{t("entity.tron.unavailable")}</Notice>
      </div>
    );

  const tokenLabel = (token: string) => {
    const info = report.tokens[token];
    return info ? info.symbol || info.name || shortenId(token) : t("entity.tx.transfers.unknownToken");
  };
  const dateOf = (ms: number | null) =>
    ms === null ? "—" : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(ms);
  const unlimited = report.approvals.filter((a) => a.unlimited).length;

  return (
    <div className="flex flex-col gap-6" data-testid="tron-approvals">
      {header}

      <Notice title={k(report.complete ? "coverageComplete" : "coveragePartial")}>
        <span data-testid="tron-approvals-coverage">
          {k("searched", { count: report.searched })} {report.complete ? k("complete") : k("partial")}{" "}
          {!report.complete && pages < PRO_PAGES && k("proMore", { count: number(PRO_PAGES * PAGE_SIZE) })}
        </span>
      </Notice>

      {unlimited > 0 && (
        <Notice tone="warning" title={k("unlimitedTitle", { count: unlimited })}>
          {k("unlimitedText")}
        </Notice>
      )}

      {report.approvals.length === 0 ? (
        <p className="rounded-xl border bg-card px-5 py-4 text-sm" data-testid="tron-approvals-none">
          {k(report.complete ? "noneComplete" : "nonePartial")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="tron-approvals-list">
          {report.approvals.map((approval) => {
            const info = report.tokens[approval.token];
            return (
              <li
                key={`${approval.token}:${approval.spender}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-3 text-sm"
              >
                <Link
                  href={localePath(locale, `/token/tron/${approval.token}`)}
                  prefetch={false}
                  className="font-semibold text-primary hover:underline"
                >
                  <bdi>{tokenLabel(approval.token)}</bdi>
                </Link>
                <span
                  dir="ltr"
                  className={approval.unlimited ? "font-semibold text-high" : "font-semibold tabular-nums"}
                >
                  {approval.unlimited
                    ? t("entity.tx.approvals.unlimited")
                    : info
                      ? formatAmount(approval.raw, info.decimals, locale, 6)
                      : approval.raw}
                </span>
                <span className="text-muted-foreground">{t("entity.tx.approvals.spender")}</span>
                <AddressLink address={approval.spender} locale={locale} short />
                <Link
                  href={localePath(locale, `/tx/${approval.lastTx}?chain=tron`)}
                  prefetch={false}
                  className="text-xs text-muted-foreground hover:underline sm:ms-auto"
                >
                  {k("lastChanged", { date: dateOf(approval.lastTime) })}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {(report.closed > 0 || report.unread > 0 || report.pairsCut) && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {report.closed > 0 && <li>{k("closed", { count: report.closed })}</li>}
          {report.unread > 0 && <li>{k("unread", { count: report.unread })}</li>}
          {report.pairsCut && <li>{k("pairsCut", { count: MAX_PAIRS })}</li>}
        </ul>
      )}

      <Notice title={k("revokeTitle")}>{k("revoke")}</Notice>
      <p className="text-xs text-muted-foreground">{k("note")}</p>
    </div>
  );
}
