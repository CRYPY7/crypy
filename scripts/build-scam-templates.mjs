#!/usr/bin/env node
/**
 * Builds `src/config/scam-templates.json` for the scam-clone check (F-193) from verifiable sources only.
 *
 * 1. Recent liquidity pools of PancakeSwap v2 (BNB Chain) and Uniswap v2 (Ethereum), read from each factory's
 *    allPairs list on free public nodes. The token on the other side of WBNB/WETH/USDT/USDC is a candidate.
 * 2. Each candidate's runtime code → fingerprint (src/lib/security/code-fingerprint.ts: metadata removed,
 *    addresses and immutables blanked).
 * 3. Each candidate is checked with Honeypot.is (free, no key): a simulated buy and sell.
 * 4. A fingerprint becomes a template only when at least MIN_TOKENS different tokens with it were flagged as
 *    honeypots (not merely a sale too large for a tiny pool) and none with it passed the sale, and GoPlus doesn't
 *    say any of them can be sold. Each flagged token is then checked with GoPlus too (free plan) and
 *    every check is stored as evidence (provider, answer, date), so anyone can re-check it.
 *
 * Run: node scripts/build-scam-templates.mjs [pools=3000]   (newest pools per chain; MAX_CANDIDATES=600 tokens)
 * Merges with the existing file: templates found before are kept, with their evidence.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, getAddress } from "viem";
import { codeFingerprint } from "../src/lib/security/code-fingerprint.ts";

const OUT = new URL("../src/config/scam-templates.json", import.meta.url);
const MAX_PAIRS = Number(process.argv[2] ?? 3000);
const SKIP_NEWEST = 200n;
const MIN_TOKENS = 2;
const MAX_CANDIDATES = Number(process.env.MAX_CANDIDATES ?? 600);
const factoryAbi = parseAbi([
  "function allPairsLength() view returns (uint256)",
  "function allPairs(uint256) view returns (address)",
]);
const pairAbi = parseAbi(["function token0() view returns (address)", "function token1() view returns (address)"]);

const CHAINS = [
  {
    key: "bsc",
    id: 56,
    rpc: "https://bsc-rpc.publicnode.com",
    factory: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
    bases: [
      "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
      "0x55d398326f99059ff775485246999027b3197955",
      "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    ],
  },
  {
    key: "ethereum",
    id: 1,
    rpc: "https://ethereum-rpc.publicnode.com",
    factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
    bases: [
      "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      "0xdac17f958d2ee523a2206206994597c13d831ec7",
      "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    ],
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);

async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (r.status === 429) {
        await sleep(5_000 * (i + 1));
        continue;
      }
      if (!r.ok) return null;
      return await r.json();
    } catch {
      await sleep(2_000);
    }
  }
  return null;
}

/** Honeypot.is: true = honeypot, false = the simulated sale worked, null = no answer / no simulation. */
async function honeypotIs(chainId, token) {
  const j = await getJson(`https://api.honeypot.is/v2/IsHoneypot?address=${token}&chainID=${chainId}`);
  if (!j || j.simulationSuccess !== true || typeof j.honeypotResult?.isHoneypot !== "boolean") return null;
  // A sale that fails only because the pool is too small isn't a trap in the code: not counted either way.
  const reason = String(j.honeypotResult.honeypotReason ?? "");
  if (j.honeypotResult.isHoneypot && /INSUFFICIENT_(OUTPUT|INPUT|LIQUIDITY)/.test(reason)) return null;
  const symbol = typeof j.token?.symbol === "string" ? j.token.symbol.replace(/[^\w .$-]/g, "").slice(0, 16) : null;
  return { isHoneypot: j.honeypotResult.isHoneypot, symbol };
}

async function goPlus(chainId, token) {
  const j = await getJson(
    `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${token.toLowerCase()}`,
  );
  const entry = j?.result?.[token.toLowerCase()];
  if (!entry || entry.is_honeypot === undefined) return null;
  return entry.is_honeypot === "1";
}

/**
 * The newest pools, read from the factory itself (allPairs by index, newest first): plain eth_calls that any free node
 * answers, unlike event searches over old blocks. The newest SKIP_NEWEST pools are left out so they've had time to get
 * liquidity (a honeypot needs a pool with money in it to be tested).
 */
async function candidates(chain) {
  const client = createPublicClient({
    transport: http(chain.rpc, { timeout: 30_000, retryCount: 2 }),
    batch: { multicall: true },
  });
  const total = await client.readContract({ address: chain.factory, abi: factoryAbi, functionName: "allPairsLength" });
  const tokens = new Set();
  let index = total - 1n - SKIP_NEWEST;
  const stop = index - BigInt(MAX_PAIRS);
  while (index > stop && index >= 0n && tokens.size < MAX_CANDIDATES) {
    const ids = [];
    for (let i = 0; i < 100 && index > stop && index >= 0n; i++, index--) ids.push(index);
    const pairs = await Promise.all(
      ids.map((i) =>
        client
          .readContract({ address: chain.factory, abi: factoryAbi, functionName: "allPairs", args: [i] })
          .catch(() => null),
      ),
    );
    const sides = await Promise.all(
      pairs.map((pair) =>
        pair
          ? Promise.all([
              client.readContract({ address: pair, abi: pairAbi, functionName: "token0" }).catch(() => null),
              client.readContract({ address: pair, abi: pairAbi, functionName: "token1" }).catch(() => null),
            ])
          : [null, null],
      ),
    );
    for (const [x, y] of sides) {
      if (!x || !y) continue;
      const a = x.toLowerCase();
      const b = y.toLowerCase();
      if (chain.bases.includes(a) && !chain.bases.includes(b)) tokens.add(b);
      else if (chain.bases.includes(b) && !chain.bases.includes(a)) tokens.add(a);
    }
    console.log(`  ${chain.key}: pools down to #${index}, ${tokens.size} tokens`);
  }
  return { client, tokens: [...tokens].slice(0, MAX_CANDIDATES) };
}

const existing = (() => {
  try {
    return JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    return { templates: [] };
  }
})();

/** fingerprint → { size, honeypots: [{chain, token, symbol}], passed: number } */
const groups = new Map();
const only = process.env.CHAINS ? process.env.CHAINS.split(",") : null;
for (const chain of CHAINS.filter((c) => !only || only.includes(c.key))) {
  console.log(`${chain.key}: reading new pools…`);
  const { client, tokens } = await candidates(chain);
  let done = 0;
  for (const token of tokens) {
    done++;
    const code = await client.getCode({ address: getAddress(token) }).catch(() => null);
    const fp = codeFingerprint(code);
    if (!fp) continue;
    const verdict = await honeypotIs(chain.id, token);
    await sleep(600);
    if (!verdict) continue;
    const g = groups.get(fp.hash) ?? { size: fp.size, honeypots: [], passed: 0 };
    if (verdict.isHoneypot) g.honeypots.push({ chain: chain.key, chainId: chain.id, token, symbol: verdict.symbol });
    else g.passed++;
    groups.set(fp.hash, g);
    if (done % 25 === 0) console.log(`  ${chain.key}: ${done}/${tokens.length} checked`);
  }
}

const found = [...groups].filter(([, g]) => g.honeypots.length >= MIN_TOKENS && g.passed === 0);
console.log(`${groups.size} fingerprints, ${found.length} templates`);
const templates = new Map(existing.templates.map((t) => [t.fingerprint, t]));
for (const [hash, g] of found) {
  const evidence = [];
  for (const h of g.honeypots.slice(0, 5)) {
    const gp = await goPlus(h.chainId, h.token);
    await sleep(2_500);
    evidence.push({
      chain: h.chain,
      token: h.token,
      symbol: h.symbol,
      checks: [
        { provider: "honeypot.is", honeypot: true, checkedAt: today },
        ...(gp === null ? [] : [{ provider: "goplus", honeypot: gp, checkedAt: today }]),
      ],
    });
  }
  // GoPlus disagreeing about any of them (says it can be sold) leaves the template out.
  if (evidence.some((e) => e.checks.some((c) => c.provider === "goplus" && !c.honeypot))) {
    console.log(`  ${hash.slice(0, 10)}: GoPlus disagrees, left out`);
    continue;
  }
  const before = templates.get(hash);
  templates.set(hash, {
    id: before?.id ?? `tpl-${hash.slice(2, 10)}`,
    fingerprint: hash,
    size: g.size,
    flaggedTokens: Math.max(before?.flaggedTokens ?? 0, g.honeypots.length),
    firstSeen: before?.firstSeen ?? today,
    evidence: before ? before.evidence : evidence,
  });
}

writeFileSync(
  OUT,
  JSON.stringify(
    {
      generatedAt: today,
      method:
        "Tokens of recent PancakeSwap v2 (BNB Chain) and Uniswap v2 (Ethereum) pools; fingerprints shared by 2+ tokens Honeypot.is flagged as honeypots and by none that passed its sale; GoPlus checked too.",
      templates: [...templates.values()],
    },
    null,
    2,
  ) + "\n",
);
console.log(`wrote ${templates.size} templates`);
