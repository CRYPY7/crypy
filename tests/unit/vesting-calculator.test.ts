import { describe, expect, it } from "vitest";
import { toPlain } from "@/lib/math/decimal";
import { addMonths, unlockedOn, vestingCalc, type VestingInput } from "@/modules/tools/vesting-calculator/vesting";

const base: VestingInput = {
  amount: "1200",
  start: "2027-01-31",
  cliffMonths: "3",
  totalMonths: "12",
  atStart: "10",
  release: "monthly",
};
const ok = (input: VestingInput) => {
  const res = vestingCalc(input);
  if (!res.ok) throw new Error(JSON.stringify(res.errors));
  return res.value;
};
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);

describe("vesting calculator", () => {
  it("adds calendar months and keeps the last day of shorter months", () => {
    expect(new Date(addMonths(utc("2027-01-31"), 1)).toISOString().slice(0, 10)).toBe("2027-02-28");
    expect(new Date(addMonths(utc("2028-01-31"), 1)).toISOString().slice(0, 10)).toBe("2028-02-29");
    expect(new Date(addMonths(utc("2027-01-15"), 13)).toISOString().slice(0, 10)).toBe("2028-02-15");
  });

  it("unlocks a part at the start, nothing more until the cliff, then equal steps", () => {
    const v = ok(base);
    expect(toPlain(v.atStart)).toBe("120");
    expect(toPlain(v.perMonth!)).toBe("120");
    expect(v.cliffEnd).toBe("2027-04-30");
    expect(v.end).toBe("2028-01-31");
    expect(v.rows).toHaveLength(13);
    expect(v.rows.slice(0, 4).map((r) => toPlain(r.total))).toEqual(["120", "120", "120", "120"]);
    expect(toPlain(v.rows[4]!.total)).toBe("240");
    expect(toPlain(v.rows[4]!.released)).toBe("120");
    expect(toPlain(v.rows[12]!.total)).toBe("1200");
    expect(toPlain(v.rows[12]!.percent)).toBe("100");
    const released = v.rows.reduce((sum, r) => sum + Number(toPlain(r.released)), 0);
    expect(released).toBe(1200);
  });

  it("checks any date: steps count whole months, the straight line every second", () => {
    const v = ok(base);
    expect(toPlain(unlockedOn(v, "monthly", utc("2026-12-01")))).toBe("0");
    expect(toPlain(unlockedOn(v, "monthly", utc("2027-03-01")))).toBe("120");
    expect(toPlain(unlockedOn(v, "monthly", utc("2027-05-30")))).toBe("120");
    expect(toPlain(unlockedOn(v, "monthly", utc("2027-05-31")))).toBe("240");
    expect(toPlain(unlockedOn(v, "monthly", utc("2030-01-01")))).toBe("1200");
    const half = (utc("2027-04-30") + utc("2028-01-31")) / 2;
    expect(Number(toPlain(unlockedOn(v, "linear", half)))).toBeCloseTo(660, 6);
  });

  it("treats a cliff as long as the schedule as a plain time lock", () => {
    const v = ok({ ...base, cliffMonths: "12", atStart: "" });
    expect(v.perMonth).toBeNull();
    expect(toPlain(v.rows[11]!.total)).toBe("0");
    expect(toPlain(v.rows[12]!.total)).toBe("1200");
  });

  it("keeps exact decimals for amounts that don't divide evenly", () => {
    const v = ok({ ...base, amount: "100", cliffMonths: "0", totalMonths: "3", atStart: "" });
    expect(toPlain(v.rows[1]!.total)).toBe("33.333333333333333333");
    expect(toPlain(v.rows[3]!.total)).toBe("100");
  });

  it("refuses impossible input", () => {
    expect(vestingCalc({ ...base, start: "", totalMonths: "0", cliffMonths: "13", atStart: "120" })).toEqual({
      ok: false,
      errors: { start: "date", totalMonths: "total-range", atStart: "over-100" },
    });
    expect(vestingCalc({ ...base, cliffMonths: "13" })).toEqual({ ok: false, errors: { cliffMonths: "cliff-range" } });
    expect(vestingCalc({ ...base, totalMonths: "1.5" })).toEqual({ ok: false, errors: { totalMonths: "whole" } });
    expect(vestingCalc({ ...base, totalMonths: "601" })).toEqual({ ok: false, errors: { totalMonths: "total-range" } });
  });
});
