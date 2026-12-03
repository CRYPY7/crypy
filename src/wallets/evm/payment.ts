/**
 * The only payment a wallet is ever asked to make (X-26), checked in the browser before the wallet opens: it must go
 * to CRYPY's treasury (the constant in config/payments.ts, not an address from a server answer), in the chain's own
 * coin or that chain's USDT/USDC contract, for the quoted amount, from the wallet that is signed in.
 */
import { encodeFunctionData, erc20Abi, getAddress } from "viem";
import { getChain } from "@/config/chains";
import { TREASURY_ADDRESS, payOption } from "@/config/payments";

export interface PayQuote {
  id: string;
  chain: string;
  coin: string;
  token: string | null;
  to: string;
  payer: string;
  amountRaw: string;
}

export interface PaymentTx {
  chainId: number;
  to: `0x${string}`;
  value: bigint;
  data?: `0x${string}`;
}

export function buildPayment(q: PayQuote): PaymentTx {
  const chain = getChain(q.chain);
  const option = payOption(q.chain, q.coin);
  if (!chain || !option) throw new Error("payment: unknown network or coin");
  if (q.to.toLowerCase() !== TREASURY_ADDRESS.toLowerCase()) throw new Error("payment: not CRYPY's treasury");
  if ((q.token?.toLowerCase() ?? null) !== (option.token?.toLowerCase() ?? null)) throw new Error("payment: token");
  if (!/^[1-9]\d{0,40}$/.test(q.amountRaw)) throw new Error("payment: amount");
  const amount = BigInt(q.amountRaw);
  const treasury = getAddress(TREASURY_ADDRESS);
  if (!option.token) return { chainId: chain.evmChainId, to: treasury, value: amount };
  return {
    chainId: chain.evmChainId,
    to: getAddress(option.token),
    value: 0n,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [treasury, amount] }),
  };
}
