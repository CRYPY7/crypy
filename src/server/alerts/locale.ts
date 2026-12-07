import "server-only";
import { eq } from "drizzle-orm";
import { type Locale, isLocale } from "@/i18n/locales";
import { type Db, getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";

/**
 * The site language of the page that made a same-site request (its address starts with /<locale>/), read from the
 * Referer header the browser sends to CRYPY's own API. null when there is none or it isn't a CRYPY language.
 */
export function pageLocale(request: Request, site?: string): Locale | null {
  const referer = request.headers.get("referer");
  if (!referer) return null;
  try {
    const url = new URL(referer);
    if (site && url.origin !== new URL(site).origin) return null;
    const first = url.pathname.split("/")[1] ?? "";
    return isLocale(first) ? first : null;
  } catch {
    return null;
  }
}

/** Alerts and the bot use the language the person last used on the Watchlist page. */
export async function rememberLocale(userId: string, request: Request, db?: Db): Promise<Locale | null> {
  const locale = pageLocale(request);
  if (!locale) return null;
  const database = db ?? (await getDb());
  await database.update(users).set({ locale }).where(eq(users.id, userId));
  return locale;
}
