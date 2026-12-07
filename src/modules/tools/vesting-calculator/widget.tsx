"use client";

import { useId, useState } from "react";
import { type Dec, ZERO, cmp, dec, div, mul, round, toDisplay } from "@/lib/math/decimal";
import {
  type CommonStrings,
  Choice,
  Figure,
  FieldError,
  LinkButton,
  NumberField,
  Panel,
  fill,
  inputClass,
} from "../shared/ui";
import { type Release, type VestingError, type VestingField, unlockedOn, vestingCalc } from "./vesting";

export interface VestingStrings {
  amount: string;
  amountHint: string;
  start: string;
  startHint: string;
  totalMonths: string;
  totalMonthsHint: string;
  cliffMonths: string;
  cliffMonthsHint: string;
  atStart: string;
  atStartHint: string;
  release: string;
  linear: string;
  monthly: string;
  months: string;
  results: string;
  empty: string;
  atStartValue: string;
  cliffEnd: string;
  cliffEndHelp: string;
  end: string;
  perMonth: string;
  perMonthLinear: string;
  perMonthNone: string;
  checkTitle: string;
  checkDate: string;
  checkResult: string;
  checkBefore: string;
  tableTitle: string;
  tableMonth: string;
  tableDate: string;
  tableReleased: string;
  tableTotal: string;
  showAll: string;
  lockNote: string;
  lockLink: string;
  note: string;
  local: string;
  errors: Record<VestingError, string>;
}

const percentOf = (part: Dec, whole: Dec): Dec =>
  cmp(whole, ZERO) > 0 ? round(div(mul(part, dec(100)), whole, 6), 4) : ZERO;

const ROWS_SHOWN = 24;
const today = () => new Date().toISOString().slice(0, 10);

export function VestingCalculator({
  strings: s,
  common,
  locale,
  lockHref,
}: {
  strings: VestingStrings;
  common: CommonStrings;
  locale: string;
  /** The Token Lock form, which locks tokens on exactly this kind of schedule. */
  lockHref: string;
}) {
  const id = useId();
  const [amount, setAmount] = useState("");
  // Today's date is filled in on the first keystroke, not while the page is prerendered.
  const [start, setStart] = useState("");
  const [totalMonths, setTotalMonths] = useState("12");
  const [cliffMonths, setCliffMonths] = useState("");
  const [atStart, setAtStart] = useState("");
  const [release, setRelease] = useState<Release>("monthly");
  const [check, setCheck] = useState("");
  const [all, setAll] = useState(false);

  const touched = amount.trim() !== "";
  const result = touched ? vestingCalc({ amount, start, cliffMonths, totalMonths, atStart, release }) : null;
  const errors: Partial<Record<VestingField, VestingError>> = result && !result.ok ? result.errors : {};
  const message = (field: VestingField) => (errors[field] ? s.errors[errors[field]!] : "");
  const v = result?.ok ? result.value : null;
  // Token counts: up to 4 decimals, and none at all for whole numbers (240, not 240.0000).
  const num = (d: Dec) =>
    toDisplay(d, { places: cmp(round(d, 4), round(d, 0)) === 0 ? 0 : 4, significant: 4, locale });
  const pct = (d: Dec) => `${toDisplay(d, { places: 2, significant: 3, locale })}%`;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

  const checkMs = /^\d{4}-\d{2}-\d{2}$/.test(check) ? Date.parse(`${check}T00:00:00Z`) : NaN;
  const checked = v && Number.isFinite(checkMs) ? unlockedOn(v, release, checkMs) : null;
  const rows = v ? (all ? v.rows : v.rows.slice(0, ROWS_SHOWN)) : [];

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id={`${id}-amount`}
            label={s.amount}
            hint={s.amountHint}
            value={amount}
            onChange={(value) => {
              setAmount(value);
              if (!start) setStart(today());
            }}
            error={message("amount")}
          />
          <div>
            <label htmlFor={`${id}-start`} className="mb-1.5 block text-sm font-medium">
              {s.start}
            </label>
            <input
              id={`${id}-start`}
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              aria-invalid={Boolean(message("start")) || undefined}
              aria-describedby={`${id}-start-hint ${id}-start-error`}
              className={inputClass}
            />
            <p id={`${id}-start-hint`} className="mt-1.5 text-xs text-muted-foreground">
              {s.startHint}
            </p>
            <FieldError id={`${id}-start-error`}>{message("start")}</FieldError>
          </div>
          <NumberField
            id={`${id}-total`}
            label={s.totalMonths}
            hint={s.totalMonthsHint}
            unit={s.months}
            value={totalMonths}
            onChange={setTotalMonths}
            error={message("totalMonths")}
          />
          <NumberField
            id={`${id}-cliff`}
            label={s.cliffMonths}
            hint={s.cliffMonthsHint}
            unit={s.months}
            value={cliffMonths}
            onChange={setCliffMonths}
            error={message("cliffMonths")}
          />
          <NumberField
            id={`${id}-at-start`}
            label={s.atStart}
            hint={s.atStartHint}
            unit="%"
            value={atStart}
            onChange={setAtStart}
            error={message("atStart")}
          />
        </div>
        <Choice
          name={`${id}-release`}
          legend={s.release}
          value={release}
          onChange={setRelease}
          options={[
            { value: "monthly", label: s.monthly },
            { value: "linear", label: s.linear },
          ]}
        />
      </Panel>

      <Panel aria-live="polite">
        <h2 className="mb-3 font-heading text-lg font-semibold">{s.results}</h2>
        {!v ? (
          <p className="text-muted-foreground">{s.empty}</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Figure label={s.atStartValue} value={num(v.atStart)} common={common} />
              <Figure
                label={s.cliffEnd}
                value={date(v.cliffEnd)}
                help={v.cliffMonths > 0 ? s.cliffEndHelp : undefined}
                common={common}
              />
              <Figure
                label={release === "linear" ? s.perMonthLinear : s.perMonth}
                value={v.perMonth ? num(v.perMonth) : null}
                help={v.perMonth ? undefined : s.perMonthNone}
                common={common}
              />
              <Figure label={s.end} value={date(v.end)} common={common} />
            </div>

            <div className="rounded-xl border border-border p-4">
              <label htmlFor={`${id}-check`} className="text-sm font-medium">
                {s.checkTitle}
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <input
                  id={`${id}-check`}
                  type="date"
                  value={check}
                  onChange={(e) => setCheck(e.target.value)}
                  aria-label={s.checkDate}
                  className={`${inputClass} w-auto`}
                />
                {checked && (
                  <p className="text-sm" data-testid="vesting-on-date">
                    {checkMs < v.startMs
                      ? s.checkBefore
                      : fill(s.checkResult, {
                          amount: num(checked),
                          percent: pct(percentOf(checked, v.amount)),
                        })}
                  </p>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-sm" data-testid="vesting-table">
                <caption className="mb-2 text-start font-semibold">{s.tableTitle}</caption>
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th scope="col" className="py-2 pe-3 text-start font-medium">
                      {s.tableMonth}
                    </th>
                    <th scope="col" className="py-2 pe-3 text-start font-medium">
                      {s.tableDate}
                    </th>
                    <th scope="col" className="py-2 pe-3 text-end font-medium">
                      {s.tableReleased}
                    </th>
                    <th scope="col" className="py-2 text-end font-medium">
                      {s.tableTotal}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.month} className="border-b border-border/60">
                      <td className="py-1.5 pe-3 tabular-nums">{row.month}</td>
                      <td className="py-1.5 pe-3">{date(row.date)}</td>
                      <td className="technical py-1.5 pe-3 text-end">{num(row.released)}</td>
                      <td className="technical py-1.5 text-end">
                        {num(row.total)} <span className="text-muted-foreground">({pct(row.percent)})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!all && v.rows.length > ROWS_SHOWN && (
                <div className="mt-2">
                  <LinkButton onClick={() => setAll(true)}>{fill(s.showAll, { count: v.rows.length })}</LinkButton>
                </div>
              )}
            </div>
          </div>
        )}
      </Panel>

      <p className="text-sm text-muted-foreground">
        {s.lockNote}{" "}
        <a href={lockHref} className="font-medium text-primary underline-offset-4 hover:underline">
          {s.lockLink}
        </a>
      </p>
      <p className="text-xs text-muted-foreground">{s.note}</p>
      <p className="text-xs text-muted-foreground">{s.local}</p>
    </div>
  );
}
