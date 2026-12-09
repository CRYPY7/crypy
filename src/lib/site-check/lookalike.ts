/**
 * Website Safety Check: how a look-alike name copies a real one, for the explainer under the verdict. Pure, shared by
 * the browser and tests. The letters that differ are marked so the page can highlight them on both names.
 */

export interface NameSegment {
  text: string;
  /** "same": in both names. "diff": changed, added (on the copy) or left out (on the real name). */
  kind: "same" | "diff";
}

export type LookalikeTrick = "swap" | "missing" | "extra" | "replace" | "several";

export interface LookalikeDiff {
  /** The checked host, with differing letters marked (labels before the copied part stay "same"). */
  copy: NameSegment[];
  /** The real site, with letters the copy changed or left out marked. */
  real: NameSegment[];
  trick: LookalikeTrick;
}

function segments(chars: { c: string; diff: boolean }[]): NameSegment[] {
  const out: NameSegment[] = [];
  for (const { c, diff } of chars) {
    const kind = diff ? "diff" : "same";
    const last = out.at(-1);
    if (last && last.kind === kind) last.text += c;
    else out.push({ text: c, kind });
  }
  return out;
}

/**
 * Lines up `host` (or its last labels, as many as `real` has) with `real` by edit distance, and names the trick:
 * two neighbouring letters swapped, one left out, one added, one changed, or several changes.
 */
export function lookalikeDiff(host: string, real: string): LookalikeDiff {
  const n = real.split(".").length;
  const labels = host.split(".");
  const prefix = labels.length > n ? `${labels.slice(0, -n).join(".")}.` : "";
  const a = labels.slice(-n).join(".");
  const b = real;

  // Two neighbouring letters swapped (metamsak.io): the plain distance would count it as two changes.
  if (a.length === b.length) {
    const at: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) at.push(i);
    if (at.length === 2 && at[1] === at[0]! + 1 && a[at[0]!] === b[at[1]!] && a[at[1]!] === b[at[0]!]) {
      const mark = (s: string) => [...s].map((c, i) => ({ c, diff: at.includes(i) }));
      return {
        copy: segments([...[...prefix].map((c) => ({ c, diff: false })), ...mark(a)]),
        real: segments(mark(b)),
        trick: "swap",
      };
    }
  }

  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));

  const copyMarks = [...a].map(() => false);
  const realMarks = [...b].map(() => false);
  let added = 0;
  let removed = 0;
  let changed = 0;
  let i = a.length;
  let j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i]![j] === d[i - 1]![j - 1]) {
      i--;
      j--;
    } else if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + 1) {
      copyMarks[i - 1] = true;
      realMarks[j - 1] = true;
      changed++;
      i--;
      j--;
    } else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) {
      copyMarks[i - 1] = true;
      added++;
      i--;
    } else {
      realMarks[j - 1] = true;
      removed++;
      j--;
    }
  }
  const total = added + removed + changed;
  const trick: LookalikeTrick = total !== 1 ? "several" : added === 1 ? "extra" : removed === 1 ? "missing" : "replace";
  return {
    copy: segments([
      ...[...prefix].map((c) => ({ c, diff: false })),
      ...[...a].map((c, k) => ({ c, diff: copyMarks[k]! })),
    ]),
    real: segments([...b].map((c, k) => ({ c, diff: realMarks[k]! }))),
    trick,
  };
}
