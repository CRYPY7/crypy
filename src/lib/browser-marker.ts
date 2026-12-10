/**
 * The crypy_js cookie: set by the page's own code, so the server can tell a browser from a program that only downloads
 * pages. The same value for everyone: it identifies nobody.
 */
export const BROWSER_MARKER = "crypy_js";

const marked = () => document.cookie.split("; ").includes(`${BROWSER_MARKER}=1`);

/** Sets the marker; false when this browser refuses cookies. */
export function markBrowser(): boolean {
  if (!marked())
    document.cookie = `${BROWSER_MARKER}=1; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  return marked();
}
