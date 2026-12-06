import { AtSign } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import type { Locale } from "@/i18n/locales";
import { toolPath } from "@/lib/routes";
import { ensNameOf } from "@/server/services/ens";
import { OwnLabel } from "./own-label-lazy";
import type { OwnLabelStrings } from "./own-label-strings";

/**
 * Under an address on its pages: its primary ENS name (F-248, forward-verified) and the visitor's own label (F-014).
 * The ENS name streams in on its own, so a slow Ethereum node never holds the page back.
 */
export async function AddressIdentity({ address, locale }: { address: string; locale: Locale }) {
  const t = await getTranslations("entity");
  return (
    <div className="flex flex-col gap-2">
      <Suspense fallback={null}>
        <EnsName address={address} />
      </Suspense>
      <OwnLabel
        address={address}
        strings={t.raw("label") as OwnLabelStrings}
        bookHref={toolPath(locale, "address-book")}
      />
    </div>
  );
}

async function EnsName({ address }: { address: string }) {
  const name = await ensNameOf(address).catch(() => null);
  if (!name) return null;
  const t = await getTranslations("entity.ens");
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="ens-name">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium" dir="ltr">
        <AtSign className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {name}
      </span>
      <span className="text-muted-foreground">{t("primary")}</span>
    </p>
  );
}
