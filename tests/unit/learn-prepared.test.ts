import { describe, expect, it } from "vitest";
import { toolIds } from "@/config/tools";
import { getGuide, guideMetas, learnTopics, readingMinutes } from "@/content/learn";
import { preparedGuides } from "@/content/learn/prepared";
import { tcToolStatus } from "@/config/token-creator";
import { baseGuideSlugs, guideSlugs, launchGuides, launchedGuideSlugs } from "@/content/learn/slugs";

const LINK = /\[([^\]]+)\]\((tool|guide):([a-z0-9-]+)\)/g;

/** Guides written ahead of a launch (src/content/learn/prepared): hidden now, and ready to publish when moved. */
describe("prepared Learn guides", () => {
  it.each(preparedGuides.map((g) => [g.meta.slug, g] as const))(
    "%s: on the site exactly when its tool is live on a main network",
    (slug) => {
      const launch = launchGuides.find((g) => g.slug === slug);
      expect(launch, `${slug} needs a launch switch in slugs.ts`).toBeDefined();
      const live = tcToolStatus(launch!.contract) === "live";
      expect(guideMetas.map((m) => m.slug).includes(slug)).toBe(live);
      expect(guideSlugs.includes(slug)).toBe(live);
      expect(getGuide(slug, "en") !== undefined).toBe(live);
      expect(baseGuideSlugs).not.toContain(slug);
    },
  );

  it("the launch switch follows the tool's status", () => {
    expect(launchedGuideSlugs(() => "testnet")).toEqual([]);
    expect(launchedGuideSlugs(() => "soon")).toEqual([]);
    expect(launchedGuideSlugs((c) => (c === "factory" ? "live" : "testnet"))).toContain("create-a-token");
  });

  it.each(preparedGuides.map((g) => [g.meta.slug, g] as const))("%s: has real dates and links its tools", (_, g) => {
    expect(g.meta.published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(g.meta.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const tool of g.meta.alsoTools ?? []) expect(toolIds).toContain(tool);
  });

  it.each(preparedGuides.map((g) => [g.meta.slug, g] as const))(
    "%s: meets the published guides' rules",
    (slug, { meta, text }) => {
      expect(text.seoTitle.length).toBeGreaterThanOrEqual(30);
      expect(text.seoTitle.length).toBeLessThanOrEqual(60);
      expect(text.seoTitle.endsWith("| CRYPY")).toBe(true);
      expect(text.description.length).toBeGreaterThanOrEqual(110);
      expect(text.description.length).toBeLessThanOrEqual(160);
      expect(learnTopics).toContain(meta.topic);
      if (meta.tool) expect(toolIds).toContain(meta.tool);
      expect(text.inShort.length).toBeGreaterThanOrEqual(3);
      expect(text.inShort.length).toBeLessThanOrEqual(4);
      expect(text.sections.length).toBeGreaterThanOrEqual(3);
      expect(text.faq.length).toBeGreaterThanOrEqual(2);
      for (const other of meta.related) expect(guideSlugs).toContain(other);
      const ids = text.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
      const all = [
        ...text.inShort,
        ...text.sections.flatMap((s) =>
          s.blocks.flatMap((b) => (b.type === "list" || b.type === "steps" ? b.items : "text" in b ? [b.text] : [])),
        ),
        ...text.faq.flatMap((f) => [f.q, f.a]),
      ];
      for (const line of all) {
        for (const [, , kind, target] of line.matchAll(LINK))
          expect(kind === "tool" ? toolIds : guideSlugs, `${slug}: link to ${kind}:${target}`).toContain(target);
        expect(line).not.toMatch(/<[a-z/]/i);
        expect((line.match(/\*\*/g) ?? []).length % 2).toBe(0);
        // Never claims an audit or a "safe" verdict.
        expect(line).not.toMatch(/\baudited\b|\bis safe\b|100% safe/i);
      }
      expect(readingMinutes(text)).toBeGreaterThanOrEqual(2);
    },
  );

  const SITE_LANGUAGES = ["es", "pt-BR", "ru", "tr", "vi", "zh-CN"] as const;
  const marks = (t: string) => (t.match(/\*\*/g) ?? []).length;
  const links = (t: string) => [...t.matchAll(LINK)].map((m) => `${m[2]}:${m[3]}`);
  const blockTexts = (b: { type: string } & Record<string, unknown>) =>
    b.type === "list" || b.type === "steps" ? (b.items as string[]) : "text" in b ? [b.text as string] : [];

  it.each(preparedGuides.flatMap((g) => SITE_LANGUAGES.map((locale) => [g.meta.slug, locale, g] as const)))(
    "%s (%s): translated, with English's structure, links and bold marks",
    (slug, locale, g) => {
      const en = g.text;
      const local = g.translations[locale];
      expect(local, `${slug}: ${locale} missing`).toBeDefined();
      if (!local) return;
      expect(local.seoTitle.endsWith("| CRYPY")).toBe(true);
      expect(local.seoTitle.length).toBeLessThanOrEqual(60);
      expect(local.description.length).toBeLessThanOrEqual(160);
      expect(local.inShort.length).toBe(en.inShort.length);
      expect(local.faq.length).toBe(en.faq.length);
      expect(local.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
      en.sections.forEach((section, i) => {
        const other = local.sections[i]!;
        expect(other.blocks.map((b) => b.type)).toEqual(section.blocks.map((b) => b.type));
        section.blocks.forEach((block, j) => {
          const a = blockTexts(block as never);
          const b = blockTexts(other.blocks[j] as never);
          expect(b.length, `${slug} ${locale} ${section.id}[${j}]`).toBe(a.length);
          a.forEach((text, k) => {
            expect(links(b[k]!)).toEqual(links(text));
            expect(marks(b[k]!) % 2).toBe(0);
          });
        });
      });
    },
  );
});
