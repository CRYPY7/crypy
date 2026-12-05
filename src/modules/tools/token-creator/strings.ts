import type enMessages from "@/../messages/en.json";

/** The Token Creator's texts, read with `t.raw(...)` on the server and passed to client components as props. */
type TokenCreatorMessages = (typeof enMessages)["tools"]["token-creator"];

export type CreateStrings = TokenCreatorMessages["create"];
export type DoneStrings = TokenCreatorMessages["done"];
export type MineStrings = TokenCreatorMessages["mine"];
export type TrustStrings = TokenCreatorMessages["trust"];
export type HelpTexts = TokenCreatorMessages["help"];
export type GuideStrings = TokenCreatorMessages["guide"];

/** The token scanner's own check titles, so "What buyers will see" uses its exact words. */
export type ScannerChecks = (typeof enMessages)["entity"]["tokenSecurity"]["checks"];

export interface ScannerView {
  checks: ScannerChecks;
  /** Owner powers the scanner's source analysis finds in each template. */
  powers: Record<"standard" | "tax", import("@/lib/security/types").OwnerPower[]>;
}
