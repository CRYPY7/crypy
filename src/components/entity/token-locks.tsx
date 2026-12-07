import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { lockFor } from "@/config/token-creator";
import { type Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { fillText, lockDate, tokenAmount } from "@/modules/tools/token-lock/format";
import { LOCK_LIST_LIMIT, locksOfToken } from "@/server/token-lock/state";

/**
 * "Locked with CRYPY" on the token page: the token's locks in CRYPY's lock contract (locksByToken), newest first.
 * Renders nothing while no lock contract is configured on the network, when the token has no locks, and on any read
 * failure. A fact about these tokens, not a judgement of the project (the note says so).
 */
export async function TokenLocksSection({
  chain,
  address,
  locale,
}: {
  chain: string;
  address: string;
  locale: Locale;
}) {
  if (!lockFor(chain)) return null;
  const list = await locksOfToken(chain, address).catch(() => null);
  if (!list || list.locks.length === 0) return null;
  const t = await getTranslations("tools.token-lock");
  const first = list.locks[0]!.meta;
  const status = (key: string) => t(`view.status.${key}`);
  return (
    <section aria-labelledby="token-locks" className="rounded-2xl border border-border bg-card p-5 text-sm">
      <h2 id="token-locks" className="text-lg font-semibold">
        {t("onToken.title")}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {fillText(t.raw("onToken.summary") as string, {
          amount: tokenAmount(list.totalLocked, first.decimals, locale),
          symbol: first.symbol,
          count: list.total,
        })}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                {t("onToken.columns.lock")}
              </th>
              <th scope="col" className="px-3 py-2 text-end font-medium whitespace-nowrap">
                {t("onToken.columns.amount")}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium whitespace-nowrap">
                {t("onToken.columns.unlocks")}
              </th>
              <th scope="col" className="hidden px-3 py-2 text-start font-medium whitespace-nowrap sm:table-cell">
                {t("onToken.columns.status")}
              </th>
            </tr>
          </thead>
          <tbody>
            {list.locks.map((lock) => (
              <tr key={lock.id} className="border-b last:border-b-0">
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Link
                    href={localePath(locale, `/token-lock/${chain}/${lock.id}`)}
                    prefetch={false}
                    className="font-medium text-primary hover:underline"
                  >
                    #{lock.id}
                  </Link>
                </td>
                <td className="technical px-3 py-2.5 text-end whitespace-nowrap tabular-nums">
                  {tokenAmount(lock.amount, lock.meta.decimals, locale)} {lock.meta.symbol}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {lock.startTime === lock.endTime
                    ? lockDate(lock.endTime, locale)
                    : `${lockDate(lock.startTime, locale)} – ${lockDate(lock.endTime, locale)}`}
                  {/* Phones: the status sits under the date instead of in its own column. */}
                  <span className="block text-xs text-muted-foreground sm:hidden">{status(lock.status)}</span>
                </td>
                <td className="hidden px-3 py-2.5 whitespace-nowrap sm:table-cell">{status(lock.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.total > LOCK_LIST_LIMIT && <p className="mt-2 text-muted-foreground">{t("onToken.more")}</p>}
      <p className="mt-2 text-xs text-muted-foreground">{t("onToken.note")}</p>
    </section>
  );
}
