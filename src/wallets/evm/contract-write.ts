/**
 * Checks for the Contract Reader write flow (contract-write-runner.ts). Pure, unit-tested. The transaction the wallet
 * is asked to send must be exactly the one CRYPY tested: same contract, same calldata, same value. The calldata is
 * rebuilt here from the ABI entry and the arguments with the ABI encoder; raw calldata is never accepted as such.
 */
import { type Hex, encodeFunctionData, getAddress, isAddress } from "viem";
import { cleanFunctions, parseArg } from "@/lib/contracts/abi";
import { isWrite } from "@/lib/contracts/write";
import type { ContractWriteRequest } from "../types";

export function assertContractWrite(r: ContractWriteRequest): { to: Hex; data: Hex; value: bigint } {
  if (!isAddress(r.to, { strict: false }) || !isAddress(r.from, { strict: false })) throw new Error("write: address");
  const fn = cleanFunctions([r.fn])[0];
  if (!fn || !isWrite(fn)) throw new Error("write: not a write function");
  if (!Array.isArray(r.args) || r.args.length !== fn.inputs.length) throw new Error("write: arguments");
  const parsed = fn.inputs.map((p, i) => parseArg(p, r.args[i]));
  if (parsed.some((a) => !a.ok)) throw new Error("write: arguments");
  const data = encodeFunctionData({
    abi: [fn],
    functionName: fn.name,
    args: parsed.map((a) => (a as { value: unknown }).value),
  });
  if (data.toLowerCase() !== String(r.data).toLowerCase()) throw new Error("write: calldata differs from the test");
  if (!/^\d{1,78}$/.test(r.value)) throw new Error("write: value");
  const value = BigInt(r.value);
  if (value > 0n && fn.stateMutability !== "payable") throw new Error("write: value on a non-payable function");
  return { to: getAddress(r.to.toLowerCase()), data, value };
}
