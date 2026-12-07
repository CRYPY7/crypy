import { describe, expect, it } from "vitest";
import { parsePendingSeen, vanishedVerdict } from "@/lib/tx/vanished";

/** F-031: replaced or dropped, told from evidence (the sender's nonce), never guessed. */
describe("a pending transaction the network forgot", () => {
  const seen = { from: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045", nonce: 41, seenAt: 1 };

  it("is replaced once the sender's nonce has moved past it", () => {
    expect(vanishedVerdict(seen, 42)?.verdict).toBe("replaced");
    expect(vanishedVerdict(seen, 100)?.verdict).toBe("replaced");
  });

  it("is dropped while its nonce is still unused", () => {
    expect(vanishedVerdict(seen, 41)?.verdict).toBe("dropped");
    expect(vanishedVerdict(seen, 3)?.verdict).toBe("dropped");
  });

  it("refuses malformed saved facts", () => {
    expect(vanishedVerdict({ ...seen, from: "nope" }, 42)).toBeNull();
    expect(vanishedVerdict(seen, -1)).toBeNull();
    expect(parsePendingSeen({ from: "0xD8DA6BF26964aF9D7eEd9e03E53415D37aA96045", nonce: 41, seenAt: 5 })).toEqual({
      from: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
      nonce: 41,
      seenAt: 5,
    });
    expect(parsePendingSeen({ from: "0x1", nonce: 41, seenAt: 5 })).toBeNull();
    expect(parsePendingSeen({ ...seen, nonce: 1.5 })).toBeNull();
    expect(parsePendingSeen("x")).toBeNull();
  });
});
