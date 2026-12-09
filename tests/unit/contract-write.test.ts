import { type AbiFunction, encodeErrorResult, encodeFunctionData, maxUint256 } from "viem";
import { describe, expect, it } from "vitest";
import { type AbiError, cleanErrors, parsePastedAbi } from "@/lib/contracts/abi";
import {
  buildWrite,
  decodeRevert,
  isAccessRevert,
  needsTick,
  parseUnitsText,
  riskOf,
  sharedReadOnly,
  tokenAmountIndex,
} from "@/lib/contracts/write";
import { assertContractWrite } from "@/wallets/evm/contract-write";

const fn = (
  name: string,
  inputs: { name: string; type: string }[] = [],
  stateMutability: AbiFunction["stateMutability"] = "nonpayable",
): AbiFunction => ({ type: "function", name, stateMutability, inputs, outputs: [] });

const transfer = fn("transfer", [
  { name: "to", type: "address" },
  { name: "amount", type: "uint256" },
]);
const approve = fn("approve", [
  { name: "spender", type: "address" },
  { name: "amount", type: "uint256" },
]);
const deposit = fn("deposit", [], "payable");
const TO = "0x1111111111111111111111111111111111111111";

describe("risk classification", () => {
  it("marks access and final calls, everything else normal", () => {
    expect(riskOf(transfer)).toBe("normal");
    expect(riskOf(approve)).toBe("access");
    expect(riskOf(fn("setApprovalForAll"))).toBe("access");
    expect(riskOf(fn("permit"))).toBe("access");
    expect(riskOf(fn("renounceOwnership"))).toBe("final");
    expect(riskOf(fn("transferOwnership"))).toBe("final");
    expect(riskOf(fn("upgradeToAndCall"))).toBe("final");
    expect(riskOf(fn("diamondCut"))).toBe("final");
    expect(riskOf(fn("openTrading"))).toBe("normal");
  });

  it("asks for the extra tick only for final calls, unlimited approvals and approval for all", () => {
    expect(needsTick(approve, [TO, 5n])).toBe(false);
    expect(needsTick(approve, [TO, maxUint256])).toBe(true);
    expect(needsTick(fn("setApprovalForAll"), [TO, true])).toBe(true);
    expect(needsTick(fn("setApprovalForAll"), [TO, false])).toBe(false);
    expect(needsTick(fn("renounceOwnership"), [])).toBe(true);
    expect(needsTick(transfer, [TO, maxUint256])).toBe(false);
    // An approval of the whole supply or more is unlimited in effect.
    expect(needsTick(approve, [TO, 10n ** 47n], 10n ** 27n)).toBe(true);
    expect(needsTick(approve, [TO, 10n ** 27n], 10n ** 27n)).toBe(true);
    expect(needsTick(approve, [TO, 10n ** 20n], 10n ** 27n)).toBe(false);
    expect(needsTick(fn("grantRole"), [])).toBe(true);
  });
});

describe("amount conversion", () => {
  it("reads token units with the token's decimals, never more decimals than it has", () => {
    expect(parseUnitsText("1000.5", 18)).toBe(1_000_500_000_000_000_000_000n);
    expect(parseUnitsText("1 000_000", 0)).toBe(1_000_000n);
    // A comma may be a decimal mark ("0,01" in many languages): refused, never guessed.
    expect(parseUnitsText("0,01", 18)).toBeNull();
    expect(parseUnitsText("1,000.5", 18)).toBeNull();
    expect(parseUnitsText("1,5", 18)).toBeNull();
    expect(parseUnitsText("1.5", 6)).toBe(1_500_000n);
    expect(parseUnitsText("0.0000001", 6)).toBeNull();
    expect(parseUnitsText("1.50", 1)).toBe(15n);
    expect(parseUnitsText("-1", 18)).toBeNull();
    expect(parseUnitsText("1e18", 18)).toBeNull();
    expect(parseUnitsText("abc", 18)).toBeNull();
  });

  it("converts only the amount of a known ERC-20 call and builds calldata with the ABI encoder", () => {
    expect(tokenAmountIndex(transfer)).toBe(1);
    expect(tokenAmountIndex(fn("setFee", [{ name: "fee", type: "uint256" }]))).toBe(-1);
    const built = buildWrite(transfer, { args: [TO, "2.5"], value: "" }, { decimals: 6, nativeDecimals: 18 });
    expect(built).toMatchObject({ ok: true, value: 0n });
    if (!built.ok) throw new Error();
    expect(built.args[1]).toBe(2_500_000n);
    expect(built.data).toBe(encodeFunctionData({ abi: [transfer], functionName: "transfer", args: [TO, 2_500_000n] }));
    const unlimited = buildWrite(approve, { args: [TO, "unlimited"], value: "" }, { decimals: 6, nativeDecimals: 18 });
    expect(unlimited.ok && unlimited.args[1]).toBe(maxUint256);
    expect(buildWrite(transfer, { args: ["0x12", "1"], value: "" }, { decimals: 6, nativeDecimals: 18 })).toEqual({
      ok: false,
      field: 0,
    });
  });

  it("sends coin only with a payable call, in the network's decimals", () => {
    expect(buildWrite(deposit, { args: [], value: "0,01" }, { decimals: null, nativeDecimals: 18 })).toEqual({
      ok: false,
      field: "value",
    });
    const paid = buildWrite(deposit, { args: [], value: "0.25" }, { decimals: null, nativeDecimals: 18 });
    expect(paid.ok && paid.value).toBe(250_000_000_000_000_000n);
    const ignored = buildWrite(transfer, { args: [TO, "1"], value: "5" }, { decimals: 0, nativeDecimals: 18 });
    expect(ignored.ok && ignored.value).toBe(0n);
    expect(buildWrite(deposit, { args: [], value: "x" }, { decimals: null, nativeDecimals: 18 })).toEqual({
      ok: false,
      field: "value",
    });
  });
});

describe("revert decoding and owner-only", () => {
  const errors: AbiError[] = cleanErrors([
    { type: "error", name: "OwnableUnauthorizedAccount", inputs: [{ name: "account", type: "address" }] },
    { type: "error", name: "TradingClosed", inputs: [] },
    { type: "event", name: "Junk", inputs: [] },
  ]);

  it("keeps only well-formed custom errors from an ABI", () => {
    expect(errors.map((e) => e.name)).toEqual(["OwnableUnauthorizedAccount", "TradingClosed"]);
    expect(parsePastedAbi(JSON.stringify([transfer, ...errors])).ok).toBe(true);
  });

  it("decodes custom errors, Error(string) and Panic, and recognises access refusals", () => {
    const custom = encodeErrorResult({ abi: errors, errorName: "OwnableUnauthorizedAccount", args: [TO] } as never);
    const decoded = decodeRevert(custom, errors);
    expect(decoded).toEqual({ kind: "error", name: "OwnableUnauthorizedAccount", args: [TO] });
    expect(isAccessRevert(decoded)).toBe(true);
    expect(
      isAccessRevert(decodeRevert(encodeErrorResult({ abi: errors, errorName: "TradingClosed" } as never), errors)),
    ).toBe(false);
    const reason = encodeErrorResult({
      abi: [{ type: "error", name: "Error", inputs: [{ name: "", type: "string" }] }],
      errorName: "Error",
      args: ["Ownable: caller is not the owner"],
    });
    expect(decodeRevert(reason)).toEqual({ kind: "reason", text: "Ownable: caller is not the owner" });
    expect(isAccessRevert(decodeRevert(reason))).toBe(true);
    const panic = encodeErrorResult({
      abi: [{ type: "error", name: "Panic", inputs: [{ name: "", type: "uint256" }] }],
      errorName: "Panic",
      args: [0x11n],
    });
    expect(decodeRevert(panic)).toEqual({ kind: "panic", code: "17" });
    const tricky = encodeErrorResult({
      abi: [{ type: "error", name: "Error", inputs: [{ name: "", type: "string" }] }],
      errorName: "Error",
      args: ["Paused‮ moc.liam"],
    });
    expect(decodeRevert(tricky)).toEqual({ kind: "reason", text: "Paused moc.liam" });
    expect(decodeRevert("0x")).toBeNull();
    expect(decodeRevert("0xdeadbeef", errors)).toBeNull();
  });
});

describe("shared links never pre-fill a write", () => {
  it("accepts a shared read function, refuses a write", () => {
    const balanceOf = { ...fn("balanceOf", [{ name: "a", type: "address" }]), stateMutability: "view" as const };
    expect(sharedReadOnly([balanceOf, transfer], "balanceOf(address)")).toBe(balanceOf);
    expect(sharedReadOnly([balanceOf, transfer], "transfer(address,uint256)")).toBeNull();
  });
});

describe("the wallet sends only the tested transaction", () => {
  const data = encodeFunctionData({ abi: [transfer], functionName: "transfer", args: [TO, 5n] });
  const request = {
    chainId: 56,
    from: TO,
    to: "0x2222222222222222222222222222222222222222",
    data,
    value: "0",
    fn: transfer,
    args: [TO, "5"],
  };

  it("rebuilds the calldata and accepts it when it matches", () => {
    expect(assertContractWrite(request)).toEqual({ to: "0x2222222222222222222222222222222222222222", data, value: 0n });
  });

  it("refuses changed calldata, a value on a non-payable function, a read function or bad arguments", () => {
    expect(() => assertContractWrite({ ...request, args: [TO, "6"] })).toThrow(/differs/);
    expect(() => assertContractWrite({ ...request, data: `${data}00` })).toThrow(/differs/);
    expect(() => assertContractWrite({ ...request, value: "1" })).toThrow(/value/);
    expect(() => assertContractWrite({ ...request, fn: { ...transfer, stateMutability: "view" } })).toThrow();
    expect(() => assertContractWrite({ ...request, args: [TO] })).toThrow(/arguments/);
  });

  it("allows a value on a payable function", () => {
    const payData = encodeFunctionData({ abi: [deposit], functionName: "deposit" });
    expect(assertContractWrite({ ...request, data: payData, fn: deposit, args: [], value: "7" }).value).toBe(7n);
  });
});
