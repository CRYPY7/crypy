import { describe, expect, it } from "vitest";
import { toolIds } from "@/config/tools";
import { getGuide, guideMetas, learnTopics, readingMinutes } from "@/content/learn";
import { preparedGuides } from "@/content/learn/prepared";
import { guideSlugs } from "@/content/learn/slugs";

const LINK = /\[([^\]]+)\]\((tool|guide):([a-z0-9-]+)\)/g;

/** Guides written ahead of a launch (src/content/learn/prepared): hidden now, and ready to publish when moved. */
describe("prepared Learn guides", () => {
  it.each(preparedGuides.map((g) => [g.meta.slug, g] as const))("%s: hidden from the site until launch", (slug) => {
    expect(guideMetas.map((m) => m.slug)).not.toContain(slug);
    expect(guideSlugs).not.toContain(slug);
    expect(getGuide(slug, "en")).toBeUndefined();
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
});
