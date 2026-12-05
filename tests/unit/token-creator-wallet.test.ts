import { describe, expect, it, vi } from "vitest";
import { type Hex, decodeFunctionData, encodeFunctionData, getAddress, zeroAddress } from "viem";
import { emptyForm, toCreateArgs } from "@/lib/token-creator/form";
import { standardFactoryAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import type { CreateOrder } from "@/wallets/types";

const FACTORY = "0x5555555555555555555555555555555555555555";
vi.mock("@/config/token-creator", async (original) => {
  const real = await original<typeof import("@/config/token-creator")>();
  return {
    ...real,
    factoryFor: (chain: string, kind: string) => (chain === "bsc" && kind === "standard" ? FACTORY : null),
  };
});
const { assertCreate, assertOwnerAction, buildCreate, buildOwnerAction, orderValue } =
  await import("@/wallets/evm/create-token");
const { createdAddress } = await import("@/wallets/evm/create-token-runner");

const ME = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const form = { ...emptyForm("bsc"), name: "Sunrise Coin", symbol: "SUN", supply: "1000000" };
const order = (over: Partial<CreateOrder> = {}): CreateOrder => ({
  chainId: 56,
  creator: ME,
  args: toCreateArgs(form, ME),
  salt: `0x${"01".repeat(32)}`,
  fee: "100000000000000000",
  pass: null,
  ...over,
});

describe("the factory's answer", () => {
  it("accepts only one ABI-encoded, non-zero address", () => {
    const word = (hex: string) => `0x${hex.padStart(64, "0")}` as Hex;
    expect(createdAddress(word(OTHER.slice(2)))).toBe(getAddress(OTHER));
    expect(createdAddress(undefined)).toBeNull();
    expect(createdAddress("0x")).toBeNull();
    expect(createdAddress(word("0"))).toBeNull();
    expect(createdAddress(`0x${"ff".repeat(32)}`)).toBeNull();
    expect(createdAddress(`${word(OTHER.slice(2))}00` as Hex)).toBeNull();
  });
});

describe("Token Creator transaction builder", () => {
  it("calls only the configured factory, with the factory's fee", () => {
    const tx = buildCreate(order());
    expect(tx.to).toBe(getAddress(FACTORY));
    expect(tx.value).toBe(100000000000000000n);
    const { functionName, args } = decodeFunctionData({ abi: standardFactoryAbi, data: tx.data });
    expect(functionName).toBe("createToken");
    expect((args[0] as { owner: string }).owner).toBe(getAddress(ME));
  });

  it("pays the Pro pass fee when there is a pass", () => {
    const pass = { fee: "50000000000000000", nonce: "7", expiry: "1800000000", signature: `0x${"ab".repeat(65)}` };
    expect(orderValue(order({ pass }))).toBe(50000000000000000n);
    expect(buildCreate(order({ pass })).value).toBe(50000000000000000n);
    expect(() => buildCreate(order({ pass: { ...pass, signature: "0x12" } }))).toThrow();
    // A pass may only lower the fee: a pass above the factory fee is refused before the wallet opens.
    expect(() => buildCreate(order({ pass: { ...pass, fee: "100000000000000001" } }))).toThrow(/pass above the fee/);
    expect(() => buildCreate(order({ pass: { ...pass, fee: "-1" } }))).toThrow();
  });

  it("refuses networks or kinds without a factory, and anything but the exact call", () => {
    expect(() => buildCreate(order({ chainId: 1 }))).toThrow(/no CRYPY factory/);
    const tax = toCreateArgs({ ...form, kind: "tax" }, ME);
    expect(() => buildCreate(order({ args: tax }))).toThrow(/no CRYPY factory/);
    const good = buildCreate(order());
    expect(() => assertCreate({ ...good, to: OTHER }, order())).toThrow(/not the CRYPY factory/);
    expect(() => assertCreate({ ...good, value: 1n }, order())).toThrow(/wrong value/);
    expect(() => assertCreate({ ...good, data: `${good.data}00` }, order())).toThrow();
    // The owner may only be the creator or nobody.
    const someoneElse = { ...order().args, params: { ...order().args.params, owner: getAddress(OTHER) } };
    expect(() => buildCreate(order({ args: someoneElse }))).toThrow(/owner/);
    const nobody = { ...order().args, params: { ...order().args.params, owner: zeroAddress } };
    expect(() => buildCreate(order({ args: nobody }))).not.toThrow();
  });

  it("builds owner actions to the token itself, with no value", () => {
    const action = { chainId: 56, token: OTHER, owner: ME, action: "setPool" as const, pool: ME };
    const tx = buildOwnerAction(action);
    expect(tx.to).toBe(getAddress(OTHER));
    expect(tx.value).toBe(0n);
    expect(decodeFunctionData({ abi: taxTokenAbi, data: tx.data })).toMatchObject({
      functionName: "setPool",
      args: [getAddress(ME), true],
    });
    expect(() => buildOwnerAction({ ...action, pool: undefined })).toThrow(/bad pool/);
    const open = buildOwnerAction({ ...action, action: "openTrading" });
    const renounce = encodeFunctionData({ abi: taxTokenAbi, functionName: "renounceOwnership" }) as Hex;
    expect(() => assertOwnerAction({ ...open, data: renounce }, { ...action, action: "openTrading" })).toThrow();
    expect(() => assertOwnerAction({ ...open, value: 1n }, { ...action, action: "openTrading" })).toThrow();
  });
});
