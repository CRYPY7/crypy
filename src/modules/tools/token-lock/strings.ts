import type enMessages from "@/../messages/en.json";

/** Token and LP Lock texts, read with `t.raw(...)` on the server and passed to client components as props. */
type TokenLockMessages = (typeof enMessages)["tools"]["token-lock"];

export type LockCreateStrings = TokenLockMessages["create"];
export type LockViewStrings = TokenLockMessages["view"];
export type LockManageStrings = TokenLockMessages["view"]["manage"];
export type LockMineStrings = TokenLockMessages["mine"];
export type LockChipStrings = TokenLockMessages["chips"];
