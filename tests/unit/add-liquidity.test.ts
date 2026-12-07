import { decodeFunctionData, erc20Abi, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import {
  DEADLINE_SECONDS,
  MINIMUM_LIQUIDITY,
  decimalMark,
  deposit,
  groupMark,
  isNewPool,
  maxSpendable,
  minAmount,
  parseUnits,
  percentOf,
  quote,
  significant,
  sqrt,
  unitPrice,
} from "@/lib/liquidity/v2";
import { DEXES, STABLE_PAIR_COINS, V2_POOLS, liquidityDexes, v2PairAddress } from "@/lib/token-creator/onchain";
import {
  assertAddLiquidity,
  buildAddLiquidity,
  buildApproveForRouter,
  routeOf,
  routerAbi,
} from "@/wallets/evm/add-liquidity";
import type { LiquidityOrder } from "@/wallets/types";

const E18 = 10n ** 18n;

describe("v2 pool math", () => {
  it("quotes the other side at the pool's ratio, rounded down like the router", () => {
    expect(quote(10n, 100n, 250n)).toBe(25n);
    expect(quote(1n, 3n, 10n)).toBe(3n);
    expect(quote(0n, 1n, 1n)).toBe(0n);
    expect(quote(5n, 0n, 1n)).toBe(0n);
  });

  it("takes slippage off the minimums and refuses bad slippage", () => {
    expect(minAmount(10_000n, 50)).toBe(9_950n);
    expect(minAmount(10_000n, 0)).toBe(10_000n);
    expect(minAmount(999n, 100)).toBe(989n);
    expect(() => minAmount(1n, 501)).toThrow();
    expect(() => minAmount(1n, -1)).toThrow();
    expect(() => minAmount(1n, 0.5)).toThrow();
  });

  it("takes integer square roots", () => {
    for (const n of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, 10n ** 36n, 10n ** 36n - 1n, 2n ** 224n - 1n]) {
      const r = sqrt(n);
      expect(r * r <= n && (r + 1n) * (r + 1n) > n, n.toString()).toBe(true);
    }
    expect(() => sqrt(-1n)).toThrow();
  });

  it("creates a new pool with the amounts as given and LP = sqrt(a·b) − 1000", () => {
    expect(isNewPool(null)).toBe(true);
    expect(isNewPool({ tokenReserve: 0n, pairReserve: 0n, totalSupply: 0n })).toBe(true);
    const d = deposit(null, 1_000_000n * E18, 5n * E18, 50)!;
    expect(d.token).toBe(1_000_000n * E18);
    expect(d.pair).toBe(5n * E18);
    expect(d.tokenMin).toBe(d.token);
    expect(d.pairMin).toBe(d.pair);
    expect(d.liquidity).toBe(sqrt(1_000_000n * E18 * 5n * E18) - MINIMUM_LIQUIDITY);
    expect(d.sharePpm).toBe(999_999);
    // Too small to pass the first-deposit minimum, or a drained pool that still has LP supply.
    expect(deposit(null, 1000n, 1000n, 50)).toBeNull();
    expect(deposit({ tokenReserve: 0n, pairReserve: 0n, totalSupply: 5n }, E18, E18, 50)).toBeNull();
    expect(deposit(null, 0n, E18, 50)).toBeNull();
  });

  it("adds to an existing pool like the router: one side cut to the ratio, LP by the smaller share", () => {
    const pool = { tokenReserve: 1_000n * E18, pairReserve: 10n * E18, totalSupply: 100n * E18 };
    // Token side leads: 100 tokens need exactly 1 coin.
    const a = deposit(pool, 100n * E18, 5n * E18, 50)!;
    expect(a.token).toBe(100n * E18);
    expect(a.pair).toBe(E18);
    expect(a.tokenMin).toBe((100n * E18 * 9_950n) / 10_000n);
    expect(a.pairMin).toBe((E18 * 9_950n) / 10_000n);
    expect(a.liquidity).toBe(10n * E18);
    expect(a.sharePpm).toBe(Math.floor((10 / 110) * 1_000_000));
    // Coin side leads when the token amount would need more coin than offered.
    const b = deposit(pool, 1_000n * E18, E18, 100)!;
    expect(b.pair).toBe(E18);
    expect(b.token).toBe(100n * E18);
    expect(b.pairMin).toBe((E18 * 9_900n) / 10_000n);
  });

  it("writes prices from BigInt amounts without float drift", () => {
    expect(unitPrice(1_000_000n * E18, 18, 5n * E18, 18)).toBe("0.000005");
    expect(unitPrice(1_000n * E18, 18, 2_500n * 10n ** 6n, 6)).toBe("2.5");
    expect(unitPrice(3n * E18, 18, E18, 18, 4)).toBe("0.3333");
    expect(unitPrice(0n, 18, E18, 18)).toBeNull();
    expect(significant(123_456_789n, 3, 4)).toBe("123400");
    expect(significant(5n, 6, 6)).toBe("0.000005");
  });

  it("reads typed amounts in every language's number style", () => {
    expect(parseUnits("1.5", 18)).toBe(15n * 10n ** 17n);
    expect(parseUnits("1,5", 18, ".")).toBe(15n * 10n ** 17n);
    expect(parseUnits("1,5", 18, ",")).toBe(15n * 10n ** 17n);
    expect(parseUnits("1,000", 18, ",")).toBe(1_000n * E18);
    expect(parseUnits("1,000", 18, ".")).toBe(E18);
    expect(parseUnits("1.000", 18, ".")).toBe(1_000n * E18);
    expect(parseUnits("1.234", 18, ",")).toBe(1_234n * 10n ** 15n);
    expect(parseUnits("1,234", 18, null)).toBe(1_234n * 10n ** 15n);
    expect(parseUnits("1,000,000.25", 2)).toBe(100_000_025n);
    expect(parseUnits("1.000.000,25", 2, ".")).toBe(100_000_025n);
    expect(parseUnits("1 000 000,5", 1, null)).toBe(10_000_005n);
    expect(parseUnits(".5", 1)).toBe(5n);
    for (const bad of ["", "abc", "-1", "0", "1e5", "1.2.3", "1,00,0", "1.5,2,3", ".", "0.0000001x"])
      expect(parseUnits(bad, 18), bad).toBeNull();
    expect(parseUnits("0.1234567", 6)).toBeNull();
    expect(parseUnits((2n ** 112n).toString(), 0)).toBeNull();
  });

  it("knows each supported language's marks", () => {
    expect([groupMark("en"), decimalMark("en")]).toEqual([",", "."]);
    expect([groupMark("es"), decimalMark("es")]).toEqual([".", ","]);
    expect([groupMark("ru"), decimalMark("ru")]).toEqual([null, ","]);
    expect([groupMark("zh-CN"), decimalMark("zh-CN")]).toEqual([",", "."]);
    // What the page writes into a field reads back as the same amount.
    for (const locale of ["en", "es", "pt-BR", "ru", "tr", "vi", "zh-CN"]) {
      const written = significant(1_234n * 10n ** 15n, 18, 40).replace(".", decimalMark(locale));
      expect(parseUnits(written, 18, groupMark(locale)), locale).toBe(1_234n * 10n ** 15n);
    }
  });

  it("splits balances for the percent buttons and keeps gas back on Max", () => {
    expect(percentOf(1_000n, 25)).toBe(250n);
    expect(percentOf(1_000n, 100)).toBe(1_000n);
    expect(percentOf(1_000n, 0)).toBe(0n);
    expect(percentOf(1_000n, 101)).toBe(0n);
    expect(maxSpendable(10n, 3n)).toBe(7n);
    expect(maxSpendable(2n, 3n)).toBe(0n);
  });
});

describe("add-liquidity transactions", () => {
  const ME = "0x00000000000000000000000000000000000000A1";
  const TOKEN = "0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA";
  const NOW = 1_800_000_000;
  const bscOrder: LiquidityOrder = {
    chainId: 56,
    dexId: "pancakeswap-v2",
    account: ME,
    token: TOKEN,
    pair: "native",
    tokenAmount: (1_000n * E18).toString(),
    pairAmount: E18.toString(),
    tokenMin: (995n * E18).toString(),
    pairMin: ((E18 * 995n) / 1000n).toString(),
    deadline: NOW + DEADLINE_SECONDS,
  };

  it("calls only the configured router, with addLiquidityETH, exact value and the wallet as recipient", () => {
    const tx = buildAddLiquidity(bscOrder, NOW);
    expect(tx.to).toBe("0x10ED43C718714eb63d5aA57B78B54704E256024E");
    expect(tx.value).toBe(E18);
    const call = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect(call.functionName).toBe("addLiquidityETH");
    expect(call.args).toEqual([
      TOKEN,
      1_000n * E18,
      995n * E18,
      (E18 * 995n) / 1000n,
      ME,
      BigInt(NOW + DEADLINE_SECONDS),
    ]);
  });

  it("uses addLiquidity with value 0 for a stablecoin pair", () => {
    const usdt = STABLE_PAIR_COINS.ethereum!.find((c) => c.symbol === "USDT")!;
    const order = {
      ...bscOrder,
      chainId: 1,
      dexId: "uniswap-v2",
      pair: usdt.address,
      pairAmount: "1000000",
      pairMin: "995000",
    };
    const tx = buildAddLiquidity(order, NOW);
    expect(tx.to).toBe("0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D");
    expect(tx.value).toBe(0n);
    const call = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect(call.functionName).toBe("addLiquidity");
    expect(call.args[0]).toBe(TOKEN);
    expect(call.args[1]).toBe(getAddress(usdt.address));
  });

  it("refuses anything outside the order", () => {
    const tx = buildAddLiquidity(bscOrder, NOW);
    expect(() =>
      assertAddLiquidity({ ...tx, to: "0x0000000000000000000000000000000000000Bad" }, bscOrder, NOW),
    ).toThrow("wrong router");
    expect(() => assertAddLiquidity({ ...tx, value: tx.value + 1n }, bscOrder, NOW)).toThrow();
    expect(() => assertAddLiquidity(tx, { ...bscOrder, account: TOKEN }, NOW)).toThrow();
    // Unknown exchange or network, an exchange without a checked router, an unknown pair coin.
    expect(() => buildAddLiquidity({ ...bscOrder, dexId: "pancakeswap-v3" }, NOW)).toThrow();
    expect(() => buildAddLiquidity({ ...bscOrder, chainId: 10 }, NOW)).toThrow();
    expect(() => buildAddLiquidity({ ...bscOrder, chainId: 8453, dexId: "aerodrome" }, NOW)).toThrow();
    expect(() => buildAddLiquidity({ ...bscOrder, pair: TOKEN }, NOW)).toThrow();
    // Minimums above the amounts or more than 5% below them; amounts of zero; bad deadlines.
    expect(() => buildAddLiquidity({ ...bscOrder, tokenMin: (1_001n * E18).toString() }, NOW)).toThrow();
    expect(() => buildAddLiquidity({ ...bscOrder, tokenMin: (949n * E18).toString() }, NOW)).toThrow("too low");
    expect(() => buildAddLiquidity({ ...bscOrder, pairAmount: "0", pairMin: "0" }, NOW)).toThrow();
    expect(() => buildAddLiquidity({ ...bscOrder, deadline: NOW }, NOW)).toThrow("deadline");
    expect(() => buildAddLiquidity({ ...bscOrder, deadline: NOW + 31 * 60 }, NOW)).toThrow("deadline");
    expect(() => buildAddLiquidity({ ...bscOrder, tokenAmount: (2n ** 112n).toString() }, NOW)).toThrow();
  });

  it("approves exactly the amount for the router, or 0 to reset, and never the coin", () => {
    const usdc = STABLE_PAIR_COINS.bsc!.find((c) => c.symbol === "USDC")!;
    const order = { ...bscOrder, pair: usdc.address, pairAmount: E18.toString(), pairMin: E18.toString() };
    for (const [side, reset, to, value] of [
      ["token", false, TOKEN, 1_000n * E18],
      ["token", true, TOKEN, 0n],
      ["pair", false, getAddress(usdc.address), E18],
    ] as const) {
      const tx = buildApproveForRouter(order, side, reset);
      expect(getAddress(tx.to)).toBe(getAddress(to));
      expect(tx.value).toBe(0n);
      const call = decodeFunctionData({ abi: erc20Abi, data: tx.data });
      expect(call.functionName).toBe("approve");
      expect(call.args).toEqual(["0x10ED43C718714eb63d5aA57B78B54704E256024E", value]);
    }
    expect(() => buildApproveForRouter(bscOrder, "pair", false)).toThrow();
  });

  it("finds the pool the router will use", () => {
    const route = routeOf(bscOrder);
    const bsc = V2_POOLS.bsc!;
    expect(route.pool).toBe(v2PairAddress(bsc, TOKEN, bsc.wrapped));
    expect(route.native).toBe(true);
  });
});

describe("routers in the configuration", () => {
  it("each v2 exchange with a router also has the factory and pool code the pool address needs", () => {
    for (const [chain, list] of Object.entries(DEXES)) {
      for (const d of list ?? []) {
        if (!d.router) continue;
        expect(d.kind, `${chain} ${d.id}`).toBe("v2");
        expect(d.factory && d.initCodeHash, `${chain} ${d.id}`).toBeTruthy();
        expect(d.solidly, `${chain} ${d.id}`).toBeFalsy();
      }
    }
  });

  it("lists the routers checked on-chain on 2026-12-07 (factory() and WETH() matched)", () => {
    const routers = Object.fromEntries(
      Object.keys(DEXES).flatMap((chain) => liquidityDexes(chain).map((d) => [`${chain}/${d.id}`, d.router])),
    );
    expect(routers).toEqual({
      "bsc/pancakeswap-v2": "0x10ED43C718714eb63d5aA57B78B54704E256024E",
      "ethereum/uniswap-v2": "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
      "ethereum/sushiswap-v2": "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F",
      "base/uniswap-v2": "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
      "arbitrum/uniswap-v2": "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
      "polygon/quickswap-v2": "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff",
      "polygon/uniswap-v2": "0xedf6066a2b290C185783862C7F4776A2C8077AD1",
      "bsc-testnet/pancakeswap-v2": "0xD99D1c33F9fC3444f8101754aBC46c52416550D1",
      "sepolia/uniswap-v2": "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3",
    });
  });
});
