import { z } from "zod";

/**
 * What a watched item alerts on (approved boards 39–41). Pure and shared by the browser and the server.
 * Alerts themselves are sent by the background checker (M8 Part 3); these are the person's choices.
 */
/** The largest watchlist (Pro); each plan's own limit is in lib/plans/plans.ts. */
export const MAX_WATCH_ITEMS = 50;
export const MAX_LABEL = 40;

const amount = z.object({
  on: z.boolean(),
  /** Only above this USD value; null = any amount. */
  minUsd: z.number().nonnegative().max(1e12).nullable(),
});

export const addressRulesSchema = z.strictObject({
  sent: amount,
  received: amount,
  approvals: z.strictObject({ on: z.boolean() }),
  valueDrop: z.strictObject({ on: z.boolean(), percent: z.number().int().min(5).max(90) }),
  /** Address poisoning attempts (F-051). Missing on items saved before it existed: see poisoningOn. */
  poisoning: z.strictObject({ on: z.boolean() }).optional(),
});

export const tokenRulesSchema = z.strictObject({
  security: z.strictObject({ on: z.boolean() }),
  liquidity: z.strictObject({ on: z.boolean() }),
  /** New tokens minted (F-064). Missing on items saved before it existed: off (see mintOn). */
  mint: z.strictObject({ on: z.boolean() }).optional(),
  /**
   * A transfer of at least `percent`% of the supply (F-126, Pro only: each round reads the token's Transfer events).
   * Missing on items saved before it existed: off.
   */
  largeTransfer: z.strictObject({ on: z.boolean(), percent: z.number().min(0.01).max(10) }).optional(),
});

export type AddressRules = z.infer<typeof addressRulesSchema>;
export type TokenRules = z.infer<typeof tokenRulesSchema>;

/** The person's own (signed-in) wallet: every outgoing transfer, incoming above $100, new approvals. */
export const ownWalletDefaults: AddressRules = {
  sent: { on: true, minUsd: null },
  received: { on: true, minUsd: 100 },
  approvals: { on: true },
  valueDrop: { on: false, percent: 20 },
  poisoning: { on: true },
};

/** Someone else's wallet: big moves only. */
export const watchOnlyDefaults: AddressRules = {
  sent: { on: true, minUsd: 1000 },
  received: { on: true, minUsd: 1000 },
  approvals: { on: false },
  valueDrop: { on: false, percent: 20 },
  poisoning: { on: false },
};

/**
 * Are poisoning alerts on? Items saved before the choice existed follow their approvals choice, which is on by default
 * for the person's own wallet and off for others' (the same split as the new defaults).
 */
export const poisoningOn = (rules: AddressRules) => rules.poisoning?.on ?? rules.approvals.on;

export const tokenDefaults: TokenRules = { security: { on: true }, liquidity: { on: true }, mint: { on: true } };

/** Are new-mint alerts on? Items saved before the choice existed: off (it wasn't offered when they were added). */
export const mintOn = (rules: TokenRules) => rules.mint?.on ?? false;

/** Large-transfer thresholds offered, in % of the supply (F-126). */
export const LARGE_TRANSFER_PERCENTS = [0.1, 0.5, 1, 2, 5] as const;
export const DEFAULT_LARGE_TRANSFER_PERCENT = 1;

/** Are large-transfer alerts on? Off unless chosen (Pro only). */
export const largeTransferOn = (rules: TokenRules) => rules.largeTransfer?.on ?? false;

export const watchItemInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("address"),
    target: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    label: z.string().max(200).default(""),
    rules: addressRulesSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("token"),
    chain: z.string().regex(/^[a-z0-9-]{2,20}$/),
    target: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    label: z.string().max(200).default(""),
    rules: tokenRulesSchema.optional(),
  }),
]);

export const watchItemPatch = z.strictObject({
  label: z.string().max(200).optional(),
  /** "Mute this wallet": no alerts for it until unmuted. */
  muted: z.boolean().optional(),
  rules: z.union([addressRulesSchema, tokenRulesSchema]).optional(),
});

export type WatchItemInput = z.infer<typeof watchItemInput>;

export interface WatchItem {
  id: string;
  kind: "address" | "token";
  /** "" for addresses (watched on every supported chain). */
  chain: string;
  target: string;
  label: string;
  rules: AddressRules | TokenRules;
  muted: boolean;
  createdAt: string;
}
