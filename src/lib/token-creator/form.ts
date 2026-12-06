/**
 * The Token Creator form: what a person fills in, the checks the contracts make (repeated here so mistakes show while
 * typing, before any simulation), and the exact contract arguments. Pure and browser-safe; unit-tested
 * (tests/unit/token-creator-form.test.ts). The contracts stay the authority: the page also simulates the exact
 * transaction before the wallet opens.
 *
 * Rules mirrored from contracts/token-creator (CrypyNameRules, CrypyTokenBase, CrypyTaxToken):
 *  - name 1–40 characters: letters, digits, single spaces and . , - _ & ( ) ! ' + : (no space at either end);
 *  - symbol 1–11 characters: A–Z and 0–9;
 *  - decimals 6–18; supply 1 to 10^15 whole tokens;
 *  - capped mint: cap above the supply, at most twice the supply, and it needs an owner;
 *  - buy and sell tax 0–10 %, transfer tax 0–5 %; with any tax, 1–3 tax wallets whose shares add up to 100 %;
 *  - max transaction at least 0.5 % of supply, max wallet at least 1 % (empty = no limit); cooldown 0–60 seconds;
 *  - at most 10 wallets without tax and limits, the owner included.
 */
import { getAddress, isAddress, zeroAddress } from "viem";
import type { TcChainKey, TokenKind } from "@/config/token-creator";

export const LIMITS = {
  nameMax: 40,
  symbolMax: 11,
  minDecimals: 6,
  maxDecimals: 18,
  maxSupply: 10n ** 15n,
  maxCapMultiple: 2n,
  maxBuyTaxBps: 1000,
  maxSellTaxBps: 1000,
  maxTransferTaxBps: 500,
  maxTaxWallets: 3,
  minMaxTxBps: 50,
  minMaxWalletBps: 100,
  maxCooldown: 60,
  maxExempt: 10,
} as const;

export interface TaxWalletInput {
  address: string;
  /** Percent, e.g. "50" or "33.33". */
  share: string;
}

export interface TokenForm {
  chain: TcChainKey;
  kind: TokenKind;
  name: string;
  symbol: string;
  /** Whole tokens, digits only (thousands separators are removed). */
  supply: string;
  decimals: number;
  supplyType: "fixed" | "capped";
  /** Whole tokens; only for a capped supply. */
  cap: string;
  burnable: boolean;
  owner: "me" | "none";
  /** Empty: the connected wallet receives the supply. */
  recipient: string;
  /** Percent strings, up to two decimals. */
  buyTax: string;
  sellTax: string;
  transferTax: string;
  taxWallets: TaxWalletInput[];
  /** Percent of supply; empty = no limit. */
  maxTx: string;
  maxWallet: string;
  cooldown: string;
  /** Extra wallets without tax and limits (the owner is added by the token itself). */
  exempt: string[];
}

export function emptyForm(chain: TcChainKey): TokenForm {
  return {
    chain,
    kind: "standard",
    name: "",
    symbol: "",
    supply: "",
    decimals: 18,
    supplyType: "fixed",
    cap: "",
    burnable: true,
    owner: "me",
    recipient: "",
    buyTax: "0",
    sellTax: "0",
    transferTax: "0",
    taxWallets: [{ address: "", share: "100" }],
    maxTx: "",
    maxWallet: "",
    cooldown: "0",
    exempt: [],
  };
}

/**
 * Sample values for the "Load example" button: they only fill the form, nothing is sent. The tax example leaves the
 * tax wallet empty on purpose, so a sample address can never end up receiving someone's tax.
 */
export function exampleForm(chain: TcChainKey, kind: TokenKind): TokenForm {
  if (kind === "tax")
    return {
      ...emptyForm(chain),
      kind: "tax",
      name: "Sunrise Coin",
      symbol: "SUN",
      supply: "1000000000",
      owner: "me",
      buyTax: "2",
      sellTax: "2",
      transferTax: "0",
      taxWallets: [{ address: "", share: "100" }],
    };
  return { ...emptyForm(chain), name: "Sunrise Coin", symbol: "SUN", supply: "1000000", burnable: true, owner: "none" };
}

export type FormField =
  | "name"
  | "symbol"
  | "supply"
  | "decimals"
  | "cap"
  | "recipient"
  | "buyTax"
  | "sellTax"
  | "transferTax"
  | "taxWallets"
  | "maxTx"
  | "maxWallet"
  | "cooldown"
  | "exempt";

/** Each code has a message in messages/en.json under tools.token-creator.create.errors. */
export type IssueCode =
  | "required"
  | "nameChars"
  | "nameSpaces"
  | "nameLength"
  | "symbolChars"
  | "symbolLength"
  | "supplyNumber"
  | "supplyRange"
  | "decimalsRange"
  | "capNumber"
  | "capRange"
  | "address"
  | "taxNumber"
  | "taxBuyMax"
  | "taxSellMax"
  | "taxTransferMax"
  | "taxWalletsNeeded"
  | "taxWalletsMax"
  | "taxWalletDuplicate"
  | "sharesSum"
  | "shareNumber"
  | "maxTxMin"
  | "maxWalletMin"
  | "limitNumber"
  | "cooldownRange"
  | "exemptMax"
  | "exemptDuplicate";

export interface FormIssue {
  field: FormField;
  code: IssueCode;
}

const NAME_CHARS = /^[A-Za-z0-9 .,\-_&()!'+:]*$/;

/** "1,000,000" → "1000000"; anything but digits and separators → null. */
export function cleanWhole(value: string): string | null {
  const s = value.replace(/[\s,_']/g, "");
  return /^\d{1,30}$/.test(s) ? s.replace(/^0+(?=\d)/, "") : null;
}

/**
 * Percent with up to two decimals → basis points ("2.5" → 250); null when not a valid percent. A decimal comma
 * ("2,5", as typed in many languages) is read the same way: a percent never has a thousands separator.
 */
export function percentToBps(value: string): number | null {
  const s = value.trim().replace(/%$/, "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function checkName(name: string): IssueCode | null {
  if (name.length === 0) return "required";
  if (name.length > LIMITS.nameMax) return "nameLength";
  if (!NAME_CHARS.test(name)) return "nameChars";
  if (name.startsWith(" ") || name.endsWith(" ") || name.includes("  ")) return "nameSpaces";
  return null;
}

function checkSymbol(symbol: string): IssueCode | null {
  if (symbol.length === 0) return "required";
  if (symbol.length > LIMITS.symbolMax) return "symbolLength";
  if (!/^[A-Z0-9]+$/.test(symbol)) return "symbolChars";
  return null;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Every problem with the form, in field order. `creator` is the connected wallet (when there is one). */
export function validateForm(form: TokenForm, creator?: string): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (field: FormField, code: IssueCode | null) => {
    if (code) issues.push({ field, code });
  };
  add("name", checkName(form.name));
  add("symbol", checkSymbol(form.symbol));
  const supply = cleanWhole(form.supply);
  if (form.supply.trim() === "") add("supply", "required");
  else if (supply === null) add("supply", "supplyNumber");
  else if (BigInt(supply) === 0n || BigInt(supply) > LIMITS.maxSupply) add("supply", "supplyRange");
  if (!Number.isInteger(form.decimals) || form.decimals < LIMITS.minDecimals || form.decimals > LIMITS.maxDecimals)
    add("decimals", "decimalsRange");
  if (form.supplyType === "capped") {
    const cap = cleanWhole(form.cap);
    if (form.cap.trim() === "") add("cap", "required");
    else if (cap === null) add("cap", "capNumber");
    else if (supply !== null && (BigInt(cap) <= BigInt(supply) || BigInt(cap) > BigInt(supply) * LIMITS.maxCapMultiple))
      add("cap", "capRange");
  }
  if (form.recipient.trim() !== "" && !isAddress(form.recipient.trim(), { strict: false })) add("recipient", "address");
  else if (form.recipient.trim() !== "" && same(form.recipient.trim(), zeroAddress)) add("recipient", "address");

  if (form.kind === "tax") {
    const buy = percentToBps(form.buyTax);
    const sell = percentToBps(form.sellTax);
    const transfer = percentToBps(form.transferTax);
    add("buyTax", buy === null ? "taxNumber" : buy > LIMITS.maxBuyTaxBps ? "taxBuyMax" : null);
    add("sellTax", sell === null ? "taxNumber" : sell > LIMITS.maxSellTaxBps ? "taxSellMax" : null);
    add("transferTax", transfer === null ? "taxNumber" : transfer > LIMITS.maxTransferTaxBps ? "taxTransferMax" : null);
    const anyTax = (buy ?? 0) + (sell ?? 0) + (transfer ?? 0) > 0;
    const wallets = form.taxWallets.filter((w) => w.address.trim() !== "" || w.share.trim() !== "");
    if (anyTax) {
      if (wallets.length === 0) add("taxWallets", "taxWalletsNeeded");
      else if (wallets.length > LIMITS.maxTaxWallets) add("taxWallets", "taxWalletsMax");
      else if (
        wallets.some((w) => !isAddress(w.address.trim(), { strict: false }) || same(w.address.trim(), zeroAddress))
      )
        add("taxWallets", "address");
      else if (new Set(wallets.map((w) => w.address.trim().toLowerCase())).size !== wallets.length)
        add("taxWallets", "taxWalletDuplicate");
      else {
        const shares = wallets.map((w) => percentToBps(w.share));
        if (shares.some((s) => s === null || s === 0)) add("taxWallets", "shareNumber");
        else if (shares.reduce<number>((sum, s) => sum + (s ?? 0), 0) !== 10_000) add("taxWallets", "sharesSum");
      }
    }
    if (form.maxTx.trim() !== "") {
      const bps = percentToBps(form.maxTx);
      add("maxTx", bps === null || bps > 10_000 ? "limitNumber" : bps < LIMITS.minMaxTxBps ? "maxTxMin" : null);
    }
    if (form.maxWallet.trim() !== "") {
      const bps = percentToBps(form.maxWallet);
      add(
        "maxWallet",
        bps === null || bps > 10_000 ? "limitNumber" : bps < LIMITS.minMaxWalletBps ? "maxWalletMin" : null,
      );
    }
    const cooldown = form.cooldown.trim() === "" ? 0 : Number(form.cooldown);
    if (!/^\d{0,2}$/.test(form.cooldown.trim()) || cooldown > LIMITS.maxCooldown) add("cooldown", "cooldownRange");
    const extra = form.exempt.map((a) => a.trim()).filter(Boolean);
    const ownerCounts = form.owner === "me" ? 1 : 0;
    if (extra.some((a) => !isAddress(a, { strict: false }) || same(a, zeroAddress))) add("exempt", "address");
    else if (
      new Set(extra.map((a) => a.toLowerCase())).size !== extra.length ||
      (form.owner === "me" && creator && extra.some((a) => same(a, creator)))
    )
      add("exempt", "exemptDuplicate");
    else if (extra.length + ownerCounts > LIMITS.maxExempt) add("exempt", "exemptMax");
  }
  return issues;
}

export interface TokenParamsArg {
  name: string;
  symbol: string;
  decimals: number;
  supply: bigint;
  mintCap: bigint;
  recipient: `0x${string}`;
  owner: `0x${string}`;
  burnable: boolean;
}

export interface TaxConfigArg {
  buyTaxBps: number;
  sellTaxBps: number;
  transferTaxBps: number;
  taxWallets: readonly `0x${string}`[];
  taxShares: readonly number[];
  pools: readonly `0x${string}`[];
  maxTx: bigint;
  maxWallet: bigint;
  cooldown: number;
  exempt: readonly `0x${string}`[];
}

export interface CreateArgs {
  kind: TokenKind;
  params: TokenParamsArg;
  /** Tax tokens only. */
  config: TaxConfigArg | null;
}

/**
 * The exact contract arguments for a valid form. Throws if the form isn't valid (call validateForm first).
 * Trading pools can't be marked at creation (the pool's address depends on the token's, which depends on these
 * arguments), so `pools` is empty: the result page offers to mark the pool afterwards, before trading opens.
 */
export function toCreateArgs(form: TokenForm, creator: string): CreateArgs {
  if (validateForm(form, creator).length > 0) throw new Error("token-creator: form has problems");
  const me = getAddress(creator);
  const supply = BigInt(cleanWhole(form.supply)!);
  const params: TokenParamsArg = {
    name: form.name,
    symbol: form.symbol,
    decimals: form.decimals,
    supply,
    mintCap: form.supplyType === "capped" ? BigInt(cleanWhole(form.cap)!) : 0n,
    recipient: form.recipient.trim() === "" ? me : getAddress(form.recipient.trim()),
    owner: form.owner === "me" ? me : zeroAddress,
    burnable: form.burnable,
  };
  if (form.kind === "standard") return { kind: "standard", params, config: null };

  const initial = supply * 10n ** BigInt(form.decimals);
  const limit = (value: string) => {
    if (value.trim() === "") return 0n;
    const bps = percentToBps(value)!;
    return bps >= 10_000 ? 0n : (initial * BigInt(bps)) / 10_000n;
  };
  const buy = percentToBps(form.buyTax)!;
  const sell = percentToBps(form.sellTax)!;
  const transfer = percentToBps(form.transferTax)!;
  const anyTax = buy + sell + transfer > 0;
  const wallets = anyTax ? form.taxWallets.filter((w) => w.address.trim() !== "" || w.share.trim() !== "") : [];
  return {
    kind: "tax",
    params,
    config: {
      buyTaxBps: buy,
      sellTaxBps: sell,
      transferTaxBps: transfer,
      taxWallets: wallets.map((w) => getAddress(w.address.trim())),
      taxShares: wallets.map((w) => percentToBps(w.share)!),
      pools: [],
      maxTx: limit(form.maxTx),
      maxWallet: limit(form.maxWallet),
      cooldown: form.cooldown.trim() === "" ? 0 : Number(form.cooldown),
      exempt: form.exempt
        .map((a) => a.trim())
        .filter(Boolean)
        .map((a) => getAddress(a)),
    },
  };
}

/** The owner powers a token will have, for the preview and review ("none" when there is no owner). */
export type OwnerPower =
  "mint" | "lowerTaxes" | "loosenLimits" | "openTrading" | "changeTaxWallets" | "markPools" | "exempt" | "rescue";

export function ownerPowers(form: TokenForm): OwnerPower[] {
  if (form.owner === "none") return [];
  const powers: OwnerPower[] = [];
  if (form.supplyType === "capped") powers.push("mint");
  if (form.kind === "tax") {
    const anyTax = [form.buyTax, form.sellTax, form.transferTax].some((v) => (percentToBps(v) ?? 0) > 0);
    if (anyTax) powers.push("lowerTaxes", "changeTaxWallets");
    if (form.maxTx.trim() !== "" || form.maxWallet.trim() !== "" || Number(form.cooldown || 0) > 0)
      powers.push("loosenLimits");
    powers.push("openTrading", "markPools", "exempt", "rescue");
  }
  return powers;
}

/** What the token can never do, shown as checked facts (true for every CRYPY template). */
export function cannotList(form: TokenForm): ("blockSelling" | "pause" | "raiseTaxes" | "mint" | "changeCode")[] {
  const list: ("blockSelling" | "pause" | "raiseTaxes" | "mint" | "changeCode")[] = ["blockSelling", "pause"];
  if (form.kind === "tax") list.push("raiseTaxes");
  if (form.supplyType === "fixed") list.push("mint");
  list.push("changeCode");
  return list;
}
