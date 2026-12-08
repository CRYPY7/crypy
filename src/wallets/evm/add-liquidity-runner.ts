/**
 * Adds liquidity in the user's wallet (TC-3). Reviewed module (eslint.config.mjs): it may only send the transactions
 * add-liquidity.ts built and checked. A deposit takes up to three wallet steps:
 *   1. approve the exchange's router for exactly the token amount (skipped when the allowance already covers it; a
 *      lower, non-zero allowance is first reset to 0) — never an unlimited approval;
 *   2. the same for the stablecoin when the pool pairs with one (the network's coin needs no approval);
 *   3. addLiquidityETH / addLiquidity on the router, tested first with eth_call; if it would fail, the wallet isn't
 *      opened.
 * The LP tokens received are read from the pool's own Transfer event in the receipt.
 */
import type { Config } from "wagmi";
import {
  call,
  estimateGas,
  getBalance,
  getConnection,
  getGasPrice,
  readContract,
  readContracts,
  sendTransaction,
} from "wagmi/actions";
import {
  BaseError,
  ContractFunctionZeroDataError,
  decodeEventLog,
  erc20Abi,
  getAddress,
  parseAbi,
  zeroAddress,
} from "viem";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import type {
  CreateFailure,
  LiquidityOrder,
  LiquidityOutcome,
  LiquidityPreview,
  LiquidityRequest,
  LiquidityState,
  LiquidityStep,
} from "../types";
import { buildAddLiquidity, buildApproveForRouter, routeOf } from "./add-liquidity";
import { failure, onRightNetwork, receiptOf, receiptOk } from "./create-token-runner";
import { waitFailure, waitForWallet } from "./wallet-wait";

type ChainId = Config["chains"][number]["id"];

const pairAbi = parseAbi([
  "function getReserves() view returns (uint112, uint112, uint32)",
  "function token0() view returns (address)",
  "function totalSupply() view returns (uint256)",
]);
/** Rules of CRYPY's tax token (and look-alikes); a plain token simply fails these reads. */
const rulesAbi = parseAbi([
  "function isExempt(address) view returns (bool)",
  "function tradingOpen() view returns (bool)",
  "function isPool(address) view returns (bool)",
  "function sellTaxBps() view returns (uint16)",
  "function maxTx() view returns (uint256)",
]);

const ok = <T>(r: { status: string; result?: unknown } | undefined): T | null =>
  r && r.status === "success" ? (r.result as T) : null;

/** Router error texts (UniswapV2Router02 and forks) → short codes the page explains. */
export function routerReason(error: unknown): string | null {
  let e = error as { message?: unknown; details?: unknown; shortMessage?: unknown; cause?: unknown } | undefined;
  for (let i = 0; e && i < 8; i++) {
    const text = `${String(e.shortMessage ?? "")} ${String(e.message ?? "")} ${String(e.details ?? "")}`;
    if (/insufficient funds|out ?of ?funds/i.test(text)) return "insufficient-funds";
    if (/EXPIRED/.test(text)) return "expired";
    if (/INSUFFICIENT_[AB]_AMOUNT/.test(text)) return "price-moved";
    if (/TRANSFER_FROM_FAILED|transfer amount exceeds|TransferHelper/i.test(text)) return "transfer-failed";
    if (/INSUFFICIENT_LIQUIDITY_MINTED/.test(text)) return "too-small";
    e = e.cause as typeof e;
  }
  return null;
}

function liquidityFailure(error: unknown): { status: CreateFailure; reason?: string } {
  const f = failure(error);
  if (f.status !== "test-failed") return f;
  const reason = routerReason(error) ?? f.reason;
  return reason ? { status: "test-failed", reason } : { status: "test-failed" };
}

export async function liquidityState(config: Config, request: LiquidityRequest): Promise<LiquidityState> {
  const empty = (status: LiquidityState["status"]): LiquidityState => ({
    status,
    pool: null,
    exists: false,
    tokenReserve: "0",
    pairReserve: "0",
    totalSupply: "0",
    token: null,
    pairCoin: { symbol: "", decimals: 18 },
    balances: null,
    rules: null,
  });
  let route;
  try {
    route = routeOf(request);
  } catch {
    return empty("unsupported");
  }
  const chainId = request.chainId as ChainId;
  const account = request.account ? getAddress(request.account) : null;
  const chain = config.chains.find((c) => c.id === request.chainId);
  const nativeSymbol = chain?.nativeCurrency.symbol ?? "";
  const who = account ?? zeroAddress;
  const reads = [
    { address: route.token, abi: erc20Abi, functionName: "symbol" },
    { address: route.token, abi: erc20Abi, functionName: "decimals" },
    { address: route.token, abi: erc20Abi, functionName: "balanceOf", args: [who] },
    { address: route.pairCoin, abi: erc20Abi, functionName: "symbol" },
    { address: route.pairCoin, abi: erc20Abi, functionName: "decimals" },
    { address: route.pairCoin, abi: erc20Abi, functionName: "balanceOf", args: [who] },
    { address: route.pool, abi: pairAbi, functionName: "getReserves" },
    { address: route.pool, abi: pairAbi, functionName: "token0" },
    { address: route.pool, abi: pairAbi, functionName: "totalSupply" },
    { address: route.token, abi: rulesAbi, functionName: "isExempt", args: [who] },
    { address: route.token, abi: rulesAbi, functionName: "tradingOpen" },
    { address: route.token, abi: rulesAbi, functionName: "isPool", args: [route.pool] },
    { address: route.token, abi: rulesAbi, functionName: "sellTaxBps" },
    { address: route.token, abi: rulesAbi, functionName: "maxTx" },
    { address: route.token, abi: erc20Abi, functionName: "totalSupply" },
  ];
  let r: { status: string; result?: unknown }[];
  let coin: bigint | null = null;
  try {
    [r, coin] = await Promise.all([
      readContracts(config, {
        allowFailure: true,
        contracts: reads.map((c) => ({ ...c, chainId })) as never[],
      }) as Promise<{ status: string; result?: unknown }[]>,
      account && route.native
        ? getBalance(config, { chainId, address: account }).then((b) => b.value)
        : Promise.resolve(null),
    ]);
  } catch {
    return empty("unreachable");
  }
  const decimals = ok<number>(r[1]);
  if (decimals === null || decimals > 36) return empty("not-a-token");
  // Third-party text: control and direction characters removed, length capped.
  const symbol = sanitizeTokenText(ok<string>(r[0]), 24);
  const reserves = ok<readonly [bigint, bigint, number]>(r[6]);
  const token0 = ok<string>(r[7]);
  const supply = ok<bigint>(r[8]) ?? 0n;
  let tokenReserve = 0n;
  let pairReserve = 0n;
  if (reserves && token0) {
    const tokenFirst = getAddress(token0) === route.token;
    tokenReserve = tokenFirst ? reserves[0] : reserves[1];
    pairReserve = tokenFirst ? reserves[1] : reserves[0];
  }
  const exempt = ok<boolean>(r[9]);
  const open = ok<boolean>(r[10]);
  return {
    status: "ok",
    pool: route.pool,
    exists: tokenReserve > 0n && pairReserve > 0n,
    tokenReserve: String(tokenReserve),
    pairReserve: String(pairReserve),
    totalSupply: String(supply),
    token: { symbol, decimals, totalSupply: String(ok<bigint>(r[14]) ?? 0n) },
    pairCoin: route.native
      ? { symbol: nativeSymbol, decimals: 18 }
      : { symbol: sanitizeTokenText(ok<string>(r[3]), 24), decimals: ok<number>(r[4]) ?? 18 },
    balances: account
      ? {
          token: String(ok<bigint>(r[2]) ?? 0n),
          pair: String(route.native ? (coin ?? 0n) : (ok<bigint>(r[5]) ?? 0n)),
        }
      : null,
    rules:
      exempt !== null && open !== null
        ? {
            exempt,
            tradingOpen: open,
            poolMarked: ok<boolean>(r[11]) ?? false,
            sellTaxBps: Number(ok<number>(r[12]) ?? 0),
            maxTx: String(ok<bigint>(r[13]) ?? 0n),
          }
        : null,
  };
}

async function allowances(config: Config, order: LiquidityOrder) {
  const route = routeOf(order);
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);
  const r = await readContracts(config, {
    allowFailure: false,
    contracts: [
      { chainId, address: route.token, abi: erc20Abi, functionName: "allowance", args: [account, route.router] },
      { chainId, address: route.pairCoin, abi: erc20Abi, functionName: "allowance", args: [account, route.router] },
    ],
  });
  return { token: r[0], pair: route.native ? null : r[1], route };
}

/**
 * The wallet's LP tokens of the pool. A pool that doesn't exist yet (the first deposit creates it) has no code, so the
 * read answers nothing: that is 0 LP tokens, not a network failure (found on a BNB Chain fork: every new pool failed
 * with "The network couldn't be read just now").
 */
export async function lpBalanceOf(config: Config, order: LiquidityOrder): Promise<bigint> {
  try {
    return await readContract(config, {
      chainId: order.chainId as ChainId,
      address: routeOf(order).pool,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [getAddress(order.account)],
    });
  } catch (error) {
    if (error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionZeroDataError)) return 0n;
    throw error;
  }
}

export async function previewAddLiquidity(config: Config, order: LiquidityOrder): Promise<LiquidityPreview> {
  const empty: LiquidityPreview = { tested: false, approvals: [], gasCost: null, reason: null };
  let tx;
  try {
    tx = buildAddLiquidity(order);
  } catch {
    return { ...empty, reason: "invalid-order" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);
  let a;
  try {
    a = await allowances(config, order);
  } catch {
    return { ...empty, reason: "unreachable" };
  }
  const approvals: LiquidityPreview["approvals"] = [];
  if (a.token < BigInt(order.tokenAmount)) approvals.push("token");
  if (a.pair !== null && a.pair < BigInt(order.pairAmount)) approvals.push("pair");
  if (approvals.length > 0) {
    // The deposit can't be tested before the approvals; test the first approval instead.
    try {
      const side = approvals[0]!;
      const current = side === "token" ? a.token : a.pair!;
      const approve = buildApproveForRouter(order, side, current > 0n);
      await call(config, { chainId, account, to: approve.to, data: approve.data, value: 0n });
    } catch (error) {
      return { ...empty, approvals, reason: liquidityFailure(error).reason ?? "approve-failed" };
    }
    return { ...empty, approvals };
  }
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
  } catch (error) {
    const f = liquidityFailure(error);
    return { ...empty, reason: f.status === "insufficient-funds" ? "insufficient-funds" : (f.reason ?? "test-failed") };
  }
  let gasCost: string | null = null;
  try {
    const [gas, price] = await Promise.all([
      estimateGas(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
      getGasPrice(config, { chainId }),
    ]);
    gasCost = String(gas * price);
  } catch {
    // Tested, but no estimate.
  }
  return { tested: true, approvals: [], gasCost, reason: null };
}

async function sendApprove(
  config: Config,
  order: LiquidityOrder,
  side: "token" | "pair",
  reset: boolean,
  onStep: (step: LiquidityStep) => void,
): Promise<"ok" | LiquidityOutcome> {
  const tx = buildApproveForRouter(order, side, reset);
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    return liquidityFailure(error);
  }
  // The wallet's answer may never arrive (phone wallets): the allowance read from the chain also ends the wait.
  const need = reset ? 0n : BigInt(side === "token" ? order.tokenAmount : order.pairAmount);
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: 0n }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => {
      const now = (await allowances(config, order))[side] ?? 0n;
      return reset ? now === 0n : now >= need;
    },
    onHash: () => onStep("approveWait"),
  });
  return waitFailure(waited, liquidityFailure) ?? "ok";
}

export async function runAddLiquidity(
  config: Config,
  order: LiquidityOrder,
  onStep: (step: LiquidityStep) => void,
): Promise<LiquidityOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildAddLiquidity(order);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== order.account.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== order.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, order.chainId))) return { status: "wrong-network" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);

  // Steps 1 and 2: exact approvals, only where the allowance doesn't cover the amount yet.
  let a;
  try {
    a = await allowances(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  const sides: { side: "token" | "pair"; current: bigint; need: bigint }[] = [
    { side: "token", current: a.token, need: BigInt(order.tokenAmount) },
    ...(a.pair === null ? [] : [{ side: "pair" as const, current: a.pair, need: BigInt(order.pairAmount) }]),
  ];
  let approved = false;
  for (const { side, current, need } of sides) {
    if (current >= need) continue;
    if (current > 0n) {
      onStep("approving");
      const reset = await sendApprove(config, order, side, true, onStep);
      if (reset !== "ok") return reset;
    }
    onStep(side === "token" ? "approve" : "approvePair");
    const done = await sendApprove(config, order, side, false, onStep);
    if (done !== "ok") return done;
    approved = true;
  }

  // Step 3: the deposit. Right after an approval the answering node may not have seen its block yet, so the test is
  // tried again a few times before it counts as failed (the approval is already paid for).
  onStep("testing");
  for (let attempt = 0; ; attempt++) {
    try {
      await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
      break;
    } catch (error) {
      if (!approved || attempt >= 3) return liquidityFailure(error);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  // The deposit: new LP tokens in the wallet, read from the chain, also end the wait.
  let lpBefore: bigint;
  try {
    lpBefore = await lpBalanceOf(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => (await lpBalanceOf(config, order)) > lpBefore,
    onHash: () => onStep("pending"),
  });
  const stop = waitFailure(waited, liquidityFailure);
  if (stop) return stop;
  // Done on the chain, but the wallet's answer never came: nothing to read the amounts from.
  if (waited.status !== "done" || !waited.hash) return { status: "failed", reason: "unseen" };
  const hash = waited.hash;
  let result;
  try {
    result = await receiptOf(config, order.chainId, hash);
  } catch {
    return { status: "sent", hash };
  }
  if (result.cancelled || result.receipt.status !== "success") return { status: "reverted", hash: result.hash };
  const pool = a.route.pool;
  let liquidity: string | null = null;
  for (const log of result.receipt.logs) {
    if (log.address.toLowerCase() !== pool.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: erc20Abi, data: log.data, topics: log.topics });
      if (event.eventName === "Transfer" && event.args.from === zeroAddress && getAddress(event.args.to) === account)
        liquidity = String(event.args.value);
    } catch {
      // Sync, Mint or another event of the pool.
    }
  }
  return { status: "added", hash: result.hash, pool, liquidity };
}
