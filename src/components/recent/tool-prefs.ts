/**
 * Favourite and recent tools (F-283), kept only in this browser (localStorage). Never sent anywhere.
 * Ids are checked against the shape of tool ids; callers show only ids of tools that exist.
 */
const KEY = "crypy.tools";
export const MAX_RECENT_TOOLS = 6;
export const MAX_FAVOURITE_TOOLS = 12;
export const toolPrefsEvent = "crypy:tools";

export interface ToolPrefs {
  favourites: string[];
  recent: string[];
}

const ID = /^[a-z0-9-]{2,40}$/;

function ids(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === "string" && ID.test(v)))].slice(0, max);
}

export function parseToolPrefs(raw: string | null): ToolPrefs {
  try {
    const parsed = JSON.parse(raw ?? "{}") as Partial<Record<keyof ToolPrefs, unknown>> | null;
    return {
      favourites: ids(parsed?.favourites, MAX_FAVOURITE_TOOLS),
      recent: ids(parsed?.recent, MAX_RECENT_TOOLS),
    };
  } catch {
    return { favourites: [], recent: [] };
  }
}

export function readToolPrefs(): ToolPrefs {
  try {
    return parseToolPrefs(localStorage.getItem(KEY));
  } catch {
    return { favourites: [], recent: [] };
  }
}

function write(prefs: ToolPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event(toolPrefsEvent));
  } catch {
    // Storage blocked or full: favourites are a convenience only.
  }
}

export function withRecent(prefs: ToolPrefs, id: string): ToolPrefs {
  if (!ID.test(id)) return prefs;
  return { ...prefs, recent: [id, ...prefs.recent.filter((r) => r !== id)].slice(0, MAX_RECENT_TOOLS) };
}

export function withFavourite(prefs: ToolPrefs, id: string, on: boolean): ToolPrefs {
  if (!ID.test(id)) return prefs;
  const rest = prefs.favourites.filter((f) => f !== id);
  return { ...prefs, favourites: on ? [...rest, id].slice(-MAX_FAVOURITE_TOOLS) : rest };
}

export const recordToolVisit = (id: string) => write(withRecent(readToolPrefs(), id));
export const setFavourite = (id: string, on: boolean) => write(withFavourite(readToolPrefs(), id, on));
export const clearRecentTools = () => write({ ...readToolPrefs(), recent: [] });
