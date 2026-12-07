/**
 * Add and Remove Liquidity (TC-3 parts 1 and 2) against the REAL PancakeSwap v2 router on BNB Chain and the REAL Uniswap v2 router on Ethereum,
 * on a local anvil fork: nothing is sent to any chain and no key is used (the test wallet is an impersonated address
 * on the fork). The transactions are the ones the page builds (wallets/evm/add-liquidity.ts) and the expected LP
 * amounts come from lib/liquidity/v2.ts, so the math and the calldata are checked against the exchanges themselves.
 *
 *   pnpm test:fork        (BSC_RPC_URL / ETH_RPC_URL, else free public nodes; skipped without anvil or a reachable RPC)
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  type Hex,
  createPublicClient,
  createTestClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  parseAbi,
} from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deposit, withdrawal } from "@/lib/liquidity/v2";
import { buildAddLiquidity, buildApproveForRouter, routeOf } from "@/wallets/evm/add-liquidity";
import { buildApproveLp, buildRemoveLiquidity } from "@/wallets/evm/remove-liquidity";
import { removalReason } from "@/wallets/evm/remove-liquidity-runner";
import type { LiquidityOrder, RemovalOrder } from "@/wallets/types";

const E18 = 10n ** 18n;
const ME = getAddress("0x00000000000000000000000000000000c0ffee01");
// The plain ERC-20 test token compiled by Foundry (contracts/token-creator/test/utils/LockMocks.sol).
const mock = JSON.parse(readFileSync("contracts/token-creator/out/LockMocks.sol/MockToken.json", "utf8")) as {
  bytecode: { object: Hex };
};
const mockAbi = parseAbi(["function mint(address to, uint256 amount)", "constructor(string n, string s)"]);
// A token that burns 3% of every transfer (same file): the router's plain coin removal can't forward it.
const feeToken = JSON.parse(
  readFileSync("contracts/token-creator/out/LockMocks.sol/FeeOnTransferToken.json", "utf8"),
) as { bytecode: { object: Hex } };
const feeTokenAbi = parseAbi(["function mint(address to, uint256 amount)", "constructor(uint256 bps)"]);
const pairAbi = parseAbi([
  "function getReserves() view returns (uint112, uint112, uint32)",
  "function token0() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
]);

const anvilFound = spawnSync("anvil", ["--version"], { stdio: "ignore" }).status === 0;

const CASES = [
  {
    name: "PancakeSwap v2 on BNB Chain",
    chainId: 56,
    dexId: "pancakeswap-v2",
    rpc: process.env.BSC_RPC_URL ?? "https://bsc-rpc.publicnode.com",
    port: 8611,
  },
  {
    name: "Uniswap v2 on Ethereum",
    chainId: 1,
    dexId: "uniswap-v2",
    rpc: process.env.ETH_RPC_URL ?? "https://ethereum-rpc.publicnode.com",
    port: 8612,
  },
] as const;

async function reachable(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      signal: AbortSignal.timeout(10_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

for (const c of CASES) {
  describe.skipIf(!anvilFound)(`Add Liquidity on a fork: ${c.name}`, () => {
    let anvil: ChildProcess | null = null;
    let ready = false;
    const url = `http://127.0.0.1:${c.port}`;
    const chain = {
      id: c.chainId,
      name: c.name,
      nativeCurrency: { name: "coin", symbol: "COIN", decimals: 18 },
      rpcUrls: { default: { http: [url] } },
    };
    const pub = createPublicClient({ chain, transport: http(url) });
    const test = createTestClient({ chain, mode: "anvil", transport: http(url) });
    const wallet = createWalletClient({ chain, account: ME, transport: http(url) });
    let token: `0x${string}`;

    beforeAll(async () => {
      if (!(await reachable(c.rpc))) return;
      anvil = spawn(
        "anvil",
        ["--fork-url", c.rpc, "--port", String(c.port), "--chain-id", String(c.chainId), "--silent"],
        {
          stdio: "ignore",
        },
      );
      for (let i = 0; i < 120 && !ready; i++) {
        ready = await pub.getBlockNumber().then(
          () => true,
          () => false,
        );
        if (!ready) await new Promise((r) => setTimeout(r, 500));
      }
      if (!ready) return;
      await test.impersonateAccount({ address: ME });
      await test.setBalance({ address: ME, value: 100n * E18 });
      const hash = await wallet.deployContract({
        abi: mockAbi,
        bytecode: mock.bytecode.object,
        args: ["Fork Test Token", "FTT"],
      });
      token = (await pub.waitForTransactionReceipt({ hash })).contractAddress!;
      await send({
        to: token,
        data: encodeFunctionData({ abi: mockAbi, functionName: "mint", args: [ME, 10_000_000n * E18] }),
        value: 0n,
      });
    });

    afterAll(() => {
      anvil?.kill();
    });

    async function send(tx: { to: `0x${string}`; data: Hex; value: bigint }) {
      const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      expect(receipt.status).toBe("success");
      return receipt;
    }

    async function now(): Promise<number> {
      return Number((await pub.getBlock()).timestamp);
    }

    async function poolNow(pool: `0x${string}`) {
      if (!(await pub.getCode({ address: pool }))) return null;
      const [[r0, r1], token0, totalSupply] = await Promise.all([
        pub.readContract({ address: pool, abi: pairAbi, functionName: "getReserves" }),
        pub.readContract({ address: pool, abi: pairAbi, functionName: "token0" }),
        pub.readContract({ address: pool, abi: pairAbi, functionName: "totalSupply" }),
      ]);
      const tokenFirst = getAddress(token0) === getAddress(token);
      return { tokenReserve: tokenFirst ? r0 : r1, pairReserve: tokenFirst ? r1 : r0, totalSupply };
    }

    async function add(tokenAmount: bigint, coinAmount: bigint, slippageBps: number) {
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool } = routeOf(base);
      const before = await poolNow(pool);
      const d = deposit(before, tokenAmount, coinAmount, slippageBps)!;
      expect(d).not.toBeNull();
      const order: LiquidityOrder = {
        ...base,
        account: ME,
        tokenAmount: d.token.toString(),
        pairAmount: d.pair.toString(),
        tokenMin: d.tokenMin.toString(),
        pairMin: d.pairMin.toString(),
        deadline: (await now()) + 1200,
      };
      const t = await now();
      await send(buildApproveForRouter(order, "token", false));
      const lpBefore = before
        ? await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] })
        : 0n;
      await send(buildAddLiquidity(order, t));
      const after = (await poolNow(pool))!;
      const lp = await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] });
      return { pool, before, after, d, lpGained: lp - lpBefore };
    }

    it("creates the pool at the price shown and mints exactly the LP the page predicts", async (ctx) => {
      if (!ready) ctx.skip();
      const r = await add(1_000_000n * E18, 2n * E18, 50);
      expect(r.before).toBeNull();
      // The pool is where the page says (CREATE2 from the configured factory) and holds exactly the amounts.
      expect(r.after.tokenReserve).toBe(1_000_000n * E18);
      expect(r.after.pairReserve).toBe(2n * E18);
      expect(r.lpGained).toBe(r.d.liquidity);
      // Exact approval: nothing is left allowed to the router afterwards.
      const left = await pub.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "allowance",
        args: [ME, routeOf({ chainId: c.chainId, dexId: c.dexId, token, pair: "native" }).router],
      });
      expect(left).toBe(0n);
    });

    it("adds to the existing pool at its price, with the amounts and LP the page predicts", async (ctx) => {
      if (!ready) ctx.skip();
      // Offer more coin than the ratio needs: the router (and the page) use only what matches the price.
      const r = await add(100_000n * E18, 1n * E18, 50);
      expect(r.before).not.toBeNull();
      expect(r.d.token).toBe(100_000n * E18);
      expect(r.d.pair).toBe((100_000n * E18 * r.before!.pairReserve) / r.before!.tokenReserve);
      expect(r.after.tokenReserve - r.before!.tokenReserve).toBe(r.d.token);
      expect(r.after.pairReserve - r.before!.pairReserve).toBe(r.d.pair);
      expect(r.lpGained).toBe(r.d.liquidity);
    });

    it("fails safely when the minimums can't be met (price moved), adding nothing", async (ctx) => {
      if (!ready) ctx.skip();
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool } = routeOf(base);
      const before = (await poolNow(pool))!;
      // Offer twice the coin the price needs and insist on all of it: the router must refuse.
      const tokenAmount = 1_000n * E18;
      const coin = ((tokenAmount * before.pairReserve) / before.tokenReserve) * 2n;
      const order: LiquidityOrder = {
        ...base,
        account: ME,
        tokenAmount: tokenAmount.toString(),
        pairAmount: coin.toString(),
        tokenMin: tokenAmount.toString(),
        pairMin: coin.toString(),
        deadline: (await now()) + 1200,
      };
      const t = await now();
      await send(buildApproveForRouter(order, "token", false));
      const tx = buildAddLiquidity(order, t);
      await expect(pub.call({ account: ME, to: tx.to, data: tx.data, value: tx.value })).rejects.toThrow(
        /INSUFFICIENT_B_AMOUNT/,
      );
      expect(await poolNow(pool)).toEqual(before);
    });

    async function removal(liquidity: bigint, slippageBps: number, feeOnTransfer: boolean) {
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool } = routeOf(base);
      const before = (await poolNow(pool))!;
      const w = withdrawal(before, liquidity, slippageBps)!;
      expect(w).not.toBeNull();
      const order: RemovalOrder = {
        ...base,
        account: ME,
        liquidity: liquidity.toString(),
        tokenMin: w.tokenMin.toString(),
        pairMin: w.pairMin.toString(),
        deadline: (await now()) + 1200,
        feeOnTransfer,
      };
      return { pool, before, w, order };
    }

    it("removes part of the position: the pool pays exactly what the page predicts, after an exact LP approval", async (ctx) => {
      if (!ready) ctx.skip();
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool, router } = routeOf(base);
      const lp = await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] });
      const r = await removal(lp / 2n, 50, false);
      const t = await now();
      await send(buildApproveLp(r.order));
      const tokensBefore = await pub.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [ME],
      });
      await send(buildRemoveLiquidity(r.order, t));
      const after = (await poolNow(pool))!;
      // No trades happened, so the exchange's protocol fee mints nothing: the payout is exact.
      expect(r.before.tokenReserve - after.tokenReserve).toBe(r.w.token);
      expect(r.before.pairReserve - after.pairReserve).toBe(r.w.pair);
      const tokensAfter = await pub.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [ME],
      });
      expect(tokensAfter - tokensBefore).toBe(r.w.token);
      expect(await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] })).toBe(
        lp - lp / 2n,
      );
      // Exact approval: nothing is left allowed to the router afterwards.
      expect(
        await pub.readContract({ address: pool, abi: erc20Abi, functionName: "allowance", args: [ME, router] }),
      ).toBe(0n);
    });

    it("fails safely when the pool would pay less than the minimums, removing nothing", async (ctx) => {
      if (!ready) ctx.skip();
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool } = routeOf(base);
      const lp = await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] });
      const r = await removal(lp / 4n, 50, false);
      const order = { ...r.order, tokenMin: (r.w.token + 1n).toString() };
      const t = await now();
      await send(buildApproveLp(order));
      const tx = buildRemoveLiquidity(order, t);
      await expect(pub.call({ account: ME, to: tx.to, data: tx.data, value: 0n })).rejects.toThrow(
        /INSUFFICIENT_A_AMOUNT|INSUFFICIENT_B_AMOUNT/,
      );
      expect(await poolNow(pool)).toEqual(r.before);
    });

    it("removes the rest with the fee-on-transfer form, which also works for a plain token", async (ctx) => {
      if (!ready) ctx.skip();
      const base = { chainId: c.chainId, dexId: c.dexId, token, pair: "native" as const };
      const { pool } = routeOf(base);
      const lp = await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] });
      const r = await removal(lp, 50, true);
      const t = await now();
      await send(buildApproveLp(r.order));
      const tokensBefore = await pub.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [ME],
      });
      await send(buildRemoveLiquidity(r.order, t));
      const tokensAfter = await pub.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [ME],
      });
      expect(tokensAfter - tokensBefore).toBe(r.w.token);
      expect(await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] })).toBe(0n);
    });

    it("a token with a fee on transfers: the plain coin removal fails as 'transfer-failed', the fee form works", async (ctx) => {
      if (!ready) ctx.skip();
      const deployed = await wallet.deployContract({
        abi: feeTokenAbi,
        bytecode: feeToken.bytecode.object,
        args: [300n],
      });
      const taxed = (await pub.waitForTransactionReceipt({ hash: deployed })).contractAddress!;
      await send({
        to: taxed,
        data: encodeFunctionData({ abi: feeTokenAbi, functionName: "mint", args: [ME, 1_000_000n * E18] }),
        value: 0n,
      });
      const base = { chainId: c.chainId, dexId: c.dexId, token: taxed, pair: "native" as const };
      const { pool } = routeOf(base);
      const addOrder: LiquidityOrder = {
        ...base,
        account: ME,
        tokenAmount: (100_000n * E18).toString(),
        pairAmount: E18.toString(),
        tokenMin: (100_000n * E18).toString(),
        pairMin: E18.toString(),
        deadline: (await now()) + 1200,
      };
      let t = await now();
      await send(buildApproveForRouter(addOrder, "token", false));
      await send(buildAddLiquidity(addOrder, t));
      const [[r0, r1], token0, supply] = await Promise.all([
        pub.readContract({ address: pool, abi: pairAbi, functionName: "getReserves" }),
        pub.readContract({ address: pool, abi: pairAbi, functionName: "token0" }),
        pub.readContract({ address: pool, abi: pairAbi, functionName: "totalSupply" }),
      ]);
      const tokenFirst = getAddress(token0) === getAddress(taxed);
      const poolState = { tokenReserve: tokenFirst ? r0 : r1, pairReserve: tokenFirst ? r1 : r0, totalSupply: supply };
      const lp = await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] });
      const w = withdrawal(poolState, lp, 50)!;
      const order: RemovalOrder = {
        ...base,
        account: ME,
        liquidity: lp.toString(),
        tokenMin: w.tokenMin.toString(),
        pairMin: w.pairMin.toString(),
        deadline: (await now()) + 1200,
        feeOnTransfer: false,
      };
      t = await now();
      await send(buildApproveLp(order));
      const plain = buildRemoveLiquidity(order, t);
      const error = await pub.call({ account: ME, to: plain.to, data: plain.data, value: 0n }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).not.toBeNull();
      expect(removalReason(error)).toBe("transfer-failed");
      // The page then switches to the fee form, which forwards what the router actually received.
      const before = await pub.readContract({ address: taxed, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
      await send(buildRemoveLiquidity({ ...order, feeOnTransfer: true }, t));
      const after = await pub.readContract({ address: taxed, abi: erc20Abi, functionName: "balanceOf", args: [ME] });
      // Two 3% cuts (pool → router, router → wallet): the wallet gets about 94% of what the pool paid.
      expect(after - before).toBe(
        w.token - (w.token * 300n) / 10_000n - ((w.token - (w.token * 300n) / 10_000n) * 300n) / 10_000n,
      );
      expect(await pub.readContract({ address: pool, abi: pairAbi, functionName: "balanceOf", args: [ME] })).toBe(0n);
    });
  });
}
