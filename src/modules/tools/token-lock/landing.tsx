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
import { LockChips } from "./chips";
import type { LockChipStrings } from "./strings";

/**
 * The Token and LP Lock landing page's own part: the trust chips, the owner-approved fee per network and what every
 * lock guarantees. The links to the lock form and "My locks" appear only once the tool is live.
 */
export async function TokenLockLanding({ tool, locale }: { tool: ToolDefinition; locale: Locale }) {
  const t = await getTranslations("tools.token-lock");
  const tc = await getTranslations("chains");
  const soon = (await getTranslations("common.status"))("soon");
  // "testnet": open on test networks only (the page says so above).
  const live = tool.status === "live" || tool.status === "beta" || tool.status === "testnet";
  const guarantees = t.raw("landing.guarantees") as string[];
  return (
    <div className="mt-8 flex max-w-3xl flex-col gap-8">
      <LockChips strings={t.raw("chips") as LockChipStrings} />
      {live && (
        <div className="flex flex-wrap gap-3">
          <Link
            href={localePath(locale, "/token-lock/new")}
            prefetch={false}
            className={cn(buttonVariants({ size: "xl" }), "font-semibold")}
          >
            {t("landing.start")}
          </Link>
          <Link
            href={localePath(locale, "/token-lock/mine")}
            prefetch={false}
            className={buttonVariants({ variant: "outline", size: "xl" })}
          >
            {t("landing.mine")}
          </Link>
        </div>
      )}

      <section aria-labelledby="tl-fees">
        <h2 id="tl-fees" className="text-xl font-semibold">
          {t("landing.feesTitle")}
        </h2>
        <p className="mt-2 text-muted-foreground">{t("landing.feesText")}</p>
        <div className="mt-3 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t("landing.network")}
                </th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  {t("landing.fee")}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...TOKEN_CREATOR_CHAINS, ...TOKEN_CREATOR_MORE_CHAINS].filter(tcChainVisible).map((key) => {
                const fees = TOKEN_CREATOR_FEES[key];
                const chain = getChain(key);
                if (!fees || !chain) return null;
                // A network without the contract yet keeps its approved fee on show, tagged "Coming soon".
                const deployed = tcContractDeployed(key, "lock");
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
                      {fees.lock} {chain.nativeSymbol}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="tl-guarantees">
        <h2 id="tl-guarantees" className="text-xl font-semibold">
          {t("landing.guaranteesTitle")}
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {guarantees.map((item) => (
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
