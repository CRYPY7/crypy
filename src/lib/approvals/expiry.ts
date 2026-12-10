/** An end date past this year is shown as "never expires" (dates past the year 275760 can't be formatted at all). */
const FAR_YEAR_S = Date.UTC(3000, 0, 1) / 1000;

/**
 * When a Permit2 allowance ends. Apps ask for the largest value (2^48 − 1, about 8.9 million years) to mean "forever";
 * formatting it as a date crashed the whole approvals page ("RangeError: Invalid time value", site health 2026-12-10).
 */
export function expiryText(expiresAt: number, locale: string, texts: { expires: string; never: string }): string {
  if (!Number.isFinite(expiresAt) || expiresAt >= FAR_YEAR_S) return texts.never;
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  return texts.expires.replace("{date}", () => date.format(expiresAt * 1000));
}
