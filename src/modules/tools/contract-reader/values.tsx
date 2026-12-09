"use client";

import Link from "next/link";
import { SavedLabel } from "@/components/entity/own-label";
import type { AbiField, AbiValue } from "@/lib/contracts/abi";
import { localePath } from "@/lib/routes";
import { fill } from "../shared/ui";

/** A token amount's context: shown as "1,234.5 USDC · raw 1234500000" when the field is an amount. */
export interface AmountInfo {
  decimals: number;
  symbol: string;
}

/** Whether an address is a contract or a wallet (read by the server for addresses in results). */
export type AddressKinds = Record<string, "contract" | "wallet">;

export interface ValueStrings {
  /** {decimals} */
  withDecimals: string;
  raw?: string;
  contractTag?: string;
  walletTag?: string;
}

/** Raw integer string → "1,234.56" with up to 8 decimals shown. */
export function formatUnits(raw: string, decimals: number, locale: string): string {
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals
    ? digits
        .slice(digits.length - decimals)
        .replace(/0+$/, "")
        .slice(0, 8)
    : "";
  const grouped = new Intl.NumberFormat(locale).format(BigInt(whole));
  const sep = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
  return `${negative ? "-" : ""}${grouped}${fraction ? `${sep}${fraction}` : ""}`;
}

/** Function or argument names that hold token amounts (balanceOf, totalSupply, allowance, value, amount…). */
export const AMOUNT_NAME = /supply|balance|allowance|amount|value|wad|cap|reserve/i;

/**
 * One decoded value. Addresses link to their CRYPY page with a contract/wallet tag when known; amounts show the
 * formatted value with the raw one beside it; lists and tuples open into a nested view. Text from the contract is
 * rendered as text only.
 */
export function ValueView({
  field,
  locale,
  strings,
  decimals,
  amount,
  kinds,
  compact = false,
}: {
  field: AbiField | { value: AbiValue };
  locale: string;
  strings: ValueStrings;
  /** Older callers: show "≈ formatted (N decimals)" after a number. */
  decimals?: number | null;
  /** Show the number as a token amount. */
  amount?: AmountInfo | null;
  kinds?: AddressKinds;
  /** Results table: long addresses, hashes and text shortened, the full value in the tooltip. */
  compact?: boolean;
}) {
  const value = field.value;
  const shorten = (text: string, max: number) =>
    compact && text.length > max
      ? `${text.slice(0, Math.ceil(max / 2) - 1)}…${text.slice(-Math.floor(max / 2) + 1)}`
      : text;
  switch (value.kind) {
    case "address": {
      const kind = kinds?.[value.value.toLowerCase()];
      return (
        <>
          <Link
            href={localePath(locale as never, `/address/${value.value}`)}
            prefetch={false}
            dir="ltr"
            title={compact ? value.value : undefined}
            className="technical break-all text-primary hover:underline"
          >
            {shorten(value.value, 14)}
          </Link>
          {kind && (
            <span className="ms-1.5 text-xs text-muted-foreground">
              · {kind === "contract" ? strings.contractTag : strings.walletTag}
            </span>
          )}
          <SavedLabel address={value.value} />
        </>
      );
    }
    case "number":
      if (amount && /^-?\d+$/.test(value.value))
        return (
          <span dir="ltr" className="technical break-all">
            <span className="font-semibold">
              {formatUnits(value.value, amount.decimals, locale)}
              {amount.symbol ? ` ${amount.symbol}` : ""}
            </span>
            <span className="ms-2 text-xs text-muted-foreground">
              · {strings.raw} {value.value}
            </span>
          </span>
        );
      return (
        <span dir="ltr" className="technical break-all">
          {value.value}
          {decimals != null && decimals > 0 && (
            <span className="ms-2 text-muted-foreground">
              ≈ {formatUnits(value.value, decimals, locale)} ({fill(strings.withDecimals, { decimals })})
            </span>
          )}
        </span>
      );
    case "bool":
      return <span className="technical">{String(value.value)}</span>;
    case "string":
      return (
        <bdi
          title={compact && value.value.length > 80 ? value.value : undefined}
          className="break-all whitespace-pre-wrap"
        >
          {shorten(value.value, 80)}
        </bdi>
      );
    case "bytes":
      return (
        <span dir="ltr" title={compact ? value.value : undefined} className="technical break-all">
          {shorten(value.value, 22)}
        </span>
      );
    case "list":
      return (
        <ol className="ms-4 list-decimal">
          {value.items.map((item, i) => (
            <li key={i}>
              <ValueView field={{ value: item }} locale={locale} strings={strings} kinds={kinds} />
            </li>
          ))}
        </ol>
      );
    case "tuple":
      return (
        <ul className="ms-4 border-s ps-3">
          {value.fields.map((f, i) => (
            <li key={i}>
              <span dir="ltr" className="technical me-2 text-muted-foreground">
                {f.name}:
              </span>
              <ValueView field={f} locale={locale} strings={strings} kinds={kinds} />
            </li>
          ))}
        </ul>
      );
  }
}
