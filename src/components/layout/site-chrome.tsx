import { Sparkles } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type Locale, localeConfigs, selectableLocales } from "@/i18n/locales";
import { learnPath, localePath, toolPath } from "@/lib/routes";
import type { ToolId } from "@/config/tools";
import { AllToolsButton, LanguageMenu, SearchButton, ThemeToggle } from "./header-controls";
import { UniversalSearch } from "@/components/search/universal-search";
import { getSearchStrings } from "@/components/search/search-strings";
import { ConnectButton } from "@/wallets/connect-button";

export function Logo({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="text-primary">
        <path d="M14 2 25 8v12L14 26 3 20V8z" stroke="currentColor" strokeWidth="2" />
        <path
          d="M9.5 14.5l3 3 6-7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-heading text-xl font-bold tracking-wider" translate="no">
        CRYPY
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export async function SiteHeader({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const searchStrings = await getSearchStrings();

  return (
    <header className="z-40 border-b bg-background lg:sticky lg:top-0 lg:h-16">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:h-full lg:max-w-none lg:flex-nowrap lg:px-5 lg:py-0">
        <Link prefetch={false} data-intent-prefetch="" href={localePath(locale)} className="rounded-md">
          <Logo label={t("nav.homeLink")} />
        </Link>
        <nav aria-label={t("nav.main")} className="hidden items-center gap-1 md:flex md:ms-2 lg:hidden">
          <AllToolsButton label={t("nav.allTools")} />
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={toolPath(locale, "portfolio")}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t("nav.portfolio")}
          </Link>
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={toolPath(locale, "watchlist")}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t("nav.watchlist")}
          </Link>
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={toolPath(locale, "gas-tracker")}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t("nav.gas")}
          </Link>
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={learnPath(locale)}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t("nav.learn")}
          </Link>
        </nav>
        <UniversalSearch
          locale={locale}
          variant="compact"
          strings={{ ...searchStrings, placeholder: t("search.compactPlaceholder") }}
          shortcut={t("toolsDialog.shortcut")}
          className="header-search order-last hidden w-full lg:order-none lg:ms-6 lg:block lg:w-auto lg:max-w-xl lg:min-w-48 lg:flex-1"
        />
        <div className="ms-auto flex shrink-0 items-center gap-2">
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={localePath(locale, "/pro")}
            className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground lg:flex"
          >
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            {t("nav.pro")}
          </Link>
          <SearchButton label={t("search.palette.open")} />
          <LanguageMenu
            current={locale}
            label={t("nav.language")}
            options={selectableLocales.map((config) => ({ code: config.code, nativeName: config.nativeName }))}
          />
          <ThemeToggle label={t("nav.switchTheme")} />
          <ConnectButton label={t("wallet.connect")} connectingLabel={t("wallet.connecting")} />
        </div>
      </div>
    </header>
  );
}

/** The footer's "Popular tools" (task 9): the tools people search for most. */
const POPULAR_TOOLS = [
  "token-security",
  "approval-checker",
  "add-network",
  "gas-tracker",
  "portfolio",
  "tx-checker",
  "contract-reader",
  "holder-snapshot",
  "token-creator",
  "token-lock",
  "site-checker",
] as const satisfies readonly ToolId[];

export async function SiteFooter({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const link = (href: string, label: string) => (
    <li key={href}>
      <Link prefetch={false} data-intent-prefetch="" href={href} className="hover:text-foreground">
        {label}
      </Link>
    </li>
  );
  const heading = "mb-3 font-medium text-foreground";
  const list = "flex flex-col gap-2";
  return (
    <footer className="mt-16 border-t">
      <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {/* Task 9: links to the most-used tools from every page. */}
          <nav aria-label={t("footer.popularTools")} className="col-span-2">
            <p className={heading}>{t("footer.popularTools")}</p>
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {POPULAR_TOOLS.map((id) => link(toolPath(locale, id), t(`tools.${id}.name`)))}
            </ul>
          </nav>
          <nav aria-label={t("nav.footer")}>
            <p className={heading} translate="no">
              CRYPY
            </p>
            <ul className={list}>
              {link(localePath(locale, "/pro"), t("nav.pro"))}
              {link(learnPath(locale), t("nav.learn"))}
              {link(localePath(locale, "/tokens"), t("tokenChecks.nav"))}
              {link(localePath(locale, "/hardware-wallets"), t("nav.hardwareWallets"))}
              {link(localePath(locale, "/status"), t("nav.status"))}
              {link(localePath(locale, "/settings"), t("nav.settings"))}
            </ul>
          </nav>
          <nav aria-label={t("footer.legal")}>
            <p className={heading}>{t("footer.legal")}</p>
            <ul className={list}>
              {link(localePath(locale, "/legal/privacy"), t("footer.privacy"))}
              {link(localePath(locale, "/legal/terms"), t("footer.terms"))}
              {link(localePath(locale, "/legal/risk"), t("footer.risk"))}
            </ul>
          </nav>
        </div>
        <div className="mt-8 flex flex-col gap-3 border-t pt-5">
          <p>
            <span className="sr-only">{t("footer.languages")}: </span>
            {selectableLocales.map((config, index) => (
              <span key={config.code} lang={config.code}>
                {index > 0 && " · "}
                <Link
                  prefetch={false}
                  data-intent-prefetch=""
                  href={localePath(config.code)}
                  hrefLang={config.code}
                  className="hover:text-foreground"
                >
                  {config.nativeName}
                </Link>
              </span>
            ))}
          </p>
          <p>{t("footer.disclaimer")}</p>
        </div>
      </div>
    </footer>
  );
}

/** Shown only on routes of hidden ("planned") languages, which are reachable by URL for RTL testing. */
export async function LanguageNotice({ locale }: { locale: Locale }) {
  if (localeConfigs[locale].status !== "planned") return null;
  const t = await getTranslations("common");
  return (
    // A landmark (aside), so screen-reader users can find it and every part of the page sits in a landmark.
    <aside className="border-b bg-muted px-4 py-2 text-center text-sm">
      <p role="note">{t("languageNotReady")}</p>
    </aside>
  );
}
