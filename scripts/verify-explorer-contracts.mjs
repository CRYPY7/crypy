#!/usr/bin/env node
/**
 * Verifies CRYPY's own Token Creator contracts (standard factory, tax factory, lock, 48-hour timelock) on the network's
 * explorer (BscScan, Etherscan …) through Etherscan API V2, with `forge verify-contract`. One command:
 *
 *   ETHERSCAN_API_KEY=... node scripts/verify-explorer-contracts.mjs            (BNB Chain, the default)
 *   ETHERSCAN_API_KEY=... node scripts/verify-explorer-contracts.mjs --chain bsc --dry-run
 *
 * Reads the addresses from src/config/token-creator.ts and, for each contract, its exact compiler, contract name and
 * constructor arguments from Sourcify (all four are an exact match there), so nothing is typed by hand. A contract the
 * explorer already shows source code for (getsourcecode) is skipped. --dry-run looks everything up and prints the
 * forge commands without running them.
 *
 * Sends no transaction and needs no private key. The API key is read from the environment only (forge reads
 * ETHERSCAN_API_KEY itself), so it never appears in a command line, the shell history or this script's output.
 * Run it from the repository root, on a machine with Foundry and the contracts' dependencies (contracts/token-creator/lib):
 * forge compiles the same sources with the same foundry.toml settings and compares the result with the chain.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTRACTS = join(ROOT, "contracts", "token-creator");
const CHAIN_IDS = {
  bsc: 56,
  ethereum: 1,
  base: 8453,
  arbitrum: 42161,
  "bsc-testnet": 97,
  sepolia: 11155111,
  "base-sepolia": 84532,
  "arbitrum-sepolia": 421614,
};
const ETHERSCAN = "https://api.etherscan.io/v2/api";
const SOURCIFY = "https://sourcify.dev/server";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const chainArg = args.includes("--chain") ? args[args.indexOf("--chain") + 1] : "bsc";
const chainId = CHAIN_IDS[chainArg];
const key = process.env.ETHERSCAN_API_KEY ?? "";

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** The deployment entry for one network, read from the config file (the one place addresses live). */
export function deploymentFromConfig(source, chain) {
  const entry = new RegExp(
    `chain:\\s*"${chain.replace(/[-]/g, "\\-")}",\\s*standardFactory:\\s*"(0x[0-9a-fA-F]{40}|)",\\s*taxFactory:\\s*"(0x[0-9a-fA-F]{40}|)",\\s*lock:\\s*"(0x[0-9a-fA-F]{40}|)",\\s*timelock:\\s*"(0x[0-9a-fA-F]{40}|)"`,
  ).exec(source);
  if (!entry) return null;
  const [, standardFactory, taxFactory, lock, timelock] = entry;
  return [
    ["Standard token factory", standardFactory],
    ["Tax token factory", taxFactory],
    ["Token and LP Lock", lock],
    ["TimelockController (48h)", timelock],
  ].filter(([, address]) => address !== "");
}

async function sourcify(address) {
  const fields = "compilation.fullyQualifiedName,compilation.compilerVersion,creationBytecode.transformationValues";
  const response = await fetch(`${SOURCIFY}/v2/contract/${chainId}/${address}?fields=${fields}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Sourcify answered HTTP ${response.status}`);
  const json = await response.json();
  const name = json.compilation?.fullyQualifiedName;
  const version = json.compilation?.compilerVersion;
  const ctorArgs = json.creationBytecode?.transformationValues?.constructorArguments ?? "0x";
  if (typeof name !== "string" || typeof version !== "string" || !/^0x[0-9a-fA-F]*$/.test(ctorArgs))
    throw new Error("Sourcify's answer is missing the compiler or contract name");
  return { name, version: version.startsWith("v") ? version : `v${version}`, ctorArgs };
}

/** "verified", "missing", or "unknown" (no key, or the API refused: the reason is shown without the key). */
async function explorerStatus(address) {
  if (!key) return { status: "unknown", note: "no ETHERSCAN_API_KEY set" };
  const query = new URLSearchParams({ chainid: String(chainId), module: "contract", action: "getsourcecode", address });
  const response = await fetch(`${ETHERSCAN}?${query}&apikey=${key}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) return { status: "unknown", note: `HTTP ${response.status}` };
  const json = await response.json();
  if (String(json.status) !== "1" || !Array.isArray(json.result))
    return { status: "unknown", note: String(json.result ?? json.message ?? "refused").slice(0, 160) };
  const code = json.result[0]?.SourceCode;
  return { status: typeof code === "string" && code.trim() !== "" ? "verified" : "missing" };
}

async function main() {
  if (!chainId) fail(`Unknown --chain "${chainArg}". Use one of: ${Object.keys(CHAIN_IDS).join(", ")}.`);
  if (!dryRun && !/^[A-Za-z0-9]{20,64}$/.test(key)) fail("Set ETHERSCAN_API_KEY (an Etherscan API V2 key) first.");
  const contracts = deploymentFromConfig(
    readFileSync(join(ROOT, "src", "config", "token-creator.ts"), "utf8"),
    chainArg,
  );
  if (!contracts || contracts.length === 0)
    fail(`No contract addresses for "${chainArg}" in src/config/token-creator.ts.`);
  console.log(`${dryRun ? "Dry run: " : ""}${contracts.length} contracts on ${chainArg} (chain id ${chainId})\n`);
  let failures = 0;
  for (const [label, address] of contracts) {
    console.log(`• ${label}  ${address}`);
    const status = await explorerStatus(address).catch((error) => ({ status: "unknown", note: error.message }));
    if (status.status === "verified") {
      console.log("  ✓ The explorer already shows its source code; skipped.\n");
      continue;
    }
    if (status.note) console.log(`  Explorer status unknown (${status.note}).`);
    const build = await sourcify(address).catch((error) => ({ error: error.message }));
    if (!build || build.error) {
      console.log(`  ✗ Not found on Sourcify${build?.error ? ` (${build.error})` : ""}; verify it there first.\n`);
      failures++;
      continue;
    }
    const forgeArgs = [
      "verify-contract",
      address,
      build.name,
      // Foundry 1.x sends Etherscan verifications to API V2 with the chain id itself (one key for every network).
      "--chain",
      String(chainId),
      "--verifier",
      "etherscan",
      "--compiler-version",
      build.version,
      ...(build.ctorArgs !== "0x" ? ["--constructor-args", build.ctorArgs] : []),
      "--watch",
    ];
    console.log(`  ${build.name}, ${build.version}, constructor arguments ${(build.ctorArgs.length - 2) / 2} bytes`);
    if (dryRun) {
      console.log(`  Would run (in contracts/token-creator): forge ${forgeArgs.join(" ")}\n`);
      continue;
    }
    const run = spawnSync("forge", forgeArgs, { cwd: CONTRACTS, stdio: "inherit", env: process.env });
    if (run.status === 0) {
      console.log("  ✓ Submitted and checked by forge.\n");
    } else {
      console.log(`  ✗ forge exited with ${run.status ?? run.error?.message}.\n`);
      failures++;
    }
  }
  if (failures > 0) fail(`${failures} contract(s) not verified; see above.`);
  console.log(dryRun ? "Dry run finished: nothing was sent." : "Done. Check each contract's Code tab on the explorer.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
