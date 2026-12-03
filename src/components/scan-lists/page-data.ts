import "server-only";
import { getTranslations } from "next-intl/server";
import { chains } from "@/config/chains";
import type { ListChain } from "./api";

/** Chains a saved list can use (live EVM chains with token balances), with their names. */
export async function listChains(): Promise<ListChain[]> {
  const t = await getTranslations();
  return chains
    .filter((c) => c.family === "evm" && c.status === "live" && c.capabilities.tokenBalances)
    .map((c) => ({ key: c.key, name: t(`chains.${c.key}`), nativeSymbol: c.nativeSymbol }));
}
