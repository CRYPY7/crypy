import { TOOL_KEYWORDS } from "@/config/tool-keywords";
import type { ToolId } from "@/config/tools";
import { classifySearch } from "./classify";

/**
 * Header search and Ctrl/⌘+K (owner request 2026-12-09): one box finds an address, a name, a transaction, a tool or a
 * Learn guide. Pure functions (no React, no browser) so they can be tested.
 */

export interface PaletteTool {
  id: ToolId;
  name: string;
  question: string;
  description: string;
  categoryLabel: string;
  href: string;
  /** "live" or another status (then `statusLabel` is shown). */
  status: string;
  statusLabel: string;
}

export interface PaletteGuide {
  slug: string;
  title: string;
  summary: string;
  href: string;
}

export type EntityKind = "address" | "name" | "tx";

export type PaletteItem =
  | { type: "entity"; id: string; kind: EntityKind; value: string }
  | { type: "tool"; id: string; tool: PaletteTool }
  | { type: "guide"; id: string; guide: PaletteGuide }
  | { type: "recent"; id: string; value: string };

export interface PaletteGroup {
  key: "goTo" | "tools" | "learn" | "recent";
  items: PaletteItem[];
}

/** Lowercase, accents removed, punctuation folded to spaces (so "P&L", "pnl" and "p & l" are close). */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}&./@-]+/gu, " ")
    .trim();
}

const words = (text: string) => normalize(text).split(" ").filter(Boolean);

/**
 * How well a tool matches: its name first, then the extra keywords (synonyms such as "revoke" or "honeypot"), then its
 * question and description. 0 = no match.
 */
export function toolScore(tool: PaletteTool, query: string): number {
  const q = normalize(query);
  if (q.length === 0) return 0;
  const name = normalize(tool.name);
  const keywords = (TOOL_KEYWORDS[tool.id] ?? []).map(normalize);
  const question = normalize(tool.question);
  const description = normalize(tool.description);
  if (name === q) return 120;
  if (name.startsWith(q)) return 100;
  if (keywords.includes(q)) return 95;
  if (words(name).some((w) => w.startsWith(q))) return 85;
  if (q.length >= 3 && keywords.some((k) => k.startsWith(q))) return 75;
  if (keywords.some((k) => k.includes(" ") && q.includes(k))) return 70;
  if (q.length >= 3 && name.includes(q)) return 65;
  if (q.length >= 3 && question.includes(q)) return 50;
  if (q.length >= 3 && description.includes(q)) return 40;
  // Every word somewhere ("token lock bsc", "check approvals").
  const terms = words(q).filter((w) => w.length >= 2);
  const haystack = [name, ...keywords, question, description, normalize(tool.categoryLabel)].join(" ");
  if (terms.length > 1 && terms.every((w) => haystack.includes(w))) return 30;
  return 0;
}

export function matchTools(tools: readonly PaletteTool[], query: string, limit = 6): PaletteTool[] {
  return tools
    .map((tool, index) => ({ tool, index, score: toolScore(tool, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.tool);
}

export function matchGuides(guides: readonly PaletteGuide[], query: string, limit = 3): PaletteGuide[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const terms = words(q).filter((w) => w.length >= 2);
  return guides
    .map((guide, index) => {
      const title = normalize(guide.title);
      const all = `${title} ${normalize(guide.summary)} ${guide.slug.replace(/-/g, " ")}`;
      const score = title.includes(q)
        ? 60
        : all.includes(q)
          ? 40
          : terms.length > 0 && terms.every((w) => all.includes(w))
            ? 20
            : 0;
      return { guide, index, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.guide);
}

/** What the text is, if it is something we can open: an address (EVM or Tron), a name (ENS) or a transaction hash. */
export function detectEntity(query: string): { kind: EntityKind; value: string } | null {
  const c = classifySearch(query);
  if (c.kind === "evm-address" || c.kind === "tron-address") return { kind: "address", value: c.value };
  if (c.kind === "ens-name") return { kind: "name", value: c.value };
  if (c.kind === "evm-tx" || c.kind === "tron-tx") return { kind: "tx", value: c.value };
  return null;
}

/** The grouped results for a query (Go to, Tools, Learn), or recent searches when the box is empty. */
export function buildPalette(
  query: string,
  data: { tools: readonly PaletteTool[]; guides: readonly PaletteGuide[]; recent: readonly string[] },
  limits: { tools?: number; guides?: number } = {},
): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  if (query.trim() === "") {
    if (data.recent.length > 0)
      groups.push({ key: "recent", items: data.recent.map((value) => ({ type: "recent", id: `r:${value}`, value })) });
    return groups;
  }
  const entity = detectEntity(query);
  if (entity) groups.push({ key: "goTo", items: [{ type: "entity", id: `e:${entity.value}`, ...entity }] });
  // A full address or hash is never a tool name: skip the tool and guide matching for it.
  if (entity && entity.kind !== "name") return groups;
  const tools = matchTools(data.tools, query, limits.tools);
  if (tools.length)
    groups.push({ key: "tools", items: tools.map((tool) => ({ type: "tool", id: `t:${tool.id}`, tool })) });
  const guides = matchGuides(data.guides, query, limits.guides);
  if (guides.length)
    groups.push({ key: "learn", items: guides.map((guide) => ({ type: "guide", id: `g:${guide.slug}`, guide })) });
  return groups;
}

/** Flat list in display order (keyboard navigation moves through it). */
export function flatItems(groups: readonly PaletteGroup[]): PaletteItem[] {
  return groups.flatMap((g) => g.items);
}
