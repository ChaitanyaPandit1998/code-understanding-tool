import { expect, it } from "vitest";
import { patchCitationSpans, patchLineRuns, pinnedFileLink } from "./patch-citations";

const patch = "@@ -9,2 +20,2 @@\r\n unchanged\r\n-old\r\n+new\r\n\\ No newline at end of file\r\n@@ -40,0 +60,2 @@\r\n+more\r\n+lines";

it("tracks diff sides and never assigns patch metadata a file line", () => {
  const runs = patchLineRuns(patch, 10);
  expect(runs).toEqual([
    { start: 11, count: 1, base: 9, head: 20 },
    { start: 12, count: 1, base: 10 },
    { start: 13, count: 1, head: 21 },
    { start: 16, count: 2, head: 60 },
  ]);
  expect(patchCitationSpans([{ path: "new name", basePath: "old name", runs }], { start_line: 11, end_line: 16 })).toEqual([
    { side: "head", path: "new name", first: 20, last: 21 },
    { side: "head", path: "new name", first: 60, last: 60 },
    { side: "base", path: "old name", first: 9, last: 10 },
  ]);
});

it("retains hunk counters on split sections but does not map a fragment", () => {
  expect(patchLineRuns(patch, 3, patch.indexOf("old") + 1, patch.indexOf("+new") + 4)).toEqual([
    { start: 4, count: 1, head: 21 },
  ]);
  expect(patchLineRuns("@@ -0,0 +1 @@\n+one\n+unexpected")).toEqual([{ start: 2, count: 1, head: 1 }]);
  expect(patchLineRuns("+unmapped\n-missing-hunk")).toEqual([]);
});

it("only links valid GitHub repository, revision, and encoded path segments", () => {
  const sha = "a".repeat(40);
  expect(pinnedFileLink("fork/project", sha, "src/a #?.ts", 12, 13)).toBe(`https://github.com/fork/project/blob/${sha}/src/a%20%23%3F.ts#L12-L13`);
  expect(pinnedFileLink("fork/project", sha, "../file", 12, 12)).toBeUndefined();
  expect(pinnedFileLink("https://other.test/project", sha, "file", 12, 12)).toBeUndefined();
  expect(pinnedFileLink("fork/project", "main", "file", 12, 12)).toBeUndefined();
});
