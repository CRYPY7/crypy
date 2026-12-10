/**
 * A small PDF writer for the Wallet Statement: A4 pages with text, lines, filled boxes, curves and links. It has no
 * dependency and runs in the visitor's browser, so the document never passes through CRYPY's server.
 *
 * Text uses Geist (public/fonts, SIL Open Font License), embedded so Latin, Cyrillic, Turkish and Vietnamese print the
 * same everywhere, and stays selectable. Characters Geist doesn't have (Chinese) use the reader's own Chinese font,
 * which PDF readers provide for the standard name below; embedding one would add about 8 MB.
 */
export const PAGE = { width: 595.28, height: 841.89 } as const;

export interface PdfFont {
  bytes: Uint8Array;
  glyph: (code: number) => number;
  /** Advance width in 1/1000 of the font size. */
  width: (glyph: number) => number;
  ascent: number;
  descent: number;
  bbox: [number, number, number, number];
}

/** Reads what the writer needs from a TrueType file: the character map and the glyph widths. */
export function parseFont(bytes: Uint8Array): PdfFont {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = new Map<string, number>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), view.getUint32(at + 8));
  }
  const table = (name: string) => {
    const at = tables.get(name);
    if (at === undefined) throw new Error(`Font has no ${name} table`);
    return at;
  };
  const scale = 1000 / view.getUint16(table("head") + 18);
  const hhea = table("hhea");
  const hmtx = table("hmtx");
  const metrics = view.getUint16(hhea + 34);
  const cmap = table("cmap");
  const glyphs = new Map<number, number>();
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const at = cmap + view.getUint32(cmap + 8 + i * 8);
    if (view.getUint16(at) !== 4) continue;
    const count = view.getUint16(at + 6) / 2;
    for (let s = 0; s < count; s++) {
      const end = view.getUint16(at + 14 + s * 2);
      const start = view.getUint16(at + 16 + count * 2 + s * 2);
      const delta = view.getUint16(at + 16 + count * 4 + s * 2);
      const rangeAt = at + 16 + count * 6 + s * 2;
      const range = view.getUint16(rangeAt);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const raw = range === 0 ? code : view.getUint16(rangeAt + range + (code - start) * 2);
        const glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
        if (glyph) glyphs.set(code, glyph);
      }
    }
    break;
  }
  const head = table("head");
  return {
    bytes,
    glyph: (code) => glyphs.get(code) ?? 0,
    width: (glyph) => view.getUint16(hmtx + Math.min(glyph, metrics - 1) * 4) * scale,
    ascent: view.getInt16(hhea + 4) * scale,
    descent: view.getInt16(hhea + 6) * scale,
    bbox: [36, 38, 40, 42].map((o) => Math.round(view.getInt16(head + o) * scale)) as PdfFont["bbox"],
  };
}

const hex4 = (n: number) => n.toString(16).padStart(4, "0");
const num = (n: number) => (Math.round(n * 100) / 100).toString();
export type Rgb = readonly [number, number, number];
const rgb = (c: Rgb) => c.map((v) => num(v / 255)).join(" ");

export interface TextOptions {
  size?: number;
  color?: Rgb;
  /** Geist has one weight here; bold is the same outline drawn with a thin stroke. */
  bold?: boolean;
  align?: "left" | "right";
}

interface Run {
  text: string;
  own: boolean;
}

/** One page's drawing. `y` is measured from the top, like the screen. */
export class PdfPage {
  ops: string[] = [];
  links: { rect: number[]; url: string }[] = [];
  constructor(private doc: PdfWriter) {}

  text(value: string, x: number, y: number, options: TextOptions = {}) {
    const { size = 9, color = [20, 23, 29], bold = false, align = "left" } = options;
    let at = align === "right" ? x - this.doc.measure(value, size) : x;
    const style = bold ? `2 Tr ${num(size * 0.035)} w ${rgb(color)} RG` : "0 Tr";
    this.ops.push(`BT ${rgb(color)} rg ${style}`);
    for (const run of this.doc.runs(value)) {
      this.ops.push(
        `/${run.own ? "F1" : "F2"} ${num(size)} Tf 1 0 0 1 ${num(at)} ${num(PAGE.height - y)} Tm <${this.doc.encode(run)}> Tj`,
      );
      at += this.doc.runWidth(run, size);
    }
    this.ops.push("ET");
  }

  box(x: number, y: number, width: number, height: number, color: Rgb) {
    this.ops.push(`${rgb(color)} rg ${num(x)} ${num(PAGE.height - y - height)} ${num(width)} ${num(height)} re f`);
  }

  path(points: readonly (readonly [number, number])[], color: Rgb, options: { width?: number; fill?: boolean } = {}) {
    if (points.length < 2) return;
    const d = points.map(([x, y], i) => `${num(x)} ${num(PAGE.height - y)} ${i ? "l" : "m"}`).join(" ");
    this.ops.push(
      options.fill ? `${rgb(color)} rg ${d} h f` : `${rgb(color)} RG ${num(options.width ?? 0.75)} w 1 J 1 j ${d} S`,
    );
  }

  link(x: number, y: number, width: number, height: number, url: string) {
    this.links.push({ rect: [x, PAGE.height - y - height, x + width, PAGE.height - y], url });
  }
}

export class PdfWriter {
  pages: PdfPage[] = [];
  private used = new Map<number, number>();
  constructor(private font: PdfFont) {}

  page(): PdfPage {
    const page = new PdfPage(this);
    this.pages.push(page);
    return page;
  }

  /** Splits text into parts Geist can draw and parts the reader's Chinese font draws. */
  runs(text: string): Run[] {
    const out: Run[] = [];
    for (const char of text.replace(/[\u0000-\u001f\u007f]/g, " ")) {
      const code = char.codePointAt(0)!;
      const own = this.font.glyph(code) !== 0;
      // The fallback font's encoding covers the basic plane only.
      const shown = own || code <= 0xffff ? char : "?";
      const part = own || shown === "?";
      const last = out.at(-1);
      if (last && last.own === part) last.text += shown;
      else out.push({ text: shown, own: part });
    }
    return out;
  }

  encode(run: Run): string {
    if (!run.own) return Array.from(run.text, (c) => hex4(c.charCodeAt(0))).join("");
    return Array.from(run.text, (c) => {
      const code = c.codePointAt(0)!;
      const glyph = this.font.glyph(code);
      if (!this.used.has(glyph)) this.used.set(glyph, code);
      return hex4(glyph);
    }).join("");
  }

  runWidth(run: Run, size: number): number {
    let width = 0;
    for (const c of run.text) width += run.own ? this.font.width(this.font.glyph(c.codePointAt(0)!)) : 1000;
    return (width * size) / 1000;
  }

  measure(text: string, size: number): number {
    return this.runs(text).reduce((sum, run) => sum + this.runWidth(run, size), 0);
  }

  /** Cuts a text that is too wide, with "…". */
  fit(text: string, size: number, width: number): string {
    if (this.measure(text, size) <= width) return text;
    const chars = [...text];
    while (chars.length && this.measure(`${chars.join("")}…`, size) > width) chars.pop();
    return `${chars.join("")}…`;
  }

  /** Breaks a paragraph into lines. Chinese has no spaces, so it may break between any two characters. */
  wrap(text: string, size: number, width: number): string[] {
    const parts = text.match(/[⺀-鿿豈-﫿＀-￯]|[^\s⺀-鿿豈-﫿＀-￯]+|\s+/g) ?? [];
    const lines: string[] = [];
    let line = "";
    for (const part of parts) {
      if (line && this.measure((line + part).trimEnd(), size) > width) {
        lines.push(line.trimEnd());
        line = part.trimStart();
      } else line += part;
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }

  async build(info: { title: string; language: string }): Promise<Uint8Array<ArrayBuffer>> {
    const encoder = new TextEncoder();
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (data: Uint8Array | string) => {
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (id: number, body: string, stream?: Uint8Array) => {
      offsets[id] = length;
      if (!stream) return push(`${id} 0 obj\n${body}\nendobj\n`);
      push(`${id} 0 obj\n${body.replace(/>>$/, `/Length ${stream.length}>>`)}\nstream\n`);
      push(stream);
      push("\nendstream\nendobj\n");
    };
    push("%PDF-1.7\n");
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const FIRST_PAGE = 12;
    const contents = await Promise.all(this.pages.map((p) => deflate(encoder.encode(p.ops.join("\n")))));
    const pageId = (i: number) => FIRST_PAGE + i * 2;
    const utf16 = (s: string) => `<feff${Array.from({ length: s.length }, (_, i) => hex4(s.charCodeAt(i))).join("")}>`;
    object(
      1,
      `<</Type/Catalog/Pages 2 0 R/Lang(${info.language.replace(/[^A-Za-z-]/g, "")})/ViewerPreferences<</DisplayDocTitle true>>>>`,
    );
    object(
      2,
      `<</Type/Pages/Count ${this.pages.length}/Kids[${this.pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}]>>`,
    );
    object(3, `<</Title${utf16(info.title)}/Producer(CRYPY)/Creator(crypy.org)>>`);
    object(
      4,
      "<</Type/Font/Subtype/Type0/BaseFont/Geist-Regular/Encoding/Identity-H/DescendantFonts[5 0 R]/ToUnicode 8 0 R>>",
    );
    const widths = [...this.used.keys()].sort((a, b) => a - b).map((g) => `${g}[${num(this.font.width(g))}]`);
    object(
      5,
      `<</Type/Font/Subtype/CIDFontType2/BaseFont/Geist-Regular/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor 6 0 R/CIDToGIDMap/Identity/DW 600/W[${widths.join("")}]>>`,
    );
    object(
      6,
      `<</Type/FontDescriptor/FontName/Geist-Regular/Flags 32/FontBBox[${this.font.bbox.join(" ")}]/ItalicAngle 0/Ascent ${num(this.font.ascent)}/Descent ${num(this.font.descent)}/CapHeight 710/StemV 80/FontFile2 7 0 R>>`,
    );
    object(7, `<</Filter/FlateDecode/Length1 ${this.font.bytes.length}>>`, await deflate(this.font.bytes));
    const pairs = [...this.used].map(([glyph, code]) => `<${hex4(glyph)}><${hex4(code)}>`);
    const chunks: string[] = [];
    for (let i = 0; i < pairs.length; i += 100) {
      const some = pairs.slice(i, i + 100);
      chunks.push(`${some.length} beginbfchar\n${some.join("\n")}\nendbfchar`);
    }
    object(
      8,
      "<<>>",
      encoder.encode(
        `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /CRYPY def\n/CMapType 2 def\n1 begincodespacerange\n<0000><ffff>\nendcodespacerange\n${chunks.join("\n")}\nendcmap\nend\nend`,
      ),
    );
    object(9, "<</Type/Font/Subtype/Type0/BaseFont/STSong-Light/Encoding/UniGB-UCS2-H/DescendantFonts[10 0 R]>>");
    object(
      10,
      "<</Type/Font/Subtype/CIDFontType0/BaseFont/STSong-Light/CIDSystemInfo<</Registry(Adobe)/Ordering(GB1)/Supplement 4>>/FontDescriptor 11 0 R/DW 1000>>",
    );
    object(
      11,
      "<</Type/FontDescriptor/FontName/STSong-Light/Flags 6/FontBBox[-25 -254 1000 880]/ItalicAngle 0/Ascent 880/Descent -120/CapHeight 880/StemV 93>>",
    );
    this.pages.forEach((page, i) => {
      const links = page.links.map(
        (l) =>
          `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${l.rect.map(num).join(" ")}]/A<</S/URI/URI(${l.url.replace(/[^\x21-\x7e]|[()\\]/g, "")})>>>>`,
      );
      object(
        pageId(i),
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE.width} ${PAGE.height}]/Resources<</Font<</F1 4 0 R/F2 9 0 R>>>>/Contents ${pageId(i) + 1} 0 R${links.length ? `/Annots[${links.join("")}]` : ""}>>`,
      );
      object(pageId(i) + 1, "<</Filter/FlateDecode>>", contents[i]!);
    });
    const count = FIRST_PAGE + this.pages.length * 2;
    const table = length;
    push(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
    push(`trailer\n<</Size ${count}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${table}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
