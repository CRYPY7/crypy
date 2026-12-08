import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { ChainIcon } from "@/components/chain-icon";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { RecordVisit } from "@/components/recent/recent";
import { AutoRefresh } from "@/components/entity/auto-refresh";
import { EntityHeader, Notice } from "@/components/entity/entity-parts";
import { AddressLink, formatSmall } from "@/components/entity/tx-sections";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import type { TronTxDetails } from "@/server/chains/tron/tx";
import { cachedTronTx, tronExplorerLink } from "@/server/services/tron";

const K = "entity.tron.tx";

/** Transaction types the page names; any other is shown with Tron's own name. */
const TYPES = new Set([
  "TransferContract",
  "TransferAssetContract",
  "TriggerSmartContract",
  "CreateSmartContract",
  "FreezeBalanceV2Contract",
  "UnfreezeBalanceV2Contract",
  "WithdrawExpireUnfreezeContract",
  "DelegateResourceContract",
  "UnDelegateResourceContract",
  "VoteWitnessContract",
  "WithdrawBalanceContract",
  "AccountCreateContract",
]);

/** Common TRC-20 functions by selector (code names, never translated). */
const METHODS: Record<string, string> = {
  a9059cbb: "transfer",
  "095ea7b3": "approve",
  "23b872dd": "transferFrom",
  "39509351": "increaseAllowance",
  a457c2d7: "decreaseAllowance",
};

/** At or above 2^255 a permission is treated as unlimited (wallets ask for 2^256 − 1). */
const UNLIMITED = 2n ** 255n;

/**
 * The transaction page for a Tron transaction (step 1 part C): kind, result, sender and receiver, TRX moved, the
 * cost in TRX, energy and bandwidth, and the TRC-20 transfers and approvals in its logs. Read from the Tron blockchain.
 */
export async function TronTxContent({ hash, locale }: { hash: string; locale: Locale }) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tron.tx.note", values);

  let tx: TronTxDetails | null;
  try {
    tx = await cachedTronTx(hash);
  } catch {
    return <Notice tone="warning">{t("entity.tron.unavailable")}</Notice>;
  }
  if (!tx)
    return (
      <Notice tone="warning" title={t("entity.tx.notFound", { chain: t("chains.tron") })}>
        {t("entity.tx.notFoundHelp")}{" "}
        <Link href={localePath(locale, `/search?q=${hash}`)} prefetch={false} className="text-primary hover:underline">
          {t("entity.tx.searchAll")}
        </Link>
      </Notice>
    );

  const trx = (sun: string) => `${formatSmall(sun, 6, locale)} TRX`;
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  const typeName = TYPES.has(tx.type) ? k(`types.${tx.type}`) : k("types.other", { type: tx.type });
  const method = tx.method ? (METHODS[tx.method] ?? `0x${tx.method}`) : null;
  const time =
    tx.time === null
      ? null
      : `${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" }).format(tx.time)} UTC`;
  const tokenLabel = (token: string) => {
    const info = tx.tokens[token];
    return info ? info.symbol || info.name || shortenId(token) : t("entity.tx.transfers.unknownToken");
  };
  const tokenAmount = (token: string, raw: string) => {
    const info = tx.tokens[token];
    return info ? formatAmount(raw, info.decimals, locale, 6) : raw;
  };

  const facts: { label: string; value: React.ReactNode }[] = [
    {
      label: t("entity.tx.facts.status"),
      value: <span data-testid="tron-tx-status">{t(`entity.tx.status.${tx.status}`)}</span>,
    },
    { label: t("entity.tx.facts.type"), value: typeName },
    ...(tx.blockNumber ? [{ label: t("entity.tx.block"), value: number(Number(tx.blockNumber)) }] : []),
    ...(time ? [{ label: t("entity.tx.facts.time"), value: time }] : []),
    ...(tx.from ? [{ label: t("entity.tx.from"), value: <AddressLink address={tx.from} locale={locale} /> }] : []),
    ...(tx.to
      ? [
          {
            label: tx.call ? k("contract") : t("entity.tx.to"),
            value: <AddressLink address={tx.to} locale={locale} />,
          },
        ]
      : []),
    ...(method ? [{ label: k("method"), value: <span className="technical">{method}</span> }] : []),
    ...(tx.trc10
      ? [{ label: k("amount"), value: k("trc10", { amount: tx.trc10.raw, id: tx.trc10.id }) }]
      : tx.amountSun !== "0"
        ? [{ label: k("amount"), value: trx(tx.amountSun) }]
        : []),
  ];

  const cost = [
    { label: k("fee.burned"), value: trx(tx.fee.burnedSun) },
    ...(tx.fee.energyTotal > 0
      ? [
          { label: k("fee.energy"), value: number(tx.fee.energyTotal) },
          ...(tx.fee.energyStaked > 0 ? [{ label: k("fee.energyStaked"), value: number(tx.fee.energyStaked) }] : []),
          ...(tx.fee.energyByContract > 0
            ? [{ label: k("fee.energyByContract"), value: number(tx.fee.energyByContract) }]
            : []),
          ...(tx.fee.energyBurnedSun !== "0"
            ? [{ label: k("fee.energyBurned"), value: trx(tx.fee.energyBurnedSun) }]
            : []),
        ]
      : []),
    ...(tx.fee.bandwidth > 0 ? [{ label: k("fee.bandwidth"), value: number(tx.fee.bandwidth) }] : []),
    ...(tx.fee.bandwidthBurnedSun !== "0"
      ? [{ label: k("fee.bandwidthBurned"), value: trx(tx.fee.bandwidthBurnedSun) }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="tron-tx">
      {tx.status === "pending" && <AutoRefresh />}
      <RecordVisit path={`/tx/${tx.hash}?chain=tron`} kind="tx" value={tx.hash} chain="tron" />
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("entity.tx.title") },
          { label: shortenId(tx.hash), mono: true },
        ]}
      />
      <EntityHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <ChainIcon chain="tron" size={18} />
            {t("chains.tron")}
          </span>
        }
        title={typeName}
        id={tx.hash}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        links={[{ href: tronExplorerLink("tx", tx.hash), label: t("entity.viewOn", { explorer: "Tronscan" }) }]}
      />

      {tx.status === "reverted" && (
        <Notice tone="warning" title={t("entity.tx.failure.title")}>
          {k("failed", { reason: tx.failure ?? "FAILED" })}
        </Notice>
      )}
      {tx.status === "pending" && <Notice>{k("pending")}</Notice>}

      <section aria-labelledby="tron-tx-facts" className="rounded-2xl border bg-card p-4 sm:p-5">
        <h2 id="tron-tx-facts" className="mb-2 font-sans text-base font-semibold">
          {k("details")}
        </h2>
        <dl className="text-sm">
          {facts.map((row) => (
            <div key={row.label} className="grid gap-1 border-b py-3 last:border-b-0 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 break-words">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {tx.transfers.length > 0 && (
        <section aria-labelledby="tron-tx-transfers" data-testid="tron-tx-transfers" className="flex flex-col gap-3">
          <h2 id="tron-tx-transfers" className="font-sans text-lg font-semibold">
            {t("entity.tx.transfers.title")}
          </h2>
          <ul className="flex flex-col gap-2">
            {tx.transfers.map((move, index) => (
              <li
                key={index}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-2.5 text-sm"
              >
                <Link
                  href={localePath(locale, `/token/tron/${move.token}`)}
                  prefetch={false}
                  className="font-semibold text-primary hover:underline"
                >
                  <bdi>{tokenLabel(move.token)}</bdi>
                </Link>
                <span dir="ltr" className="font-semibold tabular-nums">
                  {tokenAmount(move.token, move.raw)}
                </span>
                <AddressLink address={move.from} locale={locale} short />
                <ArrowRight className="size-4 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
                <AddressLink address={move.to} locale={locale} short />
              </li>
            ))}
          </ul>
        </section>
      )}

      {tx.approvals.length > 0 && (
        <section aria-labelledby="tron-tx-approvals" data-testid="tron-tx-approvals" className="flex flex-col gap-3">
          <h2 id="tron-tx-approvals" className="font-sans text-lg font-semibold">
            {t("entity.tx.approvals.title")}
          </h2>
          <ul className="flex flex-col gap-2">
            {tx.approvals.map((approval, index) => (
              <li
                key={index}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-2.5 text-sm"
              >
                <Link
                  href={localePath(locale, `/token/tron/${approval.token}`)}
                  prefetch={false}
                  className="font-semibold text-primary hover:underline"
                >
                  <bdi>{tokenLabel(approval.token)}</bdi>
                </Link>
                <span className="font-semibold tabular-nums" dir="ltr">
                  {BigInt(approval.raw) >= UNLIMITED
                    ? t("entity.tx.approvals.unlimited")
                    : approval.raw === "0"
                      ? t("entity.tx.approvals.removed")
                      : tokenAmount(approval.token, approval.raw)}
                </span>
                <span className="text-muted-foreground">{t("entity.tx.approvals.spender")}</span>
                <AddressLink address={approval.spender} locale={locale} short />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{k("approvalNote")}</p>
        </section>
      )}
      {tx.logsCut && (
        <p className="text-sm text-muted-foreground">{t("entity.tx.transfers.truncated", { explorer: "Tronscan" })}</p>
      )}

      {tx.status !== "pending" && (
        <section
          aria-labelledby="tron-tx-cost"
          data-testid="tron-tx-cost"
          className="rounded-2xl border bg-card p-4 sm:p-5"
        >
          <h2 id="tron-tx-cost" className="mb-2 font-sans text-base font-semibold">
            {k("fee.title")}
          </h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {cost.map((row) => (
              <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd dir="ltr" className="font-semibold tabular-nums">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">{k("fee.note")}</p>
        </section>
      )}

      <p className="text-xs text-muted-foreground">{k("note")}</p>
    </div>
  );
}
