import { describe, expect, it } from "vitest";
import { findCheck } from "@/lib/health/checks";
import { runDue } from "@/server/health/runner";

const website = findCheck("website")!;
const database = { ...findCheck("database")!, slowMs: 40 };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("the database check runs alone, after the others", () => {
  it("starts only when the other checks are done", async () => {
    const order: string[] = [];
    await runDue([database, website], {
      website: async () => {
        await wait(20);
        order.push("website done");
      },
      database: async () => {
        order.push("database starts");
      },
    });
    expect(order).toEqual(["website done", "database starts"]);
  });

  it("measures a slow answer once more, and stays slow when it is slow again", async () => {
    let calls = 0;
    const once = await runDue([database], { database: async () => (calls++ === 0 ? wait(80) : undefined) });
    expect(once).toMatchObject([{ check: "database", status: "ok" }]);
    expect(await runDue([database], { database: () => wait(80) })).toMatchObject([{ status: "slow" }]);
  });

  it("reports a failure at once, without hiding it behind a second try", async () => {
    let calls = 0;
    const results = await runDue([database], {
      database: async () => {
        calls++;
        throw new Error("connection refused");
      },
    });
    expect(results).toMatchObject([{ status: "fail", detail: "connection refused" }]);
    expect(calls).toBe(1);
  });
});
