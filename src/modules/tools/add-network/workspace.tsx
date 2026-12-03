import "server-only";
import { getTranslations } from "next-intl/server";
import { ChainIcon } from "@/components/chain-icon";
import { CopyButton } from "@/components/entity/copy-button";
import { liveChains } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { AddToWallet, type AddToWalletStrings } from "@/wallets/add-to-wallet";
import Link from "next/link";

/**
 * Add Network (X-03): every network CRYPY supports, with the details a wallet needs and a button that asks the wallet
 * to add (or select) it. The details are CRYPY's own chain list: free public nodes, the official explorer.
 */
export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const s = (key: string) => t(`utilities.addNetwork.${key}`);
  const add = t.raw("wallet.add") as AddToWalletStrings;
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid gap-4 md:grid-cols-2">
        {liveChains.map((chain) => {
          const rows: [string, string][] = [
            [s("networkName"), chain.name],
            [s("rpc"), chain.publicRpcUrls[0] ?? ""],
            [s("chainId"), String(chain.evmChainId)],
            [s("symbol"), chain.nativeSymbol],
            [s("explorer"), chain.explorer.url],
          ];
          return (
            <li
              key={chain.key}
              className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:p-5"
              data-testid={`network-${chain.key}`}
            >
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <ChainIcon chain={chain.key} size={22} />
                {t(`chains.${chain.key}`)}
              </h2>
              <dl className="flex flex-col gap-2 text-sm">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex items-center gap-2">
                    <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
                    <dd className="flex min-w-0 flex-1 items-center gap-2">
                      <span dir="ltr" className="technical min-w-0 flex-1 truncate" title={value}>
                        {value}
                      </span>
                      <CopyButton value={value} label={t("entity.copy")} copiedLabel={t("entity.copied")} />
                    </dd>
                  </div>
                ))}
              </dl>
              <AddToWallet chain={chain.key} strings={add} variant="primary" />
              {chain.evmChainId === 1 && <p className="text-xs text-muted-foreground">{s("builtIn")}</p>}
            </li>
          );
        })}
      </ul>
      <div className="rounded-2xl border border-high/40 p-4 text-sm sm:p-5">
        <h2 className="mb-1 font-semibold">{s("safetyTitle")}</h2>
        <p className="text-muted-foreground">{s("safety")}</p>
      </div>
      <p className="text-sm text-muted-foreground">
        {s("tokens")}{" "}
        <Link href={localePath(locale, "/tools/token-security")} className="text-primary underline underline-offset-2">
          {s("tokensLink")}
        </Link>
      </p>
    </div>
  );
}
