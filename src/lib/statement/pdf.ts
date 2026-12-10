/** The Wallet Statement as a PDF: the approved letterhead layout, drawn with pdf-writer.ts in the browser. */
import { encode } from "uqr";
import type { WalletStatementStrings } from "./strings";
import { numberFormat } from "@/lib/format/intl";
import { shortenId } from "@/lib/format/amount";
import type { CheckText } from "./check-text";
import { type Clock, edgeTimes, monthTotals, statementLink } from "./clock";
import { PAGE, PdfWriter, type PdfPage, type Rgb, parseFont } from "./pdf-writer";
import { amountDigits, chartScale, fixedAmount, periodText, shortDate, signed } from "./present";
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
const PALE_GREEN: Rgb = [232, 244, 238];
const PALE_AMBER: Rgb = [252, 243, 228];
const AREA: Rgb = [226, 235, 250];
const LEFT = 40;
const RIGHT = PAGE.width - 40;
const BOTTOM = PAGE.height - 52;
const ROW = 17;
/** A movement has two lines: date over time, amount over its dollar value, and the full address. */
const MOVE = 25;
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
  clock: Clock;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export async function statementPdf(
  view: StatementView,
  font: Uint8Array,
  t: PdfText,
): Promise<Uint8Array<ArrayBuffer>> {
  const { s, locale, clock } = t;
  const doc = new PdfWriter(parseFont(font));
  const digits = amountDigits(view);
  const amount = (raw: string) => fixedAmount(raw, view.decimals, locale, digits);
  const balanceText = (raw: string | null) => (raw === null ? s.result.unknown : amount(raw));
  const period = periodText(view.from, view.coveredTo, locale);
  const native = view.token === null;
  const short = shortDate(view);
  let page!: PdfPage;
  let y = 0;

  const logo = (x: number, middle: number, scale: number, color: Rgb) => {
    const at = (points: [number, number][]) =>
      points.map(([px, py]): [number, number] => [x + px * scale, middle + py * scale]);
    const width = 1.6 * scale;
    page.path(at([[10, -11.5], [20, -6], [20, 6], [10, 11.5], [0, 6], [0, -6], [10, -11.5]]), color, { width }); // prettier-ignore
    page.path(at([[5.6, 0.5], [8.8, 3.7], [14.8, -2.9]]), color, { width }); // prettier-ignore
  };
  /** Pages after the first: one quiet line instead of the letterhead. */
  const nextPage = (subtitle: string) => {
    page = doc.page();
    logo(LEFT, 30, 0.6, NAVY);
    page.text("CRYPY", LEFT + 17, 33.5, { size: 10, color: NAVY, bold: true });
    page.text(doc.fit(subtitle, 8, 380), RIGHT, 33, { size: 8, color: MUTED, align: "right" });
    page.path([[LEFT, 44], [RIGHT, 44]], NAVY, { width: 1 }); // prettier-ignore
    y = 68;
  };
  const letterhead = (subtitle: string) => {
    page = doc.page();
    page.box(0, 0, PAGE.width, 74, NAVY);
    logo(42, 36.5, 1, WHITE);
    page.text("CRYPY", 70, 42.5, { size: 15, color: WHITE, bold: true });
    page.text(s.document.heading, RIGHT, 34, { size: 13, color: WHITE, bold: true, align: "right" });
    page.text(doc.fit(subtitle, 9, 340), RIGHT, 49, { size: 9, color: PALE, align: "right" });
    y = 100;
  };
  const subtitle = `${view.symbol}, ${t.chainName}, ${period}`;
  const heading = (text: string, x = LEFT) => page.text(text, x, y, { size: 11, bold: true });
  const need = (height: number) => {
    if (y + height > BOTTOM) nextPage(subtitle);
  };
  const paragraph = (text: string, size = 9, width = RIGHT - LEFT, x = LEFT, color: Rgb = INK) => {
    for (const line of doc.wrap(text, size, width)) {
      need(size * 1.5);
      page.text(line, x, y, { size, color });
      y += size * 1.5;
    }
  };

  // ---- Account and summary
  letterhead(subtitle);
  const facts: [string, string][] = [
    [s.result.wallet, view.wallet],
    [s.result.network, t.chainName],
    view.token ? [s.result.contract, view.token.address] : [s.result.coin, view.symbol],
    [s.steps.period, fill(s.document.utcPeriod, { period })],
    [s.document.timeZone, clock.zone],
    [s.document.blocks, fill(s.document.blockRange, { from: view.fromBlock, to: view.toBlock })],
    ...(native
      ? []
      : ([
          [
            s.result.feesPaid,
            view.feesUnread > 0 ? s.result.unknown : `${fixedAmount(view.fees, 18, locale, 6)} ${t.nativeSymbol}`,
          ],
        ] as [string, string][])),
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
    y += 25;
  }
  const factsEnd = y;
  y = top + 18;
  const whole = (n: number) => numberFormat(locale).format(n);
  const sums: [string, string][] = [
    [s.result.opening, balanceText(view.opening)],
    [`${s.result.totalIn} (${whole(view.counts.received)})`, signed("+", view.totalIn, amount(view.totalIn))],
    [`${s.result.totalOut} (${whole(view.counts.sent)})`, signed("−", view.totalOut, amount(view.totalOut))],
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
  // The result of the check, where a reader looks first; the full explanation follows the movements.
  const good = t.check.tone === "good";
  const edge = good ? GREEN : AMBER;
  y += 18;
  const badge = doc.wrap(t.check.title, 9, RIGHT - summaryX - 30).slice(0, 2);
  page.box(summaryX, y, RIGHT - summaryX, 12 + badge.length * 12, good ? PALE_GREEN : PALE_AMBER);
  if (good)
    page.path([[summaryX + 9, y + 12], [summaryX + 12, y + 15], [summaryX + 17.5, y + 8.5]], edge, { width: 1.5 }); // prettier-ignore
  else page.text("!", summaryX + 11, y + 15, { size: 10, bold: true, color: edge });
  badge.forEach((l, i) => page.text(l, summaryX + 25, y + 15 + i * 12, { size: 9, bold: true, color: edge }));
  y = Math.max(factsEnd, y + 12 + badge.length * 12 + 8) + 8;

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

  // ---- Months
  const months = monthTotals(view);
  if (months.length > 0) {
    need(40 + (months.length + 1) * 15);
    heading(s.document.byMonth);
    y += 17;
    const monthName = new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" });
    const ends = native ? [265, 350, 430, RIGHT - 6] : [290, 410, RIGHT - 6];
    const line = (cells: string[], options: { size: number; color?: Rgb }) =>
      cells.forEach((text, i) =>
        i === 0
          ? page.text(text, LEFT + 6, y, options)
          : page.text(text, ends[i - 1]!, y, { ...options, align: "right" }),
      );
    page.box(LEFT, y - 10.5, RIGHT - LEFT, 15, HEAD);
    line(
      [s.document.month, s.result.totalIn, s.result.totalOut, ...(native ? [s.result.feesPaid] : []), s.result.closing],
      { size: 8, color: MUTED },
    );
    y += 15;
    for (const m of months) {
      const raw = (v: bigint) => amount(v.toString());
      line(
        [
          monthName.format(Date.parse(`${m.month}-01T00:00:00Z`)),
          raw(m.in),
          raw(m.out),
          ...(native ? [raw(m.fees)] : []),
          amount(m.closing),
        ],
        { size: 8 },
      );
      page.path([[LEFT, y + 4.5], [RIGHT, y + 4.5]], LINE, { width: 0.5 }); // prettier-ignore
      y += 15;
    }
    y += 14;
  }

  // ---- Movements
  const rows = view.rows.filter((r) => !r.zero);
  // Columns take the width their longest text needs, so large amounts never run into each other; the name gets the rest.
  const widest = (texts: string[], size: number) => texts.reduce((w, v) => Math.max(w, doc.measure(v, size)), 0);
  const GAP = 12;
  const fees = native && rows.some((r) => r.fee);
  const edges = edgeTimes(view);
  const dollars = numberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  const usdText = (n: number | null) =>
    n === null ? null : n > 0 && n < 0.005 ? `<${dollars.format(0.01)}` : dollars.format(n);
  const usdOf = (side: "in" | "out") =>
    widest(
      rows.flatMap((r) => (r[side] !== "0" && r.usd !== null ? [usdText(r.usd)!] : [])),
      6.5,
    );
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
        usdOf("out"),
        doc.measure(s.cols.out, 8),
      ) -
      GAP;
    const refWidth = Math.max(doc.measure("0xdddd…dddd", 7.5), doc.measure(s.cols.ref, 8));
    const refX =
      inX -
      Math.max(
        moved((r) => r.in),
        usdOf("in"),
        doc.measure(s.cols.in, 8),
      ) -
      GAP -
      refWidth;
    const times = [edges.opening, edges.closing, ...rows.map((r) => r.time)].filter((v): v is number => v !== null);
    const typeX =
      LEFT + 6 + widest([...new Set(times.map(clock.date))].concat([...new Set(times.map(clock.time))]), 8.2) + GAP;
    const kinds = widest(
      [...new Set(rows.map((r) => r.kind))].map((k) => s.kinds[k]),
      8,
    );
    const typeWidth = Math.min(62, Math.max(kinds, doc.measure(s.cols.type, 8)));
    return { size, balanceX, feeX, outX, inX, refX, typeX, typeWidth, whoX: typeX + typeWidth + GAP };
  };
  const at = [8, 7.5, 7, 6.5, 6, 5.5].map(plan).find((c) => c.refX - c.whoX > 92) ?? plan(5);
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
  const when = (time: number | null, isBold = false) => {
    if (time === null) return;
    page.text(clock.date(time), LEFT + 6, y, { size: 8, bold: isBold });
    page.text(clock.time(time), LEFT + 6, y + 9.5, { size: 7, color: MUTED });
  };
  const bold = (time: number, label: string, balance: string | null) => {
    page.box(LEFT, y - 11, RIGHT - LEFT, MOVE, HEAD);
    when(time, true);
    page.text(label, typeX, y, { size: 8.5, bold: true });
    page.text(balanceText(balance), balanceX, y, { size: small + 0.5, bold: true, align: "right" });
    y += MOVE;
  };
  /** The name over the short address, or the whole address over two lines, so a look-alike can't pass unseen. */
  const who = (row: StatementViewRow) => {
    const name = t.nameOf(row);
    const width = refX - whoX - 6;
    if (row.who && name === shortenId(row.who)) {
      if (doc.measure(row.who, 7) <= width) return page.text(row.who, whoX, y, { size: 7 });
      page.text(doc.fit(row.who.slice(0, 21), 7, width), whoX, y, { size: 7 });
      page.text(doc.fit(row.who.slice(21), 7, width), whoX, y + 9.5, { size: 7 });
      return;
    }
    page.text(doc.fit(name, 8, width), whoX, y, { size: 8 });
    if (row.who) page.text(shortenId(row.who), whoX, y + 9.5, { size: 7, color: MUTED });
  };
  need(90);
  heading(s.document.movements);
  y += 18;
  columns();
  bold(edges.opening, s.result.opening, view.opening);
  rows.forEach((row, i) => {
    if (y + MOVE > BOTTOM) {
      nextPage(subtitle);
      columns();
    }
    if (i % 2) page.box(LEFT, y - 11, RIGHT - LEFT, MOVE, ZEBRA);
    when(row.time);
    doc
      .wrap(s.kinds[row.kind], 8, at.typeWidth + 2)
      .slice(0, 2)
      .forEach((l, n) => page.text(l, typeX, y + n * 9.5, { size: 8 }));
    who(row);
    const value = usdText(row.usd);
    if (value) page.text(value, row.in !== "0" ? inX : outX, y + 9.5, { size: 6.5, color: MUTED, align: "right" });
    const ref = shortenId(row.hash);
    page.text(ref, refX, y, { size: 7.5, color: BLUE });
    page.link(refX, y - 8, doc.measure(ref, 7.5), 11, `${t.explorer}/tx/${row.hash}`);
    if (row.in !== "0") page.text(amount(row.in), inX, y, { size: small, color: GREEN, align: "right" });
    if (row.out !== "0") page.text(amount(row.out), outX, y, { size: small, align: "right" });
    if (native && row.fee) page.text(amount(row.fee), feeX, y, { size: small, color: MUTED, align: "right" });
    if (row.balance !== null) page.text(amount(row.balance), balanceX, y, { size: small, align: "right" });
    y += MOVE;
  });
  if (y + MOVE > BOTTOM) {
    nextPage(subtitle);
    columns();
  }
  bold(edges.closing, s.result.closing, view.closing);
  y += 8;

  // ---- Check
  const lines = doc.wrap(t.check.text, 8.5, RIGHT - LEFT - 24);
  need(34 + lines.length * 13);
  const boxTop = y - 4;
  const boxHeight = 25 + lines.length * 13;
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

  y = boxTop + boxHeight + 26;

  // ---- Main other sides
  const partyRows = Math.max(view.cameFrom.length, view.wentTo.length);
  if (partyRows > 0) {
    need(30 + partyRows * 24);
    const partyTop = y;
    const half = (RIGHT - LEFT - 24) / 2;
    for (const [title, parties, x] of [
      [s.result.cameFrom, view.cameFrom, LEFT],
      [s.result.wentTo, view.wentTo, LEFT + half + 24],
    ] as const) {
      y = partyTop;
      heading(title, x);
      y += 17;
      if (parties.length === 0) page.text(s.result.nobody, x, y, { size: 8, color: MUTED });
      for (const p of parties) {
        const total = amount(p.raw);
        const name = t.nameOf({ who: p.address, name: p.name });
        const room = half - doc.measure(total, 8) - 10;
        page.text(doc.fit(name, 8, room), x, y, { size: 8 });
        page.text(total, x + half, y, { size: 8, align: "right" });
        page.text(p.address, x, y + 9.5, { size: 6.5, color: MUTED });
        page.path([[x, y + 14], [x + half, y + 14]], LINE, { width: 0.5 }); // prettier-ignore
        y += 24;
      }
    }
    y = partyTop + 17 + partyRows * 24;
  }

  // ---- The same statement, one scan away
  const link = statementLink(`https://${t.url}`, view);
  const qr = encode(link, { ecc: "M", border: 0 });
  const side = 84;
  y += 10;
  need(side + 10);
  const cell = side / qr.size;
  qr.data.forEach((line, r) => {
    // One box per run of dark squares keeps the file small and leaves no hairlines between them.
    for (let c = 0; c < line.length; c++) {
      if (!line[c]) continue;
      let end = c;
      while (line[end + 1]) end++;
      page.box(LEFT + c * cell, y + r * cell, (end - c + 1) * cell, cell + 0.05, INK);
      c = end;
    }
  });
  page.link(LEFT, y, side, side, link);
  page.text(s.document.verifyTitle, LEFT + side + 18, y + 12, { size: 11, bold: true });
  doc
    .wrap(s.document.verify, 9, RIGHT - LEFT - side - 18)
    .forEach((l, i) => page.text(l, LEFT + side + 18, y + 28 + i * 13.5, { size: 9 }));
  page.text(t.url, LEFT + side + 18, y + side - 4, { size: 8.5, color: BLUE });
  page.link(LEFT + side + 18, y + side - 13, doc.measure(t.url, 8.5), 12, link);

  // ---- References, method and notes
  nextPage(s.document.references);
  heading(s.document.txCodes);
  y += 18;
  const refRoom = RIGHT - LEFT - doc.measure("d".repeat(66), 7.5) - 8;
  const hashes = [...new Map(rows.map((r) => [r.hash, r])).values()];
  if (hashes.length === 0) paragraph(s.result.noRows, 9, RIGHT - LEFT, LEFT, MUTED);
  else if (hashes.length > MAX_LISTED_CODES) paragraph(s.document.txTooMany);
  else
    for (const row of hashes) {
      if (y + 15 > BOTTOM) nextPage(s.document.references);
      const moment = row.time === null ? "" : `${clock.full(row.time)}  `;
      page.text(doc.fit(`${moment}${s.kinds[row.kind]}`, 7.5, refRoom), LEFT, y, { size: 7.5 });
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
    [s.document.methodTitle, `${s.document.method} ${fill(s.document.times, { zone: clock.zone })}`],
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

  const created = `${clock.full(Date.parse(view.createdAt) / 1000)} (${clock.zoneAt(Date.parse(view.createdAt) / 1000)})`;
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
