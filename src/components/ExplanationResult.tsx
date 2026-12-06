import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from "react";
import { explanationContentKey, type Explanation, type FollowUpMessage, type Mode } from "../domain/explanation-types";
import { isValidRange, type SourceRange } from "../domain/source-ranges";
import type { ThemeMode } from "../domain/theme";
import { formatMathText } from "../domain/format-math-text";
import { GraphView } from "./GraphView";
import { ReadingTools } from "./ReadingTools";
import { ReadingParagraphs } from "./ReadingParagraphs";
import { mergeVisualReviewHistory } from "../domain/visual-provenance";
import { SourceRanges } from "./SourceRanges";
import { SourceEvidence, type PatchEvidence } from "./SourceEvidence";
import { UnderstandingCheck } from "./UnderstandingCheck";
import { ChapterPage, ChapterReader, type ChapterReaderHandle } from "./ChapterReader";
import type { StoryCastControl } from "./StoryCastSettings";
import type { ExportContext } from "./DocumentExport";
import { VisualBriefPanel, type VisualBriefPanelHandle } from "./VisualBriefPanel";
import { InlineIllustration } from "./InlineIllustration";
import type { ResultReadingState } from "../domain/saved-study";
import { defaultStoryPreferences, type StoryPreferences } from "../domain/chapter-story";

export type TextSelection = { text: string; top: number; left: number; wasTruncated: boolean };

type Props = {
  ref?: Ref<ExplanationResultHandle>;
  initialReading?: ResultReadingState;
  onSaveStudy?: (reading: ResultReadingState) => void;
  savingStudy?: boolean;
  exportContext?: ExportContext;
  allowChapterArtwork?: boolean;
  materialMode?: Mode;
  patchEvidence?: PatchEvidence;
  storyPreferences?: StoryPreferences;
  sharedStoryCast?: StoryCastControl;
  refinementTarget?: string;
  explanation: Explanation;
  source: string;
  theme: ThemeMode;
  lineCount: number;
  isAskingFollowUp: boolean;
  isRegenerating?: boolean;
  isReviewing?: boolean;
  copyStatus: string;
  followUpQuestion: string;
  selectedTextForQuestion: string;
  followUpMessages: FollowUpMessage[];
  followUpError: string;
  textSelection: TextSelection | null;
  onCopy: () => void;
  onFollowUpQuestionChange: (value: string) => void;
  onAskFollowUp: (event: FormEvent<HTMLFormElement>) => void;
  onClearSelectedTextContext: () => void;
  onAskAboutSelectedText: () => void;
};
export type ExplanationResultHandle = { snapshot: () => ResultReadingState; activeChapterId: () => string | undefined };

export function ExplanationResult(props: Props) {
  return <Result key={JSON.stringify([explanationContentKey(props.explanation, props.materialMode === "pull_request"), props.source, props.exportContext?.scope])} {...props} />;
}

function Result({
  initialReading, onSaveStudy, savingStudy, ref,
  exportContext = { scope: "Original explanation only (not adapted section variants)", provenance: "Generation preferences not recorded in this export." },
  allowChapterArtwork = true,
  materialMode = "code", patchEvidence, storyPreferences = defaultStoryPreferences, sharedStoryCast, refinementTarget = "explanation-preferences",
  explanation, source, theme, lineCount, isAskingFollowUp, isRegenerating = false, isReviewing = false, copyStatus, followUpQuestion,
  selectedTextForQuestion, followUpMessages, followUpError, textSelection, onCopy,
  onFollowUpQuestionChange, onAskFollowUp, onClearSelectedTextContext, onAskAboutSelectedText,
}: Props) {
  const [selectedVisualIndex, setActiveVisualIndex] = useState(0);
  const activeVisualIndex = Math.min(selectedVisualIndex, Math.max(0, explanation.visuals.length - 1));
  const [illustration, setIllustration] = useState(() => initialReading?.illustration);
  const [citation, setCitation] = useState<{ range: SourceRange; trigger: HTMLButtonElement }>();
  const readingAnchor = useRef<{ trigger: HTMLButtonElement; top: number; restoreFocus: boolean } | null>(null);
  useLayoutEffect(() => {
    const anchor = readingAnchor.current;
    readingAnchor.current = null;
    if (!anchor?.trigger.isConnected) return;
    const delta = anchor.trigger.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    if (anchor.restoreFocus) anchor.trigger.focus({ preventScroll: true });
  }, [citation]);
  function reviewIllustration(image: NonNullable<typeof illustration>) {
    setIllustration(current => mergeVisualReviewHistory(current, image));
  }

  function onSelectRange(range: SourceRange, trigger: HTMLButtonElement) {
    if (!isValidRange(range, lineCount)) return;
    readingAnchor.current = { trigger, top: trigger.getBoundingClientRect().top, restoreFocus: false };
    setCitation({ range, trigger });
  }
  function dismissCitation() {
    if (!citation) return;
    const { trigger } = citation;
    readingAnchor.current = { trigger, top: trigger.getBoundingClientRect().top, restoreFocus: true };
    setCitation(undefined);
  }
  const reader = useRef<ChapterReaderHandle>(null);
  const snapshot = () => ({ chapter: reader.current?.snapshot(), illustration });
  useImperativeHandle(ref, () => ({ snapshot, activeChapterId: () => reader.current?.activeChapterId() }));
  const illustrationId = useId();
  const studyToolsId = materialMode === "pull_request" ? undefined : `${illustrationId}-study-tools`;
  const visualDesigner = useRef<VisualBriefPanelHandle>(null);
  const activeVisual = explanation.visuals[activeVisualIndex] ?? explanation.visuals[0];
  const selectVisualFromKeyboard = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const lastIndex = explanation.visuals.length - 1;
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = index === lastIndex ? 0 : index + 1;
    else if (event.key === "ArrowLeft") nextIndex = index === 0 ? lastIndex : index - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = lastIndex;
    else return;
    event.preventDefault();
    setActiveVisualIndex(nextIndex);
    document.getElementById(`diagram-tab-${nextIndex}`)?.focus();
  };
  return <>
    <div className={citation ? "result-with-evidence" : undefined}>
    <section className="result-card" aria-labelledby="explanation-title" aria-busy={isAskingFollowUp}>
      <div className="result-topline"><span className="result-label"><span className="result-spark">✳</span> YOUR EXPLANATION</span><div className="result-actions"><button className="copy-explanation" type="button" onClick={onCopy}>{copyStatus || "Copy explanation"}</button><span className="preview-badge">EXPLANATION</span></div></div>
      <div className="explanation-content">
        <div className="explanation-heading">
          <h2 id="explanation-title" tabIndex={-1}>{explanation.title}</h2>
          {studyToolsId && <a className="study-tools-jump" href={`#${studyToolsId}`}>Study tools <span aria-hidden="true">↓</span></a>}
        </div>
        {isRegenerating && <p role="status">{isReviewing ? "You can keep reading this chapter while review runs." : "Showing the last completed explanation while the new one generates."}</p>}
        {explanation.incomplete_items && explanation.incomplete_items.length > 0 && <aside className="incomplete-code-note" role="status" aria-labelledby="incomplete-code-heading">
          <div className="section-caption" id="incomplete-code-heading">INCOMPLETE CODE DETECTED</div>
          <p>The source contains unfinished work. Its intended behavior is not specified, so the explanation does not infer it.</p>
          <ul>{explanation.incomplete_items.map((item, index) => <li key={`${item.kind}-${item.source_ranges[0]?.start_line}-${index}`}>
            <strong>{item.title}.</strong> {item.explanation}
            <SourceRanges ranges={item.source_ranges} lineCount={lineCount} onSelectRange={onSelectRange} />
          </li>)}</ul>
        </aside>}
        {explanation.quality_review_status === "unreviewed" ? <aside className="quality-review-note" role="status">
          <strong>Unreviewed draft</strong> · Check important details against the source.
        </aside> : explanation.quality_review_note && <aside className={`quality-review-note ${explanation.quality_review_status ?? "incomplete"}`} role="status" aria-live="polite">
          <details open={explanation.quality_review_status !== "passed" && explanation.quality_review_status !== "revised"}>
            <summary><strong>Second-pass review · {explanation.quality_review_status === "passed" ? "passed" : explanation.quality_review_status === "revised" ? "revised · final check passed" : "not fully verified"}</strong></summary>
            <p>{explanation.quality_review_note}</p>
          </details>
        </aside>}
        <ChapterReader ref={reader} initialReading={initialReading?.chapter} explanation={explanation} artworkEnabled={allowChapterArtwork} preserveOnDiagramChange={materialMode === "pull_request"}
          sharedStoryCast={sharedStoryCast}
          storyContext={{ source, mode: materialMode, preferences: storyPreferences, onSelectRange, onClearCitation: () => setCitation(undefined) }}
          refinementContext={allowChapterArtwork ? { source, mode: materialMode, theme, onSelectRange } : undefined}>
        <ChapterPage id="overview"><ReadingParagraphs text={explanation.summary} paragraphClassName="result-summary" /></ChapterPage>
        <ChapterPage id="concepts">
        {explanation.concepts.length > 0 && <div className="result-section"><div className="section-caption">KEY IDEAS</div><div className="concept-grid">{explanation.concepts.map((concept, index) => <article className="concept-card" key={`${concept.term}-${index}`}><h3>{concept.term}</h3><ReadingParagraphs text={concept.explanation} /><SourceRanges ranges={concept.source_ranges} lineCount={lineCount} onSelectRange={onSelectRange} /></article>)}</div></div>}
        </ChapterPage>
        {explanation.walkthrough.map((step, index) => <ChapterPage id={`step-${index}`} key={`${step.heading}-${index}`}><div className="result-section walkthrough-section"><div className="section-caption">WALKTHROUGH</div><div className="walkthrough-list"><article className="walkthrough-item"><div className="walkthrough-heading"><span className="number-badge">{index + 1}</span><div><h3>{step.heading}</h3></div></div><ReadingParagraphs text={step.explanation} paragraphClassName="result-body" /><SourceRanges ranges={step.source_ranges} lineCount={lineCount} onSelectRange={onSelectRange} /></article></div></div></ChapterPage>)}
        <ChapterPage id="visuals">
        {activeVisual && <div className="result-section">
          <div className="section-caption diagram-section-caption">{activeVisual.kind === "control_flow" ? "CONTROL FLOW MAP" : "CONCEPT MAP"}</div>
          {explanation.visuals.length > 1 && <div className="diagram-view-tabs" role="tablist" aria-label="Diagram views">{explanation.visuals.map((visual, index) => <button key={`${visual.title}-${index}`} type="button" role="tab" id={`diagram-tab-${index}`} aria-selected={index === activeVisualIndex} aria-controls="active-diagram-panel" tabIndex={index === activeVisualIndex ? 0 : -1} onKeyDown={(event) => selectVisualFromKeyboard(event, index)} onClick={() => setActiveVisualIndex(index)}>{visual.title}</button>)}</div>}
          <div id="active-diagram-panel" role={explanation.visuals.length > 1 ? "tabpanel" : undefined} aria-labelledby={explanation.visuals.length > 1 ? `diagram-tab-${activeVisualIndex}` : undefined} tabIndex={explanation.visuals.length > 1 ? 0 : undefined}><GraphView visual={activeVisual} theme={theme} lineCount={lineCount} source={source} onSelectRange={onSelectRange} incompleteItems={explanation.incomplete_items} exportContext={{ ...exportContext, explanation, visualIndex: explanation.visuals.indexOf(activeVisual) }} onIllustrate={() => visualDesigner.current?.openForDiagram(explanation.visuals.indexOf(activeVisual))} /></div>
        </div>}
        {explanation.visuals.length > 0 && <div className="diagram-gallery-print" aria-hidden="true">{explanation.visual_note && <p className="diagram-print-note"><strong>Coverage note:</strong> {explanation.visual_note}</p>}{explanation.visuals.map((visual, index) => <section className="diagram-print-alternative" key={`${visual.title}-${index}`}>
          <div className="diagram-print-heading">{index === 0 && <div className="section-caption">{visual.kind === "control_flow" ? "CONTROL FLOW MAP" : "CONCEPT MAP"}</div>}<h3>{visual.title}</h3></div>
          <ol>{visual.nodes.map((node) => {
            const incomplete = explanation.incomplete_items?.some((item) => item.source_ranges.some((range) => node.source_ranges.some((nodeRange) => nodeRange.start_line <= range.end_line && nodeRange.end_line >= range.start_line)));
            return <li key={node.id}>{incomplete && <strong>Incomplete implementation. </strong>}<strong>{node.label}.</strong> {node.description}</li>;
          })}</ol>
          {visual.edges.length > 0 && <ul>{visual.edges.map((edge, edgeIndex) => <li key={`${edge.from}-${edge.to}-${edgeIndex}`}>{visual.nodes.find((node) => node.id === edge.from)?.label ?? edge.from} {edge.label ? `(${edge.label})` : "connects to"} {visual.nodes.find((node) => node.id === edge.to)?.label ?? edge.to}.</li>)}</ul>}
        </section>)}</div>}
        {explanation.visual_note && <p className={`visual-omitted-note ${explanation.visuals.length > 0 ? "coverage-screen-note" : ""}`}><strong>{explanation.visuals.length === 0 ? "Diagram note." : "Coverage note."}</strong> {explanation.visual_note}</p>}
        </ChapterPage>
        <ChapterPage id="recap">
        {explanation.assumptions.length > 0 && <div className="assumptions"><div className="section-caption">WHAT THE INPUT DOESN’T TELL US</div>{explanation.assumptions.map((assumption, index) => <p key={`${assumption.statement}-${index}`}><strong>{assumption.statement}</strong> {assumption.reason}</p>)}</div>}
        <UnderstandingCheck source={source} explanation={explanation} />
        </ChapterPage>
        </ChapterReader>
        {illustration && <InlineIllustration image={illustration} id={illustrationId} onChange={reviewIllustration} />}
        <ReadingTools targetId={studyToolsId} label={materialMode === "pull_request" ? "PR chapter tools" : "Explanation tools"}
          scope={materialMode === "pull_request" ? "This PR chapter" : "Whole explanation"} explanation={explanation} source={source} context={exportContext}
          refine={<a href={`#${refinementTarget}`}>{materialMode === "pull_request" ? "Refine PR chapter" : "Refine explanation"}</a>}
          visual={<VisualBriefPanel ref={visualDesigner} explanation={explanation} source={source} scope={exportContext.scope}
            placement={{ id: illustrationId, current: illustration, onRender: setIllustration, onReview: reviewIllustration }} />}
          collectImages={() => ({ overview: illustration, chapters: reader.current?.snapshot().images })}
          saveStudy={onSaveStudy ? {
            action: <button type="button" disabled={savingStudy} aria-describedby={`${illustrationId}-save-note`}
              onClick={() => onSaveStudy(snapshot())}>Save study locally</button>,
            note: <p className="saved-study-note" id={`${illustrationId}-save-note`}>Saves variants, stories, accepted images and review history in this browser.</p>,
          } : undefined} />
      </div>
      <section className="followup-section" aria-label="Ask a follow-up question">
        <div className="section-caption">KEEP EXPLORING</div>
        <h3>Ask a follow-up</h3>
        <p className="followup-intro">{isRegenerating ? "Follow-up questions are paused while chapter work is in progress." : "Ask about the source or this explanation. The conversation stays in this page session."}</p>
        {followUpMessages.length > 0 && <div className="followup-thread" aria-live="polite" aria-relevant="additions">{followUpMessages.map((message, index) => <article className={`followup-message ${message.role}`} key={`${message.role}-${index}`}>
          <span className="followup-speaker">{message.role === "learner" ? "YOU" : "ANSWER"}</span>
          <p>{message.role === "assistant" ? formatMathText(message.text) : message.text}</p>
          {message.role === "learner" && message.selected_text && <blockquote className="followup-selection-quote">{message.selected_text}</blockquote>}
          {message.role === "assistant" && <><SourceRanges ranges={message.source_ranges} lineCount={lineCount} onSelectRange={onSelectRange} />{message.assumptions.length > 0 && <ul>{message.assumptions.map((assumption, assumptionIndex) => <li key={`${assumption.statement}-${assumptionIndex}`}><strong>{assumption.statement}</strong> {assumption.reason}</li>)}</ul>}</>}
        </article>)}</div>}
        {selectedTextForQuestion && <div className="selected-question-context"><span><strong>Asking about:</strong> “{selectedTextForQuestion}”</span><button type="button" onClick={onClearSelectedTextContext} aria-label="Remove selected text context">×</button></div>}
        <form className="followup-form" onSubmit={onAskFollowUp}>
          <label className="visually-hidden" htmlFor="followup-question">Your follow-up question</label>
          <textarea id="followup-question" value={followUpQuestion} onChange={(event) => onFollowUpQuestionChange(event.target.value)} placeholder={selectedTextForQuestion ? "Ask about the selected passage…" : "What would you like to explore further?"} maxLength={4000} rows={2} />
          <button className="followup-submit followup-submit-icon" type="submit" disabled={!followUpQuestion.trim() || isAskingFollowUp || isRegenerating} aria-label={isAskingFollowUp ? "Sending question" : "Ask follow-up question"} title={isAskingFollowUp ? "Sending question" : "Ask"}>
            {isAskingFollowUp
              ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="8" strokeDasharray="18 32" /></svg>
              : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15M13 6l6 6-6 6" /></svg>}
          </button>
        </form>
        {followUpError && <div className="followup-error" role="alert">{followUpError}</div>}
      </section>
      <div className="result-bottom"><span>✳ Keep exploring</span><span>Ask another question above <b>↑</b></span></div>
    </section>
      {citation && <SourceEvidence source={source} range={citation.range} isPatch={materialMode === "pull_request"} patchEvidence={patchEvidence} onDismiss={dismissCitation} />}
    </div>

    {textSelection && <div className="selection-action" role="toolbar" aria-label="Ask about selected text" style={{ top: textSelection.top, left: textSelection.left }}>
      <span>{textSelection.wasTruncated ? "Selection shortened to 2,000 characters" : `“${textSelection.text.slice(0, 72)}${textSelection.text.length > 72 ? "…" : ""}”`}</span>
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={onAskAboutSelectedText}>Ask about this</button>
    </div>}
  </>;
}
