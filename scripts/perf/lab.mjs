#!/usr/bin/env node
// Page speed in the lab, the way Lighthouse's mobile test measures it, with the Chromium that Playwright already
// installed (no download): a phone screen, 4x slower CPU, slow 4G (150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up).
// Each page is opened fresh (empty cache) RUNS times; the median of each metric is printed, plus an estimated score
// from Lighthouse 10's mobile curves for FCP, LCP, TBT and CLS (Speed Index left out and its weight spread over the
// others). The estimate is a guide for before/after comparisons, not a Lighthouse score.
//
//   node scripts/perf/lab.mjs http://localhost:3200 /en/address/0x… /en/tx/0x…?chain=ethereum
//   RUNS=5 node scripts/perf/lab.mjs …
import { chromium, devices } from "@playwright/test";

const [base, ...paths] = process.argv.slice(2);
if (!base || paths.length === 0) {
  console.log("usage: node scripts/perf/lab.mjs <base url> <path> [path…]");
  process.exit(1);
}
const RUNS = Number(process.env.RUNS ?? 3);

// Lighthouse 10 mobile scoring: [p10, median, weight]. Speed Index (weight 10) is not measured here.
const CURVES = { fcp: [1800, 3000, 10], lcp: [2500, 4000, 25], tbt: [200, 600, 30], cls: [0.1, 0.25, 25] };

function erfc(x) {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
    Math.exp(-x * x);
  return x >= 0 ? y : 2 - y;
}
/** Lighthouse's log-normal score: 0.9 at p10, 0.5 at the median. */
function curveScore(value, p10, median) {
  if (value <= 0) return 1;
  const sigma = Math.abs(Math.log(p10 / median)) / (Math.SQRT2 * 0.9061938024368232);
  const z = Math.log(value / median) / (sigma * Math.SQRT2);
  return Math.min(1, Math.max(0, erfc(z) / 2));
}
function estimate(m) {
  let total = 0;
  let weights = 0;
  for (const [key, [p10, median, weight]] of Object.entries(CURVES)) {
    total += curveScore(m[key], p10, median) * weight;
    weights += weight;
  }
  return Math.round((total / weights) * 100);
}
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const browser = await chromium.launch();
for (const path of paths) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ ...devices["Moto G4"] });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    let scriptBytes = 0;
    const scripts = new Set();
    cdp.on("Network.responseReceived", (e) => {
      if (e.type === "Script") scripts.add(e.requestId);
    });
    cdp.on("Network.loadingFinished", (e) => {
      if (scripts.has(e.requestId)) scriptBytes += e.encodedDataLength;
    });
    await page.addInitScript(() => {
      const w = /** @type {any} */ (window);
      w.__lab = { lcp: 0, cls: 0, longTasks: [] };
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lab.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) w.__lab.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lab.longTasks.push([e.startTime, e.duration]);
      }).observe({ type: "longtask", buffered: true });
    });
    const started = Date.now();
    await page.goto(base + path, { waitUntil: "load", timeout: 120_000 });
    // Settle: Lighthouse waits for the network and CPU to go quiet; 5 s after load is close for these pages.
    await page.waitForTimeout(5_000);
    const m = await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
      // Total Blocking Time: the part of each long task over 50 ms, between FCP and the end of the measurement.
      const tbt = w.__lab.longTasks
        .filter(([start]) => start >= fcp)
        .reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0);
      return { fcp, lcp: w.__lab.lcp || fcp, tbt, cls: w.__lab.cls };
    });
    runs.push({ ...m, js: scriptBytes, total: Date.now() - started });
    await context.close();
  }
  const pick = (key) => median(runs.map((r) => r[key]));
  const m = { fcp: pick("fcp"), lcp: pick("lcp"), tbt: pick("tbt"), cls: pick("cls"), js: pick("js") };
  console.log(
    `${path}\n  FCP ${Math.round(m.fcp)} ms · LCP ${Math.round(m.lcp)} ms · TBT ${Math.round(m.tbt)} ms · ` +
      `CLS ${m.cls.toFixed(3)} · JS ${Math.round(m.js / 1024)} KB · estimated score ${estimate(m)} ` +
      `(median of ${RUNS}; scores per run: ${runs.map(estimate).join(", ")})`,
  );
}
await browser.close();
