import { getTranslations } from "next-intl/server";
import type { PageAccess } from "@/server/page-guard";
import { BrowserCheck } from "./browser-check";
import { EntitySkeleton, Notice } from "./entity-parts";

/** What a result page shows when `pageAccess` didn't allow lookups. */
export async function PageAccessNotice({ access }: { access: Exclude<PageAccess, "ok"> }) {
  const t = await getTranslations("entity");
  if (access === "crawler") return <Notice tone="warning">{t("crawler")}</Notice>;
  if (access === "limited") return <Notice tone="warning">{t("rateLimited")}</Notice>;
  const blocked = <Notice tone="warning">{t("needsBrowser")}</Notice>;
  return (
    <BrowserCheck blocked={blocked}>
      <noscript>{blocked}</noscript>
      <EntitySkeleton />
    </BrowserCheck>
  );
}
