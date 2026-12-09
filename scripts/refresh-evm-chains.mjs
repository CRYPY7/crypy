#!/usr/bin/env node
/**
 * Refreshes the Add Network chain list (task 7) from the public chain list ethereum-lists/chains (MIT licence,
 * https://github.com/ethereum-lists/chains), published at https://chainid.network/chains.json.
 *
 * Writes:
 *   public/data/evm-chains.json        every kept chain (loaded by the Add Network page when it opens)
 *   src/data/evm-chains-popular.json   the 50 popular chains (their pages and the "Popular" row, rendered on the server)
 *
 * Run: node scripts/refresh-evm-chains.mjs [path-or-url]   (default: the chainid.network URL)
 * Review the diff before committing: the list is third-party data. See src/lib/chainlist/build.ts for the filters.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildChainList } from "../src/lib/chainlist/build.ts";

const SOURCE = process.argv[2] ?? "https://chainid.network/chains.json";
const raw = SOURCE.startsWith("https://")
  ? await (async () => {
      const response = await fetch(SOURCE, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`chain list: HTTP ${response.status}`);
      return response.json();
    })()
  : JSON.parse(readFileSync(SOURCE, "utf8"));

const list = buildChainList(raw);
const at = new Date().toISOString().slice(0, 10);
const full = { source: "ethereum-lists/chains (MIT)", at, chains: list };
const popular = { source: full.source, at, chains: list.filter((c) => c.popular) };
mkdirSync(new URL("../public/data/", import.meta.url), { recursive: true });
mkdirSync(new URL("../src/data/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/data/evm-chains.json", import.meta.url), JSON.stringify(full));
writeFileSync(new URL("../src/data/evm-chains-popular.json", import.meta.url), JSON.stringify(popular, null, 1) + "\n");
console.log(`kept ${list.length} of ${raw.length} chains (${popular.chains.length} popular), list of ${at}`);
