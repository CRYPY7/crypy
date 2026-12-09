import { toFunctionSelector } from "viem";

/**
 * Function selectors found in a contract's bytecode (Contract Reader, unverified contracts). Solidity's function
 * dispatcher compares the call's first four bytes with each public function's selector: `PUSH4 <selector> EQ`
 * (often `DUP1 PUSH4 <selector> EQ PUSH2 <dest> JUMPI`). The code is walked opcode by opcode, so push data is never
 * mistaken for an instruction. Vyper and hand-written code may use other patterns: then fewer (or no) selectors are
 * found, which the page says.
 */
const PUSH1 = 0x60;
const PUSH4 = 0x63;
const PUSH32 = 0x7f;
const EQ = 0x14;
export const MAX_SELECTORS = 300;

export function bytecodeSelectors(code: string): string[] {
  const hex = code.startsWith("0x") ? code.slice(2) : code;
  if (!/^[0-9a-fA-F]*$/.test(hex)) return [];
  const bytes = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const found = new Set<string>();
  for (let pc = 0; pc < bytes.length; pc++) {
    const op = bytes[pc]!;
    if (op >= PUSH1 && op <= PUSH32) {
      const size = op - PUSH1 + 1;
      if (op === PUSH4 && pc + 5 < bytes.length && bytes[pc + 5] === EQ) {
        const value = Array.from(bytes.slice(pc + 1, pc + 5), (b) => b.toString(16).padStart(2, "0")).join("");
        if (value !== "00000000" && value !== "ffffffff") found.add(`0x${value}`);
        if (found.size >= MAX_SELECTORS) break;
      }
      pc += size;
    }
  }
  return [...found];
}

/** Common functions, so most tokens and contracts get names without asking a signature database. */
const COMMON = [
  "name()",
  "symbol()",
  "decimals()",
  "totalSupply()",
  "balanceOf(address)",
  "allowance(address,address)",
  "transfer(address,uint256)",
  "transferFrom(address,address,uint256)",
  "approve(address,uint256)",
  "increaseAllowance(address,uint256)",
  "decreaseAllowance(address,uint256)",
  "owner()",
  "getOwner()",
  "renounceOwnership()",
  "transferOwnership(address)",
  "paused()",
  "pause()",
  "unpause()",
  "mint(address,uint256)",
  "burn(uint256)",
  "burnFrom(address,uint256)",
  "implementation()",
  "admin()",
  "upgradeTo(address)",
  "upgradeToAndCall(address,bytes)",
  "proxiableUUID()",
  "supportsInterface(bytes4)",
  "ownerOf(uint256)",
  "tokenURI(uint256)",
  "getApproved(uint256)",
  "isApprovedForAll(address,address)",
  "setApprovalForAll(address,bool)",
  "safeTransferFrom(address,address,uint256)",
  "uniswapV2Pair()",
  "uniswapV2Router()",
  "factory()",
  "WETH()",
  "token0()",
  "token1()",
  "getReserves()",
  "maxTxAmount()",
  "_maxTxAmount()",
  "maxWalletSize()",
  "_maxWalletSize()",
  "buyFee()",
  "sellFee()",
  "taxFee()",
  "_taxFee()",
  "isExcludedFromFee(address)",
  "excludeFromFee(address)",
  "includeInFee(address)",
  "setFee(uint256)",
  "tradingOpen()",
  "openTrading()",
  "enableTrading()",
  "blacklist(address)",
  "isBlacklisted(address)",
  "setBot(address,bool)",
  "isBot(address)",
  "nonces(address)",
  "DOMAIN_SEPARATOR()",
  "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
  "multicall(bytes[])",
  "withdraw()",
  "withdraw(uint256)",
  "deposit()",
];

export const COMMON_SELECTORS: ReadonlyMap<string, string> = new Map(
  COMMON.map((signature) => [toFunctionSelector(`function ${signature}`), signature]),
);

export type GuessKind = "read" | "write" | "unknown";

const WRITE_NAME =
  /^(set|transfer|approve|increase|decrease|renounce|mint|burn|pause|unpause|upgrade|withdraw|deposit|open|enable|disable|exclude|include|blacklist|whitelist|add|remove|swap|claim|stake|unstake|lock|unlock|update|execute|initialize|init|permit|multicall|safe|airdrop|rescue|recover|skim|sync|launch|start|stop|toggle|manual)/i;

/**
 * Whether a guessed signature looks like a read. Only a guess without inputs is offered as "read possible" (a read
 * call is harmless either way: eth_call can't change anything).
 */
export function guessKind(signature: string | null): GuessKind {
  if (!signature) return "unknown";
  const name = signature.slice(0, signature.indexOf("("));
  if (WRITE_NAME.test(name)) return "write";
  return "read";
}

/** What common no-input reads return, so their answers show as values instead of raw bytes. */
const KNOWN_OUTPUT: Record<string, string> = {
  name: "string",
  symbol: "string",
  decimals: "uint8",
  totalSupply: "uint256",
  owner: "address",
  getOwner: "address",
  implementation: "address",
  admin: "address",
  factory: "address",
  WETH: "address",
  token0: "address",
  token1: "address",
  uniswapV2Pair: "address",
  uniswapV2Router: "address",
  paused: "bool",
  tradingOpen: "bool",
};

/**
 * "decimals()" → a minimal ABI entry for a guessed read without inputs: with its output type when it is a common one,
 * else no outputs (the raw answer is shown). null for a signature with inputs.
 */
export function guessedFunction(signature: string) {
  const match = /^([A-Za-z_$][A-Za-z0-9_$]*)\(\)$/.exec(signature);
  if (!match) return null;
  const name = match[1]!;
  const known = COMMON_SELECTORS.has(toFunctionSelector(`function ${signature}`)) ? KNOWN_OUTPUT[name] : undefined;
  return {
    type: "function" as const,
    name,
    stateMutability: "view" as const,
    inputs: [],
    outputs: known ? [{ name: "", type: known }] : [],
  };
}
