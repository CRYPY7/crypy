/**
 * Saves a real transaction as a test fixture: its call data, value, sender, recipient and every receipt log
 * (full data), read from a free public RPC. Used for the transaction explainer tests (tests/fixtures/tx/).
 *
 *   node scripts/tx-fixture.mjs <chain> <tx hash> <name>
 *
 * Public data only; nothing else is written.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { createPublicClient, http } from "viem";

const RPC = {
  ethereum: "https://ethereum-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
  base: "https://base-rpc.publicnode.com",
  arbitrum: "https://arbitrum-one-rpc.publicnode.com",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  optimism: "https://optimism-rpc.publicnode.com",
  avalanche: "https://avalanche-c-chain-rpc.publicnode.com",
  linea: "https://linea-rpc.publicnode.com",
};
const [chain, hash, name] = process.argv.slice(2);
if (!RPC[chain] || !/^0x[0-9a-fA-F]{64}$/.test(hash ?? "") || !/^[a-z0-9-]+$/.test(name ?? "")) {
  console.error("usage: node scripts/tx-fixture.mjs <chain> <tx hash> <name>");
  process.exit(1);
}
const client = createPublicClient({ transport: http(RPC[chain], { timeout: 30_000 }) });
const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
const fixture = {
  chain,
  hash: tx.hash,
  block: Number(tx.blockNumber),
  status: receipt.status === "success" ? "success" : "reverted",
  from: tx.from,
  to: tx.to,
  value: tx.value.toString(),
  input: tx.input,
  logs: receipt.logs.map((l) => ({
    address: l.address.toLowerCase(),
    topics: l.topics,
    data: l.data,
    logIndex: l.logIndex,
  })),
};
mkdirSync("tests/fixtures/tx", { recursive: true });
writeFileSync(`tests/fixtures/tx/${name}.json`, `${JSON.stringify(fixture, null, 2)}\n`);
console.log(
  `saved tests/fixtures/tx/${name}.json: ${fixture.logs.length} logs, ${(tx.input.length - 2) / 2} bytes of input`,
);
