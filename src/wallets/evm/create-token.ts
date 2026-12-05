/**
 * Token Creator transactions (reviewed module, like revoke.ts and payment.ts). Built and checked in the browser before
 * the wallet opens; `assertCreate` decodes the final calldata again and refuses anything else, so a bug elsewhere can't
 * turn a creation into a different transaction. Unit-tested (tests/unit/token-creator-wallet.test.ts).
 *
 *   createToken   to: the CRYPY factory for that network and token kind, from config/token-creator.ts (never an
 *                 address from a server answer); value: the factory's fee (or the Pro pass fee); the token's owner is
 *                 the creator or nobody.
 *   owner actions to: the token just created; value 0; one of setPool(pool, true), openTrading(), renounceOwnership().
 */
import { type Hex, decodeFunctionData, encodeFunctionData, getAddress, isAddress, isHex, zeroAddress } from "viem";
import { getChainByEvmId } from "@/config/chains";
import { factoryFor } from "@/config/token-creator";
import { standardFactoryAbi, taxFactoryAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import type { CreateArgs } from "@/lib/token-creator/form";
import type { CreateOrder, TokenOwnerAction } from "../types";

export interface CreateTx {
  chainId: number;
  to: `0x${string}`;
  data: Hex;
  value: bigint;
}

const EMPTY_PASS = { fee: 0n, nonce: 0n, expiry: 0n, signature: "0x" as Hex };

function passArg(order: CreateOrder) {
  if (!order.pass) return EMPTY_PASS;
  const { fee, nonce, expiry, signature } = order.pass;
  if (!/^\d{1,78}$/.test(fee) || !/^\d{1,78}$/.test(nonce) || !/^\d{1,20}$/.test(expiry))
    throw new Error("create: bad pass");
  if (!isHex(signature) || signature.length !== 132) throw new Error("create: bad pass signature");
  return { fee: BigInt(fee), nonce: BigInt(nonce), expiry: BigInt(expiry), signature: signature as Hex };
}

function factoryOf(order: CreateOrder): `0x${string}` {
  const chain = getChainByEvmId(order.chainId);
  const factory = chain ? factoryFor(chain.key, order.args.kind) : null;
  if (!factory) throw new Error("create: no CRYPY factory on this network");
  return getAddress(factory);
}

/** What the wallet will be asked to pay: the factory fee, or the Pro pass fee when there is a pass. */
export function orderValue(order: CreateOrder): bigint {
  if (!/^\d{1,78}$/.test(order.fee)) throw new Error("create: bad fee");
  if (!order.pass) return BigInt(order.fee);
  if (!/^\d{1,78}$/.test(order.pass.fee)) throw new Error("create: bad pass");
  // A pass only ever lowers the fee (the factory refuses anything else too): never pay more because a server said so.
  if (BigInt(order.pass.fee) > BigInt(order.fee)) throw new Error("create: pass above the fee");
  return BigInt(order.pass.fee);
}

function encodeCreate(args: CreateArgs, salt: Hex, pass: ReturnType<typeof passArg>): Hex {
  return args.kind === "standard"
    ? encodeFunctionData({ abi: standardFactoryAbi, functionName: "createToken", args: [args.params, salt, pass] })
    : encodeFunctionData({
        abi: taxFactoryAbi,
        functionName: "createToken",
        args: [args.params, args.config!, salt, pass],
      });
}

export function buildCreate(order: CreateOrder): CreateTx {
  if (!isAddress(order.creator, { strict: false })) throw new Error("create: bad creator");
  if (!isHex(order.salt) || order.salt.length !== 66) throw new Error("create: bad salt");
  if ((order.args.kind === "tax") !== (order.args.config !== null)) throw new Error("create: kind and settings differ");
  const tx = {
    chainId: order.chainId,
    to: factoryOf(order),
    data: encodeCreate(order.args, order.salt as Hex, passArg(order)),
    value: orderValue(order),
  };
  assertCreate(tx, order);
  return tx;
}

/** Throws unless `tx` is exactly the createToken call for `order`. */
export function assertCreate(
  tx: { chainId: number; to: string; data: string; value: bigint },
  order: CreateOrder,
): void {
  const factory = factoryOf(order);
  if (tx.chainId !== order.chainId) throw new Error("create: wrong network");
  if (tx.to.toLowerCase() !== factory.toLowerCase()) throw new Error("create: not the CRYPY factory");
  if (tx.value !== orderValue(order)) throw new Error("create: wrong value");
  const creator = getAddress(order.creator);
  const abi = order.args.kind === "standard" ? standardFactoryAbi : taxFactoryAbi;
  const { functionName, args } = decodeFunctionData({ abi, data: tx.data as Hex });
  if (functionName !== "createToken") throw new Error("create: wrong function");
  const params = args[0];
  if (params.owner !== zeroAddress && params.owner.toLowerCase() !== creator.toLowerCase())
    throw new Error("create: owner must be the creator or nobody");
  if (params.recipient === zeroAddress) throw new Error("create: no recipient");
  // Re-encoding must give the same bytes (no trailing data, no other arguments).
  const again = encodeCreate(order.args, order.salt as Hex, passArg(order));
  if (again.toLowerCase() !== tx.data.toLowerCase()) throw new Error("create: calldata differs");
}

export interface OwnerActionTx {
  chainId: number;
  to: `0x${string}`;
  data: Hex;
  value: 0n;
}

function encodeOwnerAction(a: TokenOwnerAction): Hex {
  if (a.action === "setPool")
    return encodeFunctionData({ abi: taxTokenAbi, functionName: "setPool", args: [getAddress(a.pool!), true] });
  if (a.action === "openTrading") return encodeFunctionData({ abi: taxTokenAbi, functionName: "openTrading" });
  return encodeFunctionData({ abi: taxTokenAbi, functionName: "renounceOwnership" });
}

export function buildOwnerAction(a: TokenOwnerAction): OwnerActionTx {
  if (!getChainByEvmId(a.chainId)) throw new Error("owner action: unknown network");
  if (!isAddress(a.token, { strict: false }) || !isAddress(a.owner, { strict: false }))
    throw new Error("owner action: bad address");
  if (a.action === "setPool" && (!a.pool || !isAddress(a.pool, { strict: false }) || a.pool === zeroAddress))
    throw new Error("owner action: bad pool");
  const tx: OwnerActionTx = { chainId: a.chainId, to: getAddress(a.token), data: encodeOwnerAction(a), value: 0n };
  assertOwnerAction(tx, a);
  return tx;
}

export function assertOwnerAction(tx: { to: string; data: string; value?: bigint }, a: TokenOwnerAction): void {
  if ((tx.value ?? 0n) !== 0n) throw new Error("owner action: value must be 0");
  if (tx.to.toLowerCase() !== a.token.toLowerCase()) throw new Error("owner action: wrong contract");
  const { functionName } = decodeFunctionData({ abi: taxTokenAbi, data: tx.data as Hex });
  if (functionName !== a.action) throw new Error("owner action: wrong function");
  if (encodeOwnerAction(a).toLowerCase() !== tx.data.toLowerCase()) throw new Error("owner action: calldata differs");
}
