import type { PatchLineRun, PatchSource } from "./pull-request-plan.ts";
import type { SourceRange } from "./source-ranges.ts";

export function githubRepository(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z\d-]+\/[a-z\d_.-]+$/i.test(value) && !/\/\.{1,2}$/.test(value) ? value : undefined;
}

export function pinnedFileLink(repository: unknown, sha: unknown, path: unknown, first: number, last: number) {
  const slug = githubRepository(repository);
  if (!slug || typeof sha !== "string" || !/^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(sha) || typeof path !== "string" ||
    !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first) return;
  const parts = path.split("/");
  if (parts.some(part => !part || part === "." || part === ".." || /[\u0000-\u001f\uD800-\uDFFF]/u.test(part))) return;
  return `https://github.com/${slug}/blob/${sha}/${parts.map(encodeURIComponent).join("/")}#L${first}${last === first ? "" : `-L${last}`}`;
}

export function patchLineRuns(patch: string, chapterStart = 1, from = 0, to = patch.length): PatchLineRun[] {
  const runs: PatchLineRun[] = [];
  let position = 0, chapterLine = chapterStart;
  let hunk: { base: number; head: number; baseLeft: number; headLeft: number } | undefined;
  for (const line of patch.split(/(?<=\n)|(?<=\r)(?!\n)/)) {
    const start = position;
    position += line.length;
    if (start >= to) break;
    const number = position > from ? chapterLine++ : undefined;
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (header) {
      const [, base, baseLeft = "1", head, headLeft = "1"] = header;
      const counts = [base, baseLeft, head, headLeft].map(Number);
      hunk = counts.every(Number.isSafeInteger) && (!counts[1] || counts[0] > 0) && (!counts[3] || counts[2] > 0)
        ? { base: counts[0], baseLeft: counts[1], head: counts[2], headLeft: counts[3] } : undefined;
      continue;
    }
    if (!hunk || line.startsWith("\\ No newline")) continue;
    const side = line[0];
    if (side !== " " && side !== "+" && side !== "-") { hunk = undefined; continue; }
    if ((side !== "+" && !hunk.baseLeft) || (side !== "-" && !hunk.headLeft)) { hunk = undefined; continue; }
    const base = side === "+" ? undefined : hunk.base++;
    const head = side === "-" ? undefined : hunk.head++;
    if (base !== undefined) hunk.baseLeft--;
    if (head !== undefined) hunk.headLeft--;
    const contentEnd = start + line.replace(/\r?\n$|\r$/, "").length;
    if (number === undefined || start < from || contentEnd > to) continue;
    const previous = runs.at(-1);
    if (previous && previous.start + previous.count === number &&
      base === (previous.base === undefined ? undefined : previous.base + previous.count) &&
      head === (previous.head === undefined ? undefined : previous.head + previous.count)) previous.count++;
    else runs.push({ start: number, count: 1, base, head });
  }
  return runs;
}

export function patchCitationSpans(sources: PatchSource[], range: SourceRange) {
  return sources.flatMap(source => (["head", "base"] as const).flatMap(side => {
    const path = side === "head" ? source.path : source.basePath;
    if (!path) return [];
    const spans: { side: typeof side; path: string; first: number; last: number }[] = [];
    for (const run of source.runs) {
      const line = run[side];
      const start = Math.max(run.start, range.start_line);
      const end = Math.min(run.start + run.count - 1, range.end_line);
      if (line === undefined || start > end) continue;
      const first = line + start - run.start, last = line + end - run.start;
      const previous = spans.at(-1);
      if (previous && previous.last + 1 === first) previous.last = last;
      else spans.push({ side, path, first, last });
    }
    return spans;
  }));
}
