import "server-only";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Notice } from "@/components/entity/entity-parts";
import type { Locale } from "@/i18n/locales";
import type { AddressLookup } from "@/lib/chains/types";
import { localePath } from "@/lib/routes";
import { describeDelegations } from "@/server/security/delegation";

/**
 * F-046: on the address page and its Approvals tab, one notice per chain where the wallet has delegated its code
 * (EIP-7702), saying who the delegate is as far as anyone can tell. Nothing is shown for wallets that never delegated.
 */
export async function DelegationNotices({ lookups, locale }: { lookups: readonly AddressLookup[]; locale: Locale }) {
  if (!lookups.some((l) => l.delegated && l.delegate)) return null;
  const [views, t, tc] = await Promise.all([
    describeDelegations(lookups),
    getTranslations("entity.delegation"),
    getTranslations("chains"),
  ]);
  if (views.length === 0) return null;
  return (
    <section aria-label={t("label")} className="flex flex-col gap-3">
      {views.map((v) => {
        const chain = tc(v.chain);
        const tone = v.status === "drainer" ? "danger" : v.status === "unknown" ? "warning" : "info";
        const lists = v.lists.map((l) => (l === "scamsniffer" ? "ScamSniffer" : "CRYPY")).join(", ");
        return (
          <Notice key={v.chain} tone={tone} title={t(`title.${v.status}`, { chain })}>
            <p>
              {v.status === "drainer"
                ? t("drainer", { lists: lists || "CRYPY" })
                : v.status === "wallet"
                  ? t("wallet", { name: v.name ?? "" })
                  : t("unknown")}
            </p>
            <p className="mt-2">
              {t("delegateLabel")}{" "}
              <Link
                href={localePath(locale, `/address/${v.delegate}`)}
                prefetch={false}
                className="technical break-all text-primary underline-offset-4 hover:underline"
              >
                {v.delegate}
              </Link>
              {" · "}
              {t(`source.${v.source}`)}
            </p>
            <p className="mt-2 text-muted-foreground">{t(v.status === "drainer" ? "whatNowDrainer" : "whatNow")}</p>
          </Notice>
        );
      })}
    </section>
  );
}
