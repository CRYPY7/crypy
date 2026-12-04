import "server-only";
import { getTranslations } from "next-intl/server";
import { liveChains } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import { HolderSnapshotWidget, type HolderSnapshotStrings } from "./widget";

/** Networks whose full transfer history CRYPY can read (Alchemy's transfers API) offer snapshots. */
export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  return (
    <HolderSnapshotWidget
      s={t.raw("utilities.holderSnapshot") as HolderSnapshotStrings}
      chains={liveChains
        .filter((c) => c.family === "evm" && c.alchemyNetwork)
        .map((c) => ({ key: c.key, name: t(`chains.${c.key}`) }))}
      locale={locale}
      proHref={`/${locale}/pro`}
    />
  );
}
