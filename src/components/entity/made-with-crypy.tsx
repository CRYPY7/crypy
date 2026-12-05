import "server-only";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/entity/entity-parts";
import { madeWithCrypy } from "@/server/token-creator/made-with";

/**
 * "Made with CRYPY Token Creator (template: …)" on the token page, only when the token comes from one of CRYPY's
 * factories (its TokenCreated event) AND its code is the template's (server/token-creator/made-with.ts). A fact about
 * the code, not an endorsement: the text says the normal checks below still apply. Renders nothing otherwise, and on
 * any read failure.
 */
export async function MadeWithCrypyLine({ chain, address }: { chain: string; address: string }) {
  const made = await madeWithCrypy(chain, address).catch(() => null);
  if (!made) return null;
  const t = await getTranslations("entity.token.madeWith");
  const parts = [
    t(made.kind === "tax" ? "kindTax" : "kindStandard"),
    t(made.capped ? "capped" : "fixed"),
    ...(made.burnable ? [t("burnable")] : []),
  ];
  return <Notice title={t("title", { template: parts.join(", ") })}>{t("text")}</Notice>;
}
