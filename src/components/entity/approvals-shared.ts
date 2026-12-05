export type ApprovalsStrings = Record<string, string>;

export interface ApprovalsChainInfo {
  key: string;
  id: number;
  name: string;
  coin: string;
}

/** "{count} things" → "3 things". Plain placeholders only (plurals are picked by key). */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Long NFT item ids (some collections use hashes as ids) are shortened for display. */
export const shortItemId = (id: string) => (id.length > 12 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id);
