import "server-only";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { getChain } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import type { SafeTx } from "@/lib/safe/transactions";
import { localePath } from "@/lib/routes";
import { safeTransactions } from "@/server/safe/tx-service";

/**
 * Pro (plan of 2026-12-05): a Safe's queued transactions (with how many signatures each still needs) and its latest
 * executed ones, from Safe's Transaction Service. Queued transactions exist only off-chain until executed, so the
 * section says where they come from.
 */
export async function SafeTransactions({
  chain,
  address,
  nonce,
  locale,
}: {
  chain: string;
  address: string;
  nonce: string;
  locale: Locale;
}) {
  const t = await getTranslations("entity.safe.tx");
  const format = await getFormatter();
  const result = await safeTransactions(chain, address, nonce);
  const symbol = getChain(chain)?.nativeSymbol ?? "";

  const what = (tx: SafeTx) => {
    const amount = tx.value !== "0" ? t("send", { amount: formatAmount(tx.value, 18, locale), symbol }) : null;
    const call = tx.method ? t("call", { method: tx.method }) : tx.value === "0" ? t("plainCall") : null;
    return [amount, call].filter(Boolean).join(" · ");
  };
  const row = (tx: SafeTx) => (
    <li key={`${tx.nonce}:${tx.safeTxHash}`} className="flex flex-col gap-0.5 border-t py-2 first:border-t-0">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="tabular-nums text-muted-foreground">{t("nonce", { nonce: tx.nonce })}</span>
        <span className="font-medium">{what(tx)}</span>
        <span className="text-muted-foreground">{t("to")}</span>
        <Link
          href={localePath(locale, `/address/${tx.to}`)}
          prefetch={false}
          className="technical text-primary hover:underline"
          dir="ltr"
          title={tx.to}
        >
          {shortenId(tx.to)}
        </Link>
      </span>
      {tx.delegateCall && <span className="text-xs text-high">{t("delegate")}</span>}
      <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        {tx.executed ? (
          <>
            {tx.successful === false && <span className="text-critical">{t("failed")}</span>}
            {tx.executedAt !== null && (
              <span>{format.dateTime(new Date(tx.executedAt), { dateStyle: "medium", timeZone: "UTC" })} UTC</span>
            )}
            {tx.transactionHash && (
              <Link
                href={localePath(locale, `/tx/${tx.transactionHash}`)}
                prefetch={false}
                className="text-primary hover:underline"
              >
                {t("viewTx")}
              </Link>
            )}
          </>
        ) : (
          <span data-testid="safe-tx-signatures">
            {t("signatures", { count: tx.confirmations, required: tx.confirmationsRequired })}
          </span>
        )}
      </span>
    </li>
  );

  return (
    <div className="mt-3 text-sm" data-testid="safe-transactions">
      <p className="font-semibold">{t("title")}</p>
      {result.status === "unavailable" ? (
        <p className="mt-1 text-xs text-muted-foreground">{t("unavailable")}</p>
      ) : (
        <>
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            {t("pending", { count: result.report.pending.length })}
          </p>
          {result.report.pending.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("pendingNone")}</p>
          ) : (
            <ul>{result.report.pending.map(row)}</ul>
          )}
          <p className="mt-2 text-xs font-medium text-muted-foreground">{t("recent")}</p>
          {result.report.recent.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("recentNone")}</p>
          ) : (
            <ul>{result.report.recent.map(row)}</ul>
          )}
          {result.report.more && <p className="mt-1 text-xs text-muted-foreground">{t("more")}</p>}
          <p className="mt-2 text-xs text-muted-foreground">{t("source")}</p>
        </>
      )}
    </div>
  );
}
