import type enMessages from "@/../messages/en.json";

/** The Token Creator's texts, read with `t.raw(...)` on the server and passed to client components as props. */
type TokenCreatorMessages = (typeof enMessages)["tools"]["token-creator"];

export type CreateStrings = TokenCreatorMessages["create"];
export type DoneStrings = TokenCreatorMessages["done"];
export type MineStrings = TokenCreatorMessages["mine"];
export type TrustStrings = TokenCreatorMessages["trust"];
