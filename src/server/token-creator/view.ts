import "server-only";
import { getChain } from "@/config/chains";
import { serverEnv } from "@/server/env";
import type { CreatedToken } from "./store";

/** A created token as pages and APIs show it (JSON-safe; addresses checksummed by the page). */
export interface CreatedTokenView {
  chain: string;
  token: string;
  creator: string;
  kind: "standard" | "tax";
  txHash: string;
  block: string;
  createdAt: string;
  feePaid: string;
  passUsed: boolean;
  verification: {
    sourcify: "pending" | "verified" | "failed";
    /** null: explorer verification is off on this server. */
    explorer: "pending" | "verified" | "failed" | null;
    explorerName: string;
  };
}

export function viewOf(row: CreatedToken): CreatedTokenView {
  const chain = getChain(row.chain);
  const explorerOn = serverEnv.TOKEN_CREATOR_EXPLORER_VERIFY === "on" && Boolean(serverEnv.ETHERSCAN_API_KEY);
  const explorer =
    !explorerOn || row.explorer === "off"
      ? null
      : row.explorer === "verified"
        ? "verified"
        : row.explorer === "failed"
          ? "failed"
          : "pending";
  return {
    chain: row.chain,
    token: row.token,
    creator: row.creator,
    kind: row.kind === "tax" ? "tax" : "standard",
    txHash: row.txHash,
    block: String(row.block),
    createdAt: row.createdAt.toISOString(),
    feePaid: row.feePaid,
    passUsed: row.passUsed,
    verification: {
      sourcify: row.sourcify === "verified" ? "verified" : row.sourcify === "failed" ? "failed" : "pending",
      explorer,
      explorerName: chain?.explorer.name ?? "",
    },
  };
}
