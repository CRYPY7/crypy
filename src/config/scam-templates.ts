import type { ScamTemplate } from "@/lib/security/scam-clone";
import data from "./scam-templates.json";

/**
 * Known honeypot templates (F-193), built by `scripts/build-scam-templates.mjs` only from tokens Honeypot.is flagged
 * as honeypots (GoPlus checked as well), each with its evidence and date. Regenerate to grow the list.
 */
export const scamTemplatesBuiltAt: string = data.generatedAt;
export const scamTemplates: readonly ScamTemplate[] = data.templates as ScamTemplate[];
