import "server-only";
import { serverEnv } from "@/server/env";
import { getAddress } from "viem";
import { tcChain, tcExplorerLink } from "./networks";
import type { CreatedToken } from "./store";

/** Explorer (Etherscan / BscScan) verification is on: the setting and a key. */
export function explorerVerifyOn(): boolean {
  return serverEnv.TOKEN_CREATOR_EXPLORER_VERIFY === "on" && Boolean(serverEnv.ETHERSCAN_API_KEY);
}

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
    /** The token's page on Sourcify (shown as a link only once Sourcify says "verified"). */
    sourcifyUrl: string;
    /** The token's code tab on the explorer (BscScan, Etherscan …); "" on an unknown network. */
    explorerUrl: string;
  };
}

export function viewOf(row: CreatedToken): CreatedTokenView {
  const chain = tcChain(row.chain);
  const explorer =
    !explorerVerifyOn() || row.explorer === "off"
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
      sourcifyUrl: chain ? `https://repo.sourcify.dev/${chain.evmChainId}/${getAddress(row.token)}` : "",
      explorerUrl: chain ? `${tcExplorerLink(chain, "address", getAddress(row.token))}#code` : "",
    },
  };
}
