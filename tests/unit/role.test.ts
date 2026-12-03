import { describe, expect, it } from "vitest";
import { rateShare } from "@/server/role";

describe("rate share per service (S4)", () => {
  it("takes 0.05–1, anything else means the whole limit", () => {
    expect(rateShare(undefined)).toBe(1);
    expect(rateShare("0.7")).toBe(0.7);
    expect(rateShare("0.3")).toBe(0.3);
    expect(rateShare("0.01")).toBe(0.05);
    expect(rateShare("2")).toBe(1);
    expect(rateShare("-1")).toBe(1);
    expect(rateShare("abc")).toBe(1);
  });

  it("the website's and the worker's shares stay within the providers' limits together", () => {
    // Alchemy: 250 CU/s of the plan's 300; GoPlus: 30 calls a minute (units in scripts/server/app-unit.sh).
    const web = rateShare("0.7");
    const worker = rateShare("0.3");
    expect(Math.round(250 * web) + Math.round(250 * worker)).toBeLessThanOrEqual(250);
    expect(Math.round(30 * web) + Math.round(30 * worker)).toBeLessThanOrEqual(30);
  });
});

describe("server scripts for the worker service (S4)", async () => {
  const { readFileSync } = await import("node:fs");
  const units = readFileSync("scripts/server/app-unit.sh", "utf8");
  const update = readFileSync("scripts/server/update.sh", "utf8");

  it("the website and the worker each get their role and share; the worker listens on this machine only", () => {
    expect(units).toMatch(/Environment=CRYPY_ROLE=web\nEnvironment=CRYPY_RATE_SHARE=0\.7/);
    expect(units).toMatch(/Environment=CRYPY_ROLE=worker\nEnvironment=CRYPY_RATE_SHARE=0\.3/);
    expect(units).toContain("next start --hostname 127.0.0.1 --port 3100");
    expect(units).toContain("/etc/systemd/system/crypy-worker.service");
  });

  it("update.sh names the worker only once it answers, and otherwise leaves the work with the website", () => {
    const start = update.indexOf("systemctl restart crypy-worker");
    const named = update.indexOf("write_file .crypy-worker worker");
    expect(start).toBeGreaterThan(update.indexOf('write_file .crypy-worker "$NEW_PORT"'));
    expect(named).toBeGreaterThan(update.indexOf("127.0.0.1:3100/robots.txt"));
    expect(update.slice(named)).toContain("the website (port $NEW_PORT) keeps running it");
  });
});
