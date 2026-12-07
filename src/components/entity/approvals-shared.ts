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

/**
 * The plain-words line under an approval's spender (X-15 Permit2, F-158 approve-all), as a message key: what this
 * kind of permission lets the spender do. `permit2` lists the Permit2 deployments (lower case). Texts only, no reads.
 */
export function approvalNoteKey(
  kind: "token" | "nft-all" | "nft-one" | "permit2",
  spender: string,
  permit2: readonly string[],
): "permit2Note" | "permit2HubNote" | "nftAllNote" | null {
  if (kind === "permit2") return "permit2Note";
  if (kind === "nft-all") return "nftAllNote";
  if (kind === "token" && permit2.includes(spender.toLowerCase())) return "permit2HubNote";
  return null;
}
