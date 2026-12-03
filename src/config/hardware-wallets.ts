/**
 * Hardware wallets on /hardware-wallets (X-30, owner decision 2026-12-03).
 *
 * Every entry links to the maker's own store. When the owner joins a maker's affiliate programme, put the link the
 * programme gives in `affiliateUrl`: the page then uses it, marks it "Affiliate link" and shows the disclosure.
 * Rules (revenue model): which wallets are listed and what the page says about them never depend on a commission;
 * no prices, ratings or reviews are shown (prices change and sales come and go; the maker's store is the source).
 *
 * Facts per model were checked on 2026-12-03 against the makers' sites and 2026 reviews; check them again when a
 * maker releases a new model.
 */
export interface HardwareWallet {
  id: string;
  /** Maker's brand, shown as text (no logos). */
  brand: string;
  /** Current models, oldest/simplest first. */
  models: string[];
  /** The maker's own store or product page (https only). */
  url: string;
  /** The affiliate link from the maker's programme; empty until the owner adds one. */
  affiliateUrl: string;
  /** Feature keys shown as chips (translated in `hardwareWallets.features`). */
  features: HardwareFeature[];
}

export type HardwareFeature =
  | "touchscreen"
  | "buttons"
  | "usb"
  | "bluetooth"
  | "nfc"
  | "qr"
  | "openSource"
  | "secureElement"
  | "seedless"
  | "metamask";

export const HARDWARE_WALLETS: HardwareWallet[] = [
  {
    id: "ledger",
    brand: "Ledger",
    models: ["Nano S Plus", "Nano X", "Nano Gen5", "Flex", "Stax"],
    url: "https://shop.ledger.com/",
    affiliateUrl: "",
    features: ["secureElement", "touchscreen", "buttons", "usb", "bluetooth", "nfc", "metamask"],
  },
  {
    id: "trezor",
    brand: "Trezor",
    models: ["Safe 3", "Safe 5", "Safe 7"],
    url: "https://trezor.io/store",
    affiliateUrl: "",
    features: ["openSource", "secureElement", "touchscreen", "buttons", "usb", "bluetooth", "metamask"],
  },
  {
    id: "keystone",
    brand: "Keystone",
    models: ["Keystone 3 Pro"],
    url: "https://keyst.one/",
    affiliateUrl: "",
    features: ["qr", "touchscreen", "secureElement", "metamask"],
  },
  {
    id: "bitbox",
    brand: "BitBox",
    models: ["BitBox02", "BitBox02 Nova"],
    url: "https://bitbox.swiss/",
    affiliateUrl: "",
    features: ["openSource", "secureElement", "touchscreen", "usb"],
  },
  {
    id: "tangem",
    brand: "Tangem",
    models: ["Tangem Wallet (2 or 3 cards)"],
    url: "https://tangem.com/",
    affiliateUrl: "",
    features: ["nfc", "seedless", "secureElement"],
  },
];

/** The link a visitor follows: the affiliate link when set, else the maker's store. Only https links are used. */
export function walletLink(wallet: HardwareWallet): { href: string; affiliate: boolean } {
  const affiliate = /^https:\/\//.test(wallet.affiliateUrl);
  return { href: affiliate ? wallet.affiliateUrl : wallet.url, affiliate };
}
