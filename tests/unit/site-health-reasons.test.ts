import { beforeEach, describe, expect, it } from "vitest";
import { expiryText } from "@/lib/approvals/expiry";
import { drainOutcomes, noteHiddenError, observe, resetOutcomes } from "@/server/outcomes/record";

const HIDDEN =
  "An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details.";
const fail = (message: string) => () => Promise.reject(new Error(message));
const full = () => ({ outcome: "full" as const, reasons: [] });
const reasons = () => drainOutcomes().map((o) => [o.tool, o.tally.errors, Object.keys(o.tally.reasons)]);

describe("Permit2 end dates", () => {
  const texts = { expires: "expires {date}", never: "never" };
  it("shows a normal date, and 'never' for the largest value apps use (it crashed the page)", () => {
    expect(expiryText(Date.UTC(2027, 0, 15, 12) / 1000, "en", texts)).toBe("expires Jan 15, 2027");
    expect(expiryText(2 ** 48 - 1, "en", texts)).toBe("never");
    expect(expiryText(Number.NaN, "en", texts)).toBe("never");
  });
});

describe("reasons Next.js hides in production", () => {
  beforeEach(() => resetOutcomes());

  it("counts the real, cleaned reason noted just before", async () => {
    noteHiddenError("token-security", new Error(`no answer for 0x${"ab".repeat(20)} from https://node.example/key`));
    await expect(observe("token-security", fail(HIDDEN), full)).rejects.toThrow(HIDDEN);
    expect(reasons()).toEqual([["token-security", 1, ["Error: no answer for 0x… from <url>"]]]);
  });

  it("leaves other tools, old notes and readable errors alone", async () => {
    noteHiddenError("transaction", new Error("other tool"));
    noteHiddenError("token-security", new Error("long ago"), Date.now() - 60_000);
    await observe("token-security", fail(HIDDEN), full).catch(() => {});
    await observe("transaction", fail("readable"), full).catch(() => {});
    expect(JSON.stringify(reasons())).not.toMatch(/other tool|long ago/);
  });
});
