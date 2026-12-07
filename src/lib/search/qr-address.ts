import { getAddress, isAddress } from "viem";

/**
 * Address QR reader (F-213): the wallet address in a scanned QR code's text. Accepts a plain address, an EIP-681
 * payment link (ethereum:<address>[@chainId], or for a token transfer ethereum:<token>@id/transfer?address=<recipient>,
 * where the wallet is the recipient) and the "ethereum:"-style prefixes some wallets use for other EVM chains.
 * Returns null when the text holds no clear EVM address. Untrusted input: length-capped, never shown as HTML.
 */
const MAX_TEXT = 2_000;
const HEX40 = /0x[0-9a-fA-F]{40}/;

function checked(candidate: string | null | undefined): string | null {
  if (!candidate || !/^0x[0-9a-fA-F]{40}$/.test(candidate)) return null;
  // A mixed-case address must carry a correct EIP-55 checksum (a wrong one means a damaged code or a typo).
  const mixed = /[a-f]/.test(candidate.slice(2)) && /[A-F]/.test(candidate.slice(2));
  if (mixed && !isAddress(candidate, { strict: true })) return null;
  return getAddress(candidate.toLowerCase());
}

export function addressFromQr(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > MAX_TEXT) return null;
  if (/^0x[0-9a-fA-F]{40}$/.test(text)) return checked(text);
  const link = /^([a-z][a-z0-9+.-]{1,20}):(?:pay-)?(0x[0-9a-fA-F]{40})(?:@\d{1,12})?(\/[a-zA-Z]+)?(\?.*)?$/.exec(text);
  if (link) {
    const [, , target, fn, query] = link;
    if (fn === "/transfer") {
      const params = new URLSearchParams((query ?? "").slice(1));
      return checked(params.get("address"));
    }
    return checked(target);
  }
  // Anything else: only a text that holds exactly one address is taken.
  const all = text.match(new RegExp(HEX40.source, "g")) ?? [];
  return all.length === 1 ? checked(all[0]) : null;
}
