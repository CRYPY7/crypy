import type { Metadata } from "next";
import { type Locale, isLocale, localeConfigs, selectableLocales } from "@/i18n/locales";
import { localePath } from "@/lib/routes";

/**
 * Canonical URL, language alternates (hreflang) and indexing rules for a page.
 * Unreviewed languages are not indexed, so search engines only show finished translations.
 */
export function pageAlternates(locale: Locale, path = ""): Pick<Metadata, "alternates" | "robots"> {
  const languages = Object.fromEntries(
    selectableLocales
      .filter((config) => config.status === "complete")
      .map((config) => [config.code, localePath(config.code, path)]),
  );
  return {
    alternates: {
      canonical: localePath(locale, path),
      languages: { ...languages, "x-default": localePath("en", path) },
    },
    robots: localeConfigs[locale].status === "complete" ? undefined : { index: false, follow: true },
  };
}

/**
 * Result pages (an address, a transaction, a live token scan): endless and made per visit, so never indexed, but their
 * links may be followed. The canonical URL is the page itself (task 9: they used to inherit the homepage's).
 */
export function resultPageMeta(locale: string, path: string): Pick<Metadata, "alternates" | "robots"> {
  return {
    alternates: { canonical: localePath(isLocale(locale) ? locale : "en", path) },
    robots: { index: false, follow: true },
  };
}

/** Robots rule for a language that isn't indexed yet (the layout's default for every page in it). */
export function localeRobots(locale: Locale): Pick<Metadata, "robots"> {
  return localeConfigs[locale].status === "complete" ? {} : { robots: { index: false, follow: true } };
}
