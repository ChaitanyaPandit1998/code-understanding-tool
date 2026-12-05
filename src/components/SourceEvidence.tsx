import { useId, useLayoutEffect, useRef, useState } from "react";
import type { SourceRange } from "../domain/source-ranges";
import type { PatchSource, PullRequestPlan } from "../domain/pull-request-plan";
import { patchCitationSpans, pinnedFileLink } from "../domain/patch-citations";

const sheetMedia = "(max-width: 900px)";

function revealCitation(excerpt: HTMLDivElement | null) {
  const first = excerpt?.querySelector("mark");
  if (!excerpt || !first) return;
  const offset = first.getBoundingClientRect().top - excerpt.getBoundingClientRect().top + excerpt.scrollTop;
  excerpt.scrollTo({ top: Math.max(0, offset - excerpt.clientHeight / 4), left: 0, behavior: "instant" });
}

export type PatchEvidence = Pick<PullRequestPlan, "headSha" | "headRepository"> & { sources?: PatchSource[] };

export function SourceEvidence({ source, range, isPatch, patchEvidence, onDismiss }: {
  source: string; range: SourceRange; isPatch: boolean; patchEvidence?: PatchEvidence; onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const excerpt = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const lines = source.split(/\r\n|\r|\n/);
  const start = Math.max(1, range.start_line - 4);
  const end = Math.min(lines.length, range.end_line + 4);
  const label = range.start_line === range.end_line ? `Line ${range.start_line}` : `Lines ${range.start_line}–${range.end_line}`;
  const sources = patchEvidence?.sources ?? [];
  const spans = patchCitationSpans(sources, range);
  const fileLines = new Map<number, string>();
  for (const file of sources) for (const run of file.runs) {
    for (let n = Math.max(start, run.start); n <= Math.min(end, run.start + run.count - 1); n++) {
      const offset = n - run.start;
      fileLines.set(n, `${run.base === undefined ? "·" : run.base + offset} / ${run.head === undefined ? "·" : run.head + offset}`);
    }
  }

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const media = window.matchMedia(sheetMedia);
    function open() {
      if (!panel) return;
      const active = document.activeElement;
      if (panel.open) panel.close();
      if (media.matches || expanded) panel.showModal();
      else panel.show();
      if (active instanceof HTMLElement && panel.contains(active)) active.focus({ preventScroll: true });
      revealCitation(excerpt.current);
    }
    open();
    media.addEventListener("change", open);
    return () => media.removeEventListener("change", open);
  }, [expanded]);

  useLayoutEffect(() => {
    revealCitation(excerpt.current);
    dialog.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [range]);

  return <dialog className={`source-evidence${isPatch ? " source-evidence-patch" : ""}${expanded ? " source-evidence-expanded" : ""}`} ref={dialog} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onDismiss(); }}
    onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); onDismiss(); }
    }}>
    <header>
      <div><div className="section-caption">CITED EVIDENCE</div><h3 id={titleId}>{isPatch ? "PR chapter source" : "Source reference"}</h3></div>
      <div className="source-evidence-actions">
        <button type="button" onClick={onDismiss}>Close source</button>
        {isPatch && <button type="button" className="source-evidence-expand" aria-pressed={expanded}
          onClick={() => setExpanded(value => !value)}>{expanded ? "Side panel" : "Widen diff"}</button>}
      </div>
    </header>
    <p><strong>{isPatch ? `Chapter ${label.toLowerCase()}` : label}</strong>{isPatch
      ? (spans.length ? " · Diff numbers: before / after. C marks a chapter line." : " · Original file coordinates are unavailable for this citation.")
      : " · Highlighted in the original input."}</p>
    {spans.length > 0 && <ul className="source-evidence-files">{spans.map(({ side, path, first, last }) => {
      // The PR diff's before-side revision is not necessarily the target branch tip.
      const href = side === "head" ? pinnedFileLink(patchEvidence?.headRepository, patchEvidence?.headSha, path, first, last) : undefined;
      const description = `${side === "head" ? "After" : "Before"}, ${first === last ? `line ${first}` : `lines ${first}–${last}`}`;
      return <li key={`${side}:${path}:${first}:${last}`}><code>{path}</code> · {description}
        {href && <> · <a href={href} target="_blank" rel="noreferrer" aria-label={`Open on GitHub: ${path}, ${description}`}>Open on GitHub</a></>}</li>;
    })}</ul>}
    <div className="source-evidence-lines" ref={excerpt} role="region" aria-label="Source excerpt" tabIndex={0}>
      {lines.slice(start - 1, end).map((line, index) => {
        const number = start + index;
        const Tag = number >= range.start_line && number <= range.end_line ? "mark" : "div";
        return <Tag className="source-evidence-line" key={number}><span>{fileLines.get(number) ?? (isPatch ? `C${number}` : number)}</span><code>{line}</code></Tag>;
      })}
    </div>
  </dialog>;
}
