import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { getChain } from "@/config/chains";
import {
  TOKEN_CREATOR_CHAINS,
  TOKEN_CREATOR_FEES,
  TOKEN_CREATOR_MORE_CHAINS,
  tcChainVisible,
  tcContractDeployed,
} from "@/config/token-creator";
import type { ToolDefinition } from "@/config/tools";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";

/**
 * The Token Creator landing page's own part: the owner-approved fees per network and what a CRYPY token can never do.
 * The links to the create page and "My tokens" appear only once the tool is live.
 */
export async function TokenCreatorLanding({ tool, locale }: { tool: ToolDefinition; locale: Locale }) {
  const t = await getTranslations("tools.token-creator.landing");
  const tc = await getTranslations("chains");
  const soon = (await getTranslations("common.status"))("soon");
  // "testnet": open on test networks only (the page says so above).
  const live = tool.status === "live" || tool.status === "beta" || tool.status === "testnet";
  const never = t.raw("never") as string[];
  return (
    <div className="mt-8 flex max-w-3xl flex-col gap-8">
      {live && (
        <div className="flex flex-wrap gap-3">
          <Link
            href={localePath(locale, "/token-creator/new")}
            prefetch={false}
            className={cn(buttonVariants({ size: "xl" }), "font-semibold")}
          >
            {t("start")}
          </Link>
          <Link
            href={localePath(locale, "/token-creator/mine")}
            prefetch={false}
            className={buttonVariants({ variant: "outline", size: "xl" })}
          >
            {t("mine")}
          </Link>
        </div>
      )}

      <section aria-labelledby="tc-fees">
        <h2 id="tc-fees" className="text-xl font-semibold">
          {t("feesTitle")}
        </h2>
        <p className="mt-2 text-muted-foreground">{t("feesText")}</p>
        <div className="mt-3 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t("network")}
                </th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  {t("standard")}
                </th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  {t("tax")}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...TOKEN_CREATOR_CHAINS, ...TOKEN_CREATOR_MORE_CHAINS].filter(tcChainVisible).map((key) => {
                const fees = TOKEN_CREATOR_FEES[key];
                const chain = getChain(key);
                if (!fees || !chain) return null;
                // A network without the contract yet keeps its approved fee on show, tagged "Coming soon".
                const deployed = tcContractDeployed(key, "factory");
                return (
                  <tr
                    key={key}
                    data-testid={`fee-${key}`}
                    className={cn("border-b last:border-b-0", !deployed && "text-muted-foreground")}
                  >
                    <th scope="row" className="px-4 py-3 text-start font-medium">
                      {tc(key)}
                      {!deployed && (
                        <span className="ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{soon}</span>
                      )}
                    </th>
                    <td className="technical px-4 py-3 text-end">
                      {fees.standard} {chain.nativeSymbol}
                    </td>
                    <td className="technical px-4 py-3 text-end">
                      {fees.tax} {chain.nativeSymbol}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="tc-never">
        <h2 id="tc-never" className="text-xl font-semibold">
          {t("neverTitle")}
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {never.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-1 size-4 shrink-0 text-low" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
