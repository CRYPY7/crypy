import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveLimiter, combineLimiters, createRateLimiter, pageLimiter } from "@/server/rate-limit";

describe("rate limits with a minute and a day window (U8)", () => {
  it("allows a request only when every window allows it", () => {
    const check = combineLimiters(
      createRateLimiter({ limit: 3, windowMs: 60_000 }),
      createRateLimiter({ limit: 5, windowMs: 86_400_000 }),
    );
    const t = 1_000_000;
    expect([1, 2, 3].map(() => check("a", t).allowed)).toEqual([true, true, true]);
    expect(check("a", t).allowed).toBe(false);
    // A new minute: the minute window allows again, but the day window is used up after 5.
    expect(check("a", t + 61_000).allowed).toBe(true);
    const last = check("a", t + 61_000);
    expect(last.allowed).toBe(false);
    expect(last.retryAfterSeconds).toBeGreaterThan(60);
    expect(check("b", t).allowed).toBe(true);
  });

  it("result pages: 20 a minute per visitor", () => {
    const t = 5_000_000;
    let allowed = 0;
    for (let i = 0; i < 30; i++) if (pageLimiter("visitor-u8", t).allowed) allowed += 1;
    expect(allowed).toBe(20);
  });

  it("portfolio history and profit and loss: 60 a minute and 2,000 a day per visitor (release check)", () => {
    const t = 7_000_000;
    let minute = 0;
    for (let i = 0; i < 61; i++) if (archiveLimiter("visitor-archive-a", t).allowed) minute += 1;
    expect(minute).toBe(60);
    let day = 0;
    for (let m = 0; m < 34; m++)
      for (let i = 0; i < 60; i++) if (archiveLimiter("visitor-archive-b", t + m * 61_000).allowed) day += 1;
    expect(day).toBe(2_000);
  });

  describe("browser test runs", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("widen the minute limit for the test addresses only", () => {
      vi.stubEnv("CRYPY_TEST_NO_DAILY_CAPS", "1");
      const t = 9_000_000;
      const count = (key: string) => {
        let allowed = 0;
        for (let i = 0; i < 80; i++) if (pageLimiter(key, t).allowed) allowed += 1;
        return allowed;
      };
      expect(count("203.0.113.7")).toBe(60);
      // A real visitor keeps 20 a minute even if the switch were set by mistake.
      expect(count("198.51.100.7")).toBe(20);
    });
  });
});
