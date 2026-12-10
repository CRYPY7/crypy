/** The balance check in words, for the page and the PDF. Never more than was proven. Pure and unit-tested. */
import { numberFormat } from "@/lib/format/intl";
import { dateText } from "./present";
import type { WalletStatementStrings } from "./strings";
import type { StatementView } from "./view";

export interface CheckText {
  title: string;
  text: string;
  tone: "good" | "warn";
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);

export function checkText(
  view: Pick<StatementView, "status" | "cut" | "unexplained" | "toBlock" | "from" | "coveredTo" | "symbol">,
  s: Pick<WalletStatementStrings, "check">,
  locale: string,
  amount: (raw: string) => string,
): CheckText {
  const c = s.check;
  const gap = view.unexplained;
  const matches = fill(c.matchesText, { block: numberFormat(locale).format(BigInt(view.toBlock)) });
  const values = { amount: gap ? amount(gap) : "", symbol: view.symbol };
  if (view.status === "unavailable") return { title: c.unavailable, text: c.unavailableText, tone: "warn" };
  if (view.cut) {
    const title = fill(c.cut, { from: dateText(view.from, locale), to: dateText(view.coveredTo, locale) });
    const proof = gap === "0" ? matches : fill(c.incompleteGap, values);
    return { title, text: `${c.cutText} ${proof}`, tone: "warn" };
  }
  if (view.status === "matches") return { title: c.matches, text: matches, tone: "good" };
  if (view.status === "difference") return { title: fill(c.difference, values), text: c.differenceText, tone: "warn" };
  const left = gap && gap !== "0" ? ` ${fill(c.incompleteGap, values)}` : "";
  return { title: c.incomplete, text: `${c.incompleteText}${left}`, tone: "warn" };
}
