/** The Wallet Statement as a PDF: the approved letterhead layout, drawn with pdf-writer.ts in the browser. */
import type { WalletStatementStrings } from "./strings";
import { numberFormat } from "@/lib/format/intl";
import { shortenId } from "@/lib/format/amount";
import type { CheckText } from "./check-text";
import { PAGE, PdfWriter, type PdfPage, type Rgb, parseFont } from "./pdf-writer";
import { amountDigits, chartScale, fixedAmount, periodText, rowDay, shortDate, signed } from "./present";
import type { StatementView, StatementViewRow } from "./view";

const NAVY: Rgb = [15, 27, 51];
const PALE: Rgb = [185, 196, 218];
const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [20, 23, 29];
const MUTED: Rgb = [85, 93, 107];
const LINE: Rgb = [223, 227, 233];
const ZEBRA: Rgb = [247, 248, 250];
const HEAD: Rgb = [241, 244, 248];
const GREEN: Rgb = [18, 96, 64];
const AMBER: Rgb = [138, 84, 0];
const BLUE: Rgb = [31, 95, 214];
const AREA: Rgb = [226, 235, 250];
const LEFT = 40;
const RIGHT = PAGE.width - 40;
const BOTTOM = PAGE.height - 52;
const ROW = 17;
/** Above this many transactions the full codes are left to the Excel and CSV files. */
const MAX_LISTED_CODES = 500;

export interface PdfText {
  s: WalletStatementStrings;
  locale: string;
  chainName: string;
  nativeSymbol: string;
  explorer: string;
  /** "crypy.org/en/tools/wallet-statement" */
  url: string;
  nameOf: (row: Pick<StatementViewRow, "who" | "name">) => string;
  check: CheckText;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export async function statementPdf(
  view: StatementView,
  font: Uint8Array,
  t: PdfText,
): Promise<Uint8Array<ArrayBuffer>> {
  const { s, locale } = t;
  const doc = new PdfWriter(parseFont(font));
  const digits = amountDigits(view);
  const amount = (raw: string) => fixedAmount(raw, view.decimals, locale, digits);
  const balanceText = (raw: string | null) => (raw === null ? s.result.unknown : amount(raw));
  const period = periodText(view.from, view.coveredTo, locale);
  const native = view.token === null;
  const short = shortDate(view);
  let page!: PdfPage;
  let y = 0;

  const band = (subtitle: string) => {
    page = doc.page();
    page.box(0, 0, PAGE.width, 74, NAVY);
    page.path(
      [
        [52, 25],
        [62, 30.5],
        [62, 42.5],
        [52, 48],
        [42, 42.5],
        [42, 30.5],
        [52, 25],
      ],
      WHITE,
      { width: 1.6 },
    );
    page.path(
      [
        [47.6, 37],
        [50.8, 40.2],
        [56.8, 33.6],
      ],
      WHITE,
      { width: 1.6 },
    );
    page.text("CRYPY", 70, 42.5, { size: 15, color: WHITE, bold: true });
    page.text(s.document.heading, RIGHT, 34, { size: 13, color: WHITE, bold: true, align: "right" });
    page.text(doc.fit(subtitle, 9, 340), RIGHT, 49, { size: 9, color: PALE, align: "right" });
    y = 100;
  };
  const subtitle = `${view.symbol}, ${t.chainName}, ${period}`;
  const heading = (text: string, x = LEFT) => page.text(text, x, y, { size: 11, bold: true });
  const need = (height: number) => {
    if (y + height > BOTTOM) band(subtitle);
  };
  const paragraph = (text: string, size = 9, width = RIGHT - LEFT, x = LEFT, color: Rgb = INK) => {
    for (const line of doc.wrap(text, size, width)) {
      need(size * 1.5);
      page.text(line, x, y, { size, color });
      y += size * 1.5;
    }
  };

  // ---- Account and summary
  band(subtitle);
  const facts: [string, string][] = [
    [s.result.wallet, view.wallet],
    [s.result.network, t.chainName],
    view.token ? [s.result.contract, view.token.address] : [s.result.coin, view.symbol],
    [s.document.blocks, fill(s.document.blockRange, { from: view.fromBlock, to: view.toBlock })],
    ...(native
      ? []
      : ([[s.result.feesPaid, `${fixedAmount(view.fees, 18, locale, 6)} ${t.nativeSymbol}`]] as [string, string][])),
  ];
  const summaryX = 350;
  const top = y;
  heading(s.document.account);
  heading(fill(s.document.summary, { symbol: doc.fit(view.symbol, 11, 100) }), summaryX);
  y = top + 17;
  for (const [label, value] of facts) {
    page.text(label, LEFT, y, { size: 8, color: MUTED });
    const size = /^0x[0-9a-fA-F]{40}$/.test(value) ? 8 : 9;
    page.text(doc.fit(value, size, 280), LEFT, y + 11.5, { size });
    y += 27;
  }
  const factsEnd = y;
  y = top + 18;
  const sums: [string, string][] = [
    [s.result.opening, balanceText(view.opening)],
    [s.result.totalIn, signed("+", view.totalIn, amount(view.totalIn))],
    [s.result.totalOut, signed("−", view.totalOut, amount(view.totalOut))],
    ...(native ? ([[s.result.feesPaid, signed("−", view.fees, amount(view.fees))]] as [string, string][]) : []),
  ];
  for (const [label, value] of sums) {
    page.text(label, summaryX, y, { size: 9 });
    page.text(value, RIGHT, y, { size: 9, align: "right" });
    page.path([[summaryX, y + 6], [RIGHT, y + 6]], LINE); // prettier-ignore
    y += 19;
  }
  page.path([[summaryX, y - 13], [RIGHT, y - 13]], INK, { width: 1.2 }); // prettier-ignore
  page.text(s.result.closing, summaryX, y + 2, { size: 11, bold: true });
  page.text(balanceText(view.closing), RIGHT, y + 2, { size: 11, bold: true, align: "right" });
  y = Math.max(factsEnd, y + 18) + 10;

  // ---- Balance chart
  if (view.chart.length > 1) {
    heading(fill(s.result.balance, { symbol: view.symbol }));
    const { values, top: max, ticks } = chartScale(view.chart, view.decimals);
    const x0 = LEFT + 44;
    const chartTop = y + 12;
    const height = 84;
    const at = (v: number) => chartTop + height - (v / max) * height;
    const compact = numberFormat(locale, { notation: "compact", maximumSignificantDigits: 3 });
    const xOf = (i: number) => x0 + (i / (values.length - 1)) * (RIGHT - x0);
    const line: [number, number][] = values.flatMap(
      (v, i): [number, number][] =>
      i === 0 ? [[xOf(0), at(v)]] : [[xOf(i), at(values[i - 1]!)], [xOf(i), at(v)]], // prettier-ignore
    );
    page.path([...line, [RIGHT, at(0)], [x0, at(0)]], AREA, { fill: true });
    for (const tick of ticks) {
      page.path([[x0, at(tick)], [RIGHT, at(tick)]], LINE, { width: 0.5 }); // prettier-ignore
      page.text(compact.format(tick), x0 - 6, at(tick) + 3, { size: 7.5, color: MUTED, align: "right" });
    }
    page.path(line, BLUE, { width: 1.3 });
    page.text(short(view.chart[0]!.day, locale), x0, chartTop + height + 12, { size: 7.5, color: MUTED });
    page.text(short(view.chart.at(-1)!.day, locale), RIGHT, chartTop + height + 12, {
      size: 7.5,
      color: MUTED,
      align: "right",
    });
    y = chartTop + height + 34;
  }

  // ---- Movements
  const rows = view.rows.filter((r) => !r.zero);
  // Columns take the width their longest text needs, so large amounts never run into each other; the name gets the rest.
  const widest = (texts: string[], size: number) => texts.reduce((w, v) => Math.max(w, doc.measure(v, size)), 0);
  const GAP = 12;
  const fees = native && rows.some((r) => r.fee);
  const plan = (size: number) => {
    const moved = (pick: (r: StatementViewRow) => string | null) =>
      widest(
        rows.flatMap((r) => [pick(r)].filter((v): v is string => v !== null && v !== "0").map(amount)),
        size,
      );
    const balanceX = RIGHT - 6;
    const balances = Math.max(
      moved((r) => r.balance),
      widest([balanceText(view.opening), balanceText(view.closing)], size + 0.5),
      doc.measure(s.cols.balance, 8),
    );
    const feeX = balanceX - balances - GAP;
    const outX = fees
      ? feeX -
        Math.max(
          moved((r) => r.fee),
          doc.measure(s.cols.fee, 8),
        ) -
        GAP
      : feeX;
    const inX =
      outX -
      Math.max(
        moved((r) => r.out),
        doc.measure(s.cols.out, 8),
      ) -
      GAP;
    const refWidth = Math.max(doc.measure("0xdddd…dddd", 7.5), doc.measure(s.cols.ref, 8));
    const refX =
      inX -
      Math.max(
        moved((r) => r.in),
        doc.measure(s.cols.in, 8),
      ) -
      GAP -
      refWidth;
    const days = [view.from, view.coveredTo, ...rows.map(rowDay)].filter((d): d is string => d !== null);
    const typeX =
      LEFT +
      6 +
      widest(
        [...new Set(days)].map((d) => short(d, locale)),
        8.5,
      ) +
      GAP;
    const kinds = widest(
      [...new Set(rows.map((r) => r.kind))].map((k) => s.kinds[k]),
      8,
    );
    const typeWidth = Math.min(80, Math.max(kinds, doc.measure(s.cols.type, 8)));
    return { size, balanceX, feeX, outX, inX, refX, typeX, typeWidth, whoX: typeX + typeWidth + GAP };
  };
  const at = [8, 7.5, 7, 6.5, 6, 5.5].map(plan).find((c) => c.refX - c.whoX > 70) ?? plan(5);
  const { balanceX, feeX, outX, inX, refX, typeX, whoX, size: small } = at;
  const columns = () => {
    page.box(LEFT, y - 11, RIGHT - LEFT, ROW, HEAD);
    const put = (text: string, x: number, align: "left" | "right" = "left") =>
      page.text(text, x, y, { size: 8, color: MUTED, align });
    put(s.cols.date, LEFT + 6);
    put(s.cols.type, typeX);
    put(doc.fit(s.cols.who, 8, refX - whoX - 6), whoX);
    put(s.cols.ref, refX);
    put(s.cols.in, inX, "right");
    put(s.cols.out, outX, "right");
    if (fees) put(s.cols.fee, feeX, "right");
    put(s.cols.balance, balanceX, "right");
    y += ROW;
  };
  const bold = (day: string, label: string, balance: string | null) => {
    page.box(LEFT, y - 11, RIGHT - LEFT, ROW, HEAD);
    page.text(short(day, locale), LEFT + 6, y, { size: 8.5, bold: true });
    page.text(label, typeX, y, { size: 8.5, bold: true });
    page.text(balanceText(balance), balanceX, y, { size: small + 0.5, bold: true, align: "right" });
    y += ROW;
  };
  need(90);
  heading(s.document.movements);
  y += 18;
  columns();
  bold(view.from, s.result.opening, view.opening);
  rows.forEach((row, i) => {
    if (y + ROW > BOTTOM) {
      band(subtitle);
      columns();
    }
    if (i % 2) page.box(LEFT, y - 11, RIGHT - LEFT, ROW, ZEBRA);
    const day = rowDay(row);
    page.text(day ? short(day, locale) : "", LEFT + 6, y, { size: 8 });
    page.text(doc.fit(s.kinds[row.kind], 8, at.typeWidth + 2), typeX, y, { size: 8 });
    page.text(doc.fit(t.nameOf(row), 8, refX - whoX - 6), whoX, y, { size: 8 });
    const ref = shortenId(row.hash);
    page.text(ref, refX, y, { size: 7.5, color: BLUE });
    page.link(refX, y - 8, doc.measure(ref, 7.5), 11, `${t.explorer}/tx/${row.hash}`);
    if (row.in !== "0") page.text(amount(row.in), inX, y, { size: small, color: GREEN, align: "right" });
    if (row.out !== "0") page.text(amount(row.out), outX, y, { size: small, align: "right" });
    if (native && row.fee) page.text(amount(row.fee), feeX, y, { size: small, color: MUTED, align: "right" });
    if (row.balance !== null) page.text(amount(row.balance), balanceX, y, { size: small, align: "right" });
    y += ROW;
  });
  if (y + ROW > BOTTOM) {
    band(subtitle);
    columns();
  }
  bold(view.coveredTo, s.result.closing, view.closing);
  y += 8;

  // ---- Check
  const good = t.check.tone === "good";
  const lines = doc.wrap(t.check.text, 8.5, RIGHT - LEFT - 24);
  need(34 + lines.length * 13);
  const boxTop = y - 4;
  const boxHeight = 25 + lines.length * 13;
  const edge = good ? GREEN : AMBER;
  page.path(
    [
      [LEFT, boxTop],
      [RIGHT, boxTop],
      [RIGHT, boxTop + boxHeight],
      [LEFT, boxTop + boxHeight],
      [LEFT, boxTop],
    ],
    edge,
  );
  page.box(LEFT, boxTop, 4, boxHeight, edge);
  page.text(t.check.title, LEFT + 14, boxTop + 15, { size: 10, bold: true, color: edge });
  lines.forEach((l, i) => page.text(l, LEFT + 14, boxTop + 29 + i * 13, { size: 8.5 }));

  // ---- References, method and notes
  band(s.document.references);
  heading(s.document.txCodes);
  y += 18;
  const hashes = [...new Map(rows.map((r) => [r.hash, r])).values()];
  if (hashes.length === 0) paragraph(s.result.noRows, 9, RIGHT - LEFT, LEFT, MUTED);
  else if (hashes.length > MAX_LISTED_CODES) paragraph(s.document.txTooMany);
  else
    for (const row of hashes) {
      if (y + 15 > BOTTOM) band(s.document.references);
      const day = rowDay(row);
      page.text(doc.fit(`${day ? short(day, locale) : ""}  ${s.kinds[row.kind]}`, 8, 170), LEFT, y, {
        size: 8,
      });
      page.text(row.hash, RIGHT, y, { size: 7.5, color: BLUE, align: "right" });
      page.link(
        RIGHT - doc.measure(row.hash, 7.5),
        y - 8,
        doc.measure(row.hash, 7.5),
        11,
        `${t.explorer}/tx/${row.hash}`,
      );
      page.path([[LEFT, y + 5], [RIGHT, y + 5]], LINE, { width: 0.5 }); // prettier-ignore
      y += 15;
    }
  for (const [title, text] of [
    [s.document.methodTitle, s.document.method],
    [
      s.document.notesTitle,
      [
        fill(s.document.notes, { url: t.url }),
        s.result.rounded,
        ...(view.counts.zero
          ? [fill(s.document.zeroNote, { count: numberFormat(locale).format(view.counts.zero) })]
          : []),
      ].join(" "),
    ],
  ] as const) {
    y += 16;
    need(50);
    heading(title);
    y += 16;
    paragraph(text);
  }

  const created = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "long", timeStyle: "short" }).format(
    Date.parse(view.createdAt),
  );
  doc.pages.forEach((p, i) => {
    p.path([[LEFT, PAGE.height - 36], [RIGHT, PAGE.height - 36]], LINE, { width: 0.5 }); // prettier-ignore
    p.text(fill(s.document.created, { date: created }), LEFT, PAGE.height - 22, { size: 7.5, color: MUTED });
    p.text(fill(s.document.page, { page: i + 1, total: doc.pages.length }), RIGHT, PAGE.height - 22, {
      size: 7.5,
      color: MUTED,
      align: "right",
    });
  });
  return doc.build({ title: `${s.document.heading}: ${subtitle}`, language: locale });
}
