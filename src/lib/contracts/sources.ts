/**
 * Verified source files (Contract Reader, Source tab). Pure and browser-safe. Source text comes from Sourcify or an
 * Etherscan explorer and is untrusted: it is only ever shown as text, never as HTML.
 */

export interface SourceFile {
  /** Path as published, e.g. "contracts/Token.sol". */
  path: string;
  content: string;
}

export const MAX_FILES = 300;
export const MAX_FILE_CHARS = 1_000_000;
const MAX_TOTAL_CHARS = 8_000_000;
const PATH = /^[^\0<>"|?*]{1,300}$/;

function cleanPath(path: string): string | null {
  const trimmed = path.trim().replace(/\\/g, "/");
  return PATH.test(trimmed) ? trimmed : null;
}

/** Keeps well-formed { path → content } entries within size limits, sorted by path. */
export function cleanSourceMap(map: unknown): SourceFile[] {
  if (!map || typeof map !== "object" || Array.isArray(map)) return [];
  const out: SourceFile[] = [];
  let total = 0;
  for (const [rawPath, entry] of Object.entries(map as Record<string, unknown>)) {
    if (out.length >= MAX_FILES) break;
    const path = cleanPath(rawPath);
    const content =
      typeof entry === "string"
        ? entry
        : typeof (entry as { content?: unknown })?.content === "string"
          ? (entry as { content: string }).content
          : null;
    if (!path || content === null || content.length > MAX_FILE_CHARS) continue;
    total += content.length;
    if (total > MAX_TOTAL_CHARS) break;
    out.push({ path, content });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Etherscan's SourceCode field comes in three shapes: plain Solidity (one file), `{ "File.sol": { content } }` (several
 * files) or `{{ standard JSON input }}` (double braces). Returns the files, the main contract's file first when found.
 */
export function parseEtherscanSources(sourceCode: string, contractName: string): SourceFile[] {
  const text = sourceCode.trim();
  let files: SourceFile[] = [];
  if (text.startsWith("{")) {
    const json = text.startsWith("{{") && text.endsWith("}}") ? text.slice(1, -1) : text;
    try {
      const parsed = JSON.parse(json) as { sources?: unknown };
      files = cleanSourceMap(parsed && typeof parsed === "object" && "sources" in parsed ? parsed.sources : parsed);
    } catch {
      files = [];
    }
  }
  if (files.length === 0 && text.length > 0 && text.length <= MAX_FILE_CHARS)
    files = [{ path: `${contractName || "Contract"}.sol`, content: text }];
  return mainFirst(files, contractName);
}

/** Moves the file that declares `contract <name>` to the front. */
export function mainFirst(files: SourceFile[], contractName: string): SourceFile[] {
  if (!contractName) return files;
  const declares = new RegExp(`\\b(contract|library|interface)\\s+${contractName.replace(/[^A-Za-z0-9_$]/g, "")}\\b`);
  const index = files.findIndex((f) => declares.test(f.content));
  if (index <= 0) return files;
  return [files[index]!, ...files.slice(0, index), ...files.slice(index + 1)];
}

// ---- Light Solidity highlighting -------------------------------------------------------------------------------

export type TokenKind = "comment" | "string" | "keyword" | "type" | "number" | "plain";
export interface CodeToken {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set(
  (
    "pragma import contract library interface abstract is function modifier event error struct enum mapping " +
    "returns return if else for while do break continue emit revert require assert using memory storage calldata " +
    "public private internal external view pure payable virtual override constant immutable constructor fallback " +
    "receive new delete try catch unchecked assembly let true false this super"
  ).split(" "),
);
const TYPE = /^(?:address|bool|string|bytes\d*|u?int\d*|fixed|ufixed)$/;
const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(\b0x[0-9a-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e\d+)?\b)|([A-Za-z_$][A-Za-z0-9_$]*)/g;

/**
 * Splits one line of Solidity into coloured parts. A block comment that runs over lines is handled by the caller
 * through `inComment` (true while inside one). The text is only ever rendered as text.
 */
export function highlightLine(line: string, inComment: boolean): { tokens: CodeToken[]; inComment: boolean } {
  const tokens: CodeToken[] = [];
  let rest = line;
  if (inComment) {
    const end = line.indexOf("*/");
    if (end === -1) return { tokens: [{ kind: "comment", text: line }], inComment: true };
    tokens.push({ kind: "comment", text: line.slice(0, end + 2) });
    rest = line.slice(end + 2);
  }
  let last = 0;
  let open = false;
  for (const match of rest.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) tokens.push({ kind: "plain", text: rest.slice(last, index) });
    const [text, comment, string, number, word] = match;
    if (comment !== undefined) {
      tokens.push({ kind: "comment", text });
      if (comment.startsWith("/*") && !comment.endsWith("*/")) open = true;
    } else if (string !== undefined) tokens.push({ kind: "string", text });
    else if (number !== undefined) tokens.push({ kind: "number", text });
    else if (word !== undefined)
      tokens.push({ kind: KEYWORDS.has(word) ? "keyword" : TYPE.test(word) ? "type" : "plain", text });
    last = index + text.length;
  }
  if (last < rest.length) tokens.push({ kind: "plain", text: rest.slice(last) });
  // Neighbouring plain parts are joined (fewer elements to render).
  const joined: CodeToken[] = [];
  for (const token of tokens) {
    const prev = joined[joined.length - 1];
    if (prev && prev.kind === "plain" && token.kind === "plain") prev.text += token.text;
    else joined.push({ ...token });
  }
  return { tokens: joined, inComment: open };
}
