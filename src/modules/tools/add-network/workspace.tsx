import "server-only";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { liveChains } from "@/config/chains";
import { CHAINLIST_SOURCE } from "@/lib/chainlist/build";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { chainListDate, popularChains } from "@/server/chainlist/list";
import type { AddToWalletStrings } from "@/wallets/add-to-wallet";
import { NetworkFinder } from "./finder";
import { type AddNetworkStrings, ChainMark, type SupportedNetwork } from "./shared";

/** CRYPY's networks with their translated names and own public nodes (first in each network's node list). */
export async function supportedNetworks(): Promise<SupportedNetwork[]> {
  const t = await getTranslations();
  return liveChains
    .filter((c) => c.family === "evm" && c.evmChainId)
    .map((c) => ({ id: c.evmChainId, key: c.key, name: t(`chains.${c.key}`), rpcs: [...c.publicRpcUrls] }));
}

/** Strings shared by the finder and the network pages. */
export async function addNetworkStrings() {
  const t = await getTranslations();
  return {
    s: t.raw("utilities.addNetwork") as AddNetworkStrings,
    add: t.raw("wallet.add") as AddToWalletStrings,
    copy: { copy: t("entity.copy"), copied: t("entity.copied") },
  };
}

export const POPULAR_TILES = 12;

/**
 * Add Network (X-03, task 7): the popular networks as tiles (each with its own page), then every EVM network from
 * the public chain list in a searchable list that loads when the page opens. CRYPY's own networks are marked as
 * supported; the others are shown as the public list gives them, with their nodes checked before one is added.
 */
export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const [strings, supported] = await Promise.all([addNetworkStrings(), supportedNetworks()]);
  const { s } = strings;
  const byId = new Map(supported.map((n) => [n.id, n]));
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="popular-networks" className="flex flex-col gap-3">
        <h2 id="popular-networks" className="text-lg font-semibold">
          {s.popularTitle}
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" data-testid="popular-networks">
          {popularChains.slice(0, POPULAR_TILES).map((chain) => {
            const own = byId.get(chain.id);
            return (
              <li key={chain.id}>
                <Link
                  href={localePath(locale, `/tools/add-network/${chain.slug}`)}
                  prefetch={false}
                  className="flex items-center gap-2 rounded-xl border bg-card p-3 hover:bg-muted"
                >
                  <ChainMark chain={chain} keyOf={(id) => byId.get(id)?.key} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{own?.name ?? chain.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {s.chainId} {chain.id}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="all-networks" className="flex flex-col gap-3">
        <h2 id="all-networks" className="text-lg font-semibold">
          {s.allTitle}
        </h2>
        <NetworkFinder {...strings} supported={supported} listDate={chainListDate} locale={locale} />
      </section>

      <div className="rounded-2xl border border-high/40 p-4 text-sm sm:p-5">
        <h2 className="mb-1 font-semibold">{s.safetyTitle}</h2>
        <p className="text-muted-foreground">{s.safety}</p>
      </div>
      <p className="text-sm text-muted-foreground">
        {s.tokens}{" "}
        <Link href={localePath(locale, "/tools/token-security")} className="text-primary underline underline-offset-2">
          {s.tokensLink}
        </Link>
      </p>
      <p className="text-xs text-muted-foreground" data-testid="chainlist-credit">
        {t("utilities.addNetwork.credit", { date: chainListDate })}{" "}
        <a
          href={CHAINLIST_SOURCE.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2"
        >
          {CHAINLIST_SOURCE.name}
        </a>
      </p>
    </div>
  );
}
