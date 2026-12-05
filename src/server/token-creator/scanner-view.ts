import "server-only";
import type { TokenKind } from "@/config/token-creator";
import type { OwnerPower } from "@/lib/security/types";
import { standardTokenAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { type AbiEntry, powersFromSource } from "@/server/chains/evm/security/source";
import sourceBundle from "./sources.generated.json";
import templates from "./templates.generated.json";

/**
 * The owner powers CRYPY's token scanner finds in each template, by the same source analysis it runs on a verified
 * token (powersFromSource over the template's ABI and published source). Used by "What buyers will see" on step 3.
 */
export function templatePowers(): Record<TokenKind, OwnerPower[]> {
  const all = sourceBundle.sources as Record<string, string>;
  const of = (id: keyof typeof templates.templates, abi: readonly unknown[]) => {
    const sources = Object.fromEntries(templates.templates[id].sources.map((path) => [path, all[path] ?? ""]));
    return powersFromSource(abi as AbiEntry[], sources).map((p) => p.power);
  };
  return { standard: of("CRYPY_STANDARD_V1", standardTokenAbi), tax: of("CRYPY_TAX_V1", taxTokenAbi) };
}
