import { afterAll, describe, expect, it } from "vitest";
import {
  type Hex,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  recoverTypedDataAddress,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

process.env.PGLITE_DIR = "memory";
const { cannotList, emptyForm, ownerPowers, percentToBps, toCreateArgs, validateForm } =
  await import("@/lib/token-creator/form");
const { V2_POOLS, decodeTokenCreated, kindOfTemplate, matchesTemplate, templateTopic, v2PairAddress, mainPool } =
  await import("@/lib/token-creator/onchain");
const { standardFactoryAbi, standardTokenAbi, taxFactoryAbi, taxTokenAbi } =
  await import("@/lib/token-creator/abi.generated");
const { PASS_DOMAIN_NAMES, PASS_TYPES, proFee, signPass } = await import("@/server/token-creator/pass");
const { constructorArgsFromCall, contractIdentifier, retryDelayMs, standardJsonInput } =
  await import("@/server/token-creator/verify");
const store = await import("@/server/token-creator/store");
const { viewOf } = await import("@/server/token-creator/view");
const { madeWithCrypy } = await import("@/server/token-creator/made-with");
const { resetDb } = await import("@/server/db/client");
const templates = (await import("@/server/token-creator/templates.generated.json")).default;
type TokenForm = import("@/lib/token-creator/form").TokenForm;

const ME = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const THIRD = "0x3333333333333333333333333333333333333333";

const base = (over: Partial<TokenForm> = {}): TokenForm => ({
  ...emptyForm("bsc"),
  name: "Sunrise Coin",
  symbol: "SUN",
  supply: "1,000,000",
  ...over,
});
const codes = (form: TokenForm, creator = ME) => validateForm(form, creator).map((i) => `${i.field}:${i.code}`);

afterAll(() => resetDb());

describe("token form", () => {
  it("accepts a plain standard token and builds its exact arguments", () => {
    expect(codes(base())).toEqual([]);
    const args = toCreateArgs(base(), ME);
    expect(args.kind).toBe("standard");
    expect(args.config).toBeNull();
    expect(args.params).toEqual({
      name: "Sunrise Coin",
      symbol: "SUN",
      decimals: 18,
      supply: 1_000_000n,
      mintCap: 0n,
      recipient: getAddress(ME),
      owner: getAddress(ME),
      burnable: true,
    });
  });

  it("checks names, symbols, supply, decimals and the cap", () => {
    expect(codes(base({ name: "" }))).toContain("name:required");
    expect(codes(base({ name: "A".repeat(41) }))).toContain("name:nameLength");
    expect(codes(base({ name: "Bad<script>" }))).toContain("name:nameChars");
    expect(codes(base({ symbol: "sun" }))).toContain("symbol:symbolChars");
    expect(codes(base({ symbol: "ABCDEFGHIJKL" }))).toContain("symbol:symbolLength");
    expect(codes(base({ supply: "1.5" }))).toContain("supply:supplyNumber");
    expect(codes(base({ supply: "0" }))).toContain("supply:supplyRange");
    expect(codes(base({ supply: "1000000000000001" }))).toContain("supply:supplyRange");
    expect(codes(base({ decimals: 5 }))).toContain("decimals:decimalsRange");
    expect(codes(base({ supplyType: "capped", cap: "1000000" }))).toContain("cap:capRange");
    expect(codes(base({ supplyType: "capped", cap: "2000001" }))).toContain("cap:capRange");
    expect(codes(base({ supplyType: "capped", cap: "2000000" }))).toEqual([]);
    expect(codes(base({ recipient: "0x123" }))).toContain("recipient:address");
    expect(codes(base({ recipient: zeroAddress }))).toContain("recipient:address");
  });

  it("checks taxes, tax wallets, limits and exempt wallets for tax tokens", () => {
    const tax = (over: Partial<TokenForm>) => base({ kind: "tax", ...over });
    expect(codes(tax({}))).toEqual([]);
    expect(codes(tax({ buyTax: "10.01" }))).toContain("buyTax:taxBuyMax");
    expect(codes(tax({ sellTax: "abc" }))).toContain("sellTax:taxNumber");
    expect(codes(tax({ transferTax: "5.5" }))).toContain("transferTax:taxTransferMax");
    expect(codes(tax({ buyTax: "2", taxWallets: [] }))).toContain("taxWallets:taxWalletsNeeded");
    expect(codes(tax({ buyTax: "2", taxWallets: [{ address: OTHER, share: "60" }] }))).toContain(
      "taxWallets:sharesSum",
    );
    expect(
      codes(
        tax({
          buyTax: "2",
          taxWallets: [
            { address: OTHER, share: "50" },
            { address: OTHER, share: "50" },
          ],
        }),
      ),
    ).toContain("taxWallets:taxWalletDuplicate");
    expect(codes(tax({ maxTx: "0.4" }))).toContain("maxTx:maxTxMin");
    expect(codes(tax({ maxWallet: "0.9" }))).toContain("maxWallet:maxWalletMin");
    expect(codes(tax({ cooldown: "61" }))).toContain("cooldown:cooldownRange");
    expect(codes(tax({ exempt: [ME] }))).toContain("exempt:exemptDuplicate");
    expect(
      codes(tax({ exempt: Array.from({ length: 10 }, (_, i) => `0x${String(i + 1).padStart(40, "0")}`) })),
    ).toContain("exempt:exemptMax");
  });

  it("turns percentages into basis points and limits into token amounts", () => {
    expect(percentToBps("2.5")).toBe(250);
    expect(percentToBps("2,5")).toBe(250);
    expect(percentToBps("1,000")).toBeNull();
    expect(percentToBps("0")).toBe(0);
    expect(percentToBps("1.234")).toBeNull();
    const args = toCreateArgs(
      base({
        kind: "tax",
        supply: "1000",
        decimals: 18,
        buyTax: "3",
        sellTax: "5",
        taxWallets: [
          { address: OTHER, share: "70" },
          { address: THIRD, share: "30" },
        ],
        maxTx: "1",
        maxWallet: "2",
        cooldown: "30",
        owner: "none",
      }),
      ME,
    );
    expect(args.params.owner).toBe(zeroAddress);
    expect(args.config).toMatchObject({
      buyTaxBps: 300,
      sellTaxBps: 500,
      transferTaxBps: 0,
      taxWallets: [getAddress(OTHER), getAddress(THIRD)],
      taxShares: [7000, 3000],
      pools: [],
      maxTx: 10n * 10n ** 18n,
      maxWallet: 20n * 10n ** 18n,
      cooldown: 30,
    });
    expect(() => toCreateArgs(base({ name: "" }), ME)).toThrow();
  });

  it("lists owner powers and what the token can never do", () => {
    expect(ownerPowers(base({ owner: "none", supplyType: "capped", cap: "1500000" }))).toEqual([]);
    expect(ownerPowers(base({ supplyType: "capped", cap: "1500000" }))).toEqual(["mint"]);
    expect(ownerPowers(base({ kind: "tax", buyTax: "1", taxWallets: [{ address: OTHER, share: "100" }] }))).toEqual([
      "lowerTaxes",
      "changeTaxWallets",
      "openTrading",
      "markPools",
      "exempt",
      "rescue",
    ]);
    expect(cannotList(base())).toEqual(["blockSelling", "pause", "mint", "changeCode"]);
    expect(cannotList(base({ kind: "tax", supplyType: "capped" }))).toEqual([
      "blockSelling",
      "pause",
      "raiseTaxes",
      "changeCode",
    ]);
  });
});

describe("on-chain helpers", () => {
  it("computes real v2 pool addresses (PancakeSwap WBNB/BUSD, Uniswap WETH/USDC)", () => {
    expect(v2PairAddress(V2_POOLS.bsc!, V2_POOLS.bsc!.wrapped, "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56")).toBe(
      "0x58F876857a02D6762E0101bb5C46A8c1ED44Dc16",
    );
    expect(
      v2PairAddress(V2_POOLS.ethereum!, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", V2_POOLS.ethereum!.wrapped),
    ).toBe("0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc");
    expect(mainPool("bsc", OTHER)?.pairedWith).toBe("WBNB");
    expect(mainPool("optimism", OTHER)).toBeNull();
  });

  it("reads template ids", () => {
    expect(kindOfTemplate(templateTopic("standard"))).toBe("standard");
    expect(kindOfTemplate(templateTopic("tax"))).toBe("tax");
    expect(kindOfTemplate(`0x${"00".repeat(32)}`)).toBeNull();
  });

  it("decodes TokenCreated and ignores other events", () => {
    const topics = encodeEventTopics({
      abi: standardFactoryAbi,
      eventName: "TokenCreated",
      args: { token: OTHER, creator: ME, template: templateTopic("tax") },
    }) as Hex[];
    const data = encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint256" }, { type: "bool" }],
      [56n, 150000000000000000n, false],
    );
    expect(decodeTokenCreated({ topics, data })).toEqual({
      token: getAddress(OTHER),
      creator: getAddress(ME),
      kind: "tax",
      chainId: 56n,
      feePaid: 150000000000000000n,
      passUsed: false,
    });
    expect(
      decodeTokenCreated({ topics: [topics[0]!, topics[1]!, topics[2]!, `0x${"ab".repeat(32)}`], data }),
    ).toBeNull();
    expect(decodeTokenCreated({ topics: [`0x${"00".repeat(32)}`], data })).toBeNull();
  });

  it("matches a template's runtime code with immutable values masked, and nothing else", () => {
    for (const template of Object.values(templates.templates)) {
      const code = template.runtime;
      expect(matchesTemplate(code, template)).toBe(true);
      expect(template.immutables.length).toBeGreaterThan(0);
      const [start] = template.immutables[0]!;
      // A different value inside an immutable range (another token's name hash, say) still matches.
      const hex = code.replace(/^0x/, "");
      const inImmutable = `0x${hex.slice(0, start! * 2)}ff${hex.slice(start! * 2 + 2)}`;
      expect(matchesTemplate(inImmutable, template)).toBe(true);
      // One changed byte in the code itself doesn't.
      const flipAt = hex.length - 2;
      const changed = `0x${hex.slice(0, flipAt)}${hex.slice(flipAt) === "00" ? "01" : "00"}`;
      expect(matchesTemplate(changed, template)).toBe(false);
      expect(matchesTemplate(`${code}00`, template)).toBe(false);
      expect(matchesTemplate("0x", template)).toBe(false);
    }
  });
});

describe("Pro passes", () => {
  it("signs an EIP-712 pass the factory's signer check recovers, at half the fee", async () => {
    const key = `0x${"11".repeat(32)}` as Hex;
    const factory = "0x4444444444444444444444444444444444444444";
    const pass = await signPass(key, { kind: "tax", chainId: 56, factory, wallet: ME, fee: proFee(150n), now: 0 });
    expect(pass.fee).toBe("75");
    expect(pass.expiry).toBe(String(8 * 60));
    const recovered = await recoverTypedDataAddress({
      domain: { name: PASS_DOMAIN_NAMES.tax, version: "1", chainId: 56, verifyingContract: getAddress(factory) },
      types: PASS_TYPES,
      primaryType: "DiscountPass",
      message: { wallet: getAddress(ME), fee: 75n, nonce: BigInt(pass.nonce), expiry: BigInt(pass.expiry) },
      signature: pass.signature,
    });
    expect(recovered).toBe(privateKeyToAccount(key).address);
    const again = await signPass(key, { kind: "tax", chainId: 56, factory, wallet: ME, fee: 75n });
    expect(again.nonce).not.toBe(pass.nonce);
  });

  it("signs a lock pass under the lock contract's own EIP-712 name", async () => {
    const key = `0x${"22".repeat(32)}` as Hex;
    const lock = "0x6666666666666666666666666666666666666666";
    const pass = await signPass(key, {
      kind: "lock",
      chainId: 56,
      factory: lock,
      wallet: ME,
      fee: proFee(50n),
      now: 0,
    });
    expect(PASS_DOMAIN_NAMES.lock).toBe("CRYPY Lock");
    const recovered = await recoverTypedDataAddress({
      domain: { name: "CRYPY Lock", version: "1", chainId: 56, verifyingContract: getAddress(lock) },
      types: PASS_TYPES,
      primaryType: "DiscountPass",
      message: { wallet: getAddress(ME), fee: 25n, nonce: BigInt(pass.nonce), expiry: BigInt(pass.expiry) },
      signature: pass.signature,
    });
    expect(recovered).toBe(privateKeyToAccount(key).address);
  });
});

describe("source verification input", () => {
  it("has the template's exact sources and settings", () => {
    for (const kind of ["standard", "tax"] as const) {
      const input = standardJsonInput(kind);
      const file = contractIdentifier(kind).split(":")[0]!;
      expect(Object.keys(input.sources)).toContain(file);
      for (const source of Object.values(input.sources)) expect(source.content.length).toBeGreaterThan(0);
      expect(input.settings).not.toHaveProperty("compilationTarget");
      expect(input.settings.optimizer).toBeDefined();
    }
  });

  it("rebuilds the constructor arguments from the factory call", () => {
    const params = toCreateArgs(base(), ME).params;
    const pass = { fee: 0n, nonce: 0n, expiry: 0n, signature: "0x" as Hex };
    const salt = `0x${"01".repeat(32)}` as Hex;
    const input = encodeFunctionData({
      abi: standardFactoryAbi,
      functionName: "createToken",
      args: [params, salt, pass],
    });
    const standardCtor = standardTokenAbi.find((item) => item.type === "constructor")!;
    expect(constructorArgsFromCall("standard", input)).toBe(encodeAbiParameters(standardCtor.inputs, [params]));
    const tax = toCreateArgs(base({ kind: "tax" }), ME);
    const taxInput = encodeFunctionData({
      abi: taxFactoryAbi,
      functionName: "createToken",
      args: [tax.params, tax.config!, salt, pass],
    });
    const ctor = taxTokenAbi.find((item) => item.type === "constructor")!;
    expect(constructorArgsFromCall("tax", taxInput)).toBe(encodeAbiParameters(ctor.inputs, [tax.params, tax.config!]));
    // The wrong factory's call, or anything else, gives nothing.
    expect(constructorArgsFromCall("tax", input)).toBeNull();
    expect(constructorArgsFromCall("standard", "0xdeadbeef")).toBeNull();
  });

  it("waits longer after each failure, at most an hour", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(3)).toBe(4 * 60_000);
    expect(retryDelayMs(20)).toBe(3_600_000);
  });
});

describe("created tokens store", () => {
  const entry = {
    chain: "bsc",
    token: OTHER,
    creator: ME,
    kind: "tax" as const,
    factory: THIRD,
    txHash: `0x${"aa".repeat(32)}`,
    block: 123n,
    feePaid: "150000000000000000",
    passUsed: false,
    createdAt: new Date("2026-12-05T10:00:00Z"),
    explorer: "off" as const,
  };

  it("saves a creation once and finds it by token, transaction and creator", async () => {
    const now = new Date("2026-12-05T10:00:05Z");
    const saved = await store.saveCreated(entry, { now });
    await store.saveCreated({ ...entry, feePaid: "1" }, { now });
    expect(saved.feePaid).toBe("150000000000000000");
    expect((await store.findCreated("bsc", OTHER.toUpperCase().replace("0X", "0x")))?.txHash).toBe(entry.txHash);
    expect((await store.findCreatedByTx("bsc", entry.txHash.toUpperCase().replace("0X", "0x")))?.token).toBe(OTHER);
    expect(await store.createdBy(ME)).toHaveLength(1);
    expect(await store.createdBy(OTHER)).toHaveLength(0);
    const view = viewOf(saved);
    expect(view.verification).toMatchObject({ sourcify: "pending", explorer: null, explorerName: "BscScan" });
    // Due for verification a minute after it was seen, not before.
    expect(await store.dueForVerification(5, { now })).toHaveLength(0);
    expect(await store.dueForVerification(5, { now: new Date(now.getTime() + 61_000) })).toHaveLength(1);
  });

  it("shows no 'Made with CRYPY' line while no factory is configured", async () => {
    expect(await madeWithCrypy("bsc", OTHER)).toBeNull();
  });
});
