"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { actionClass } from "@/lib/beta/action-weight";
import type { Loading } from "@/lib/beta/ebeam-jobs";
import { jobAccent } from "@/lib/beta/loading-canvas";
import {
  documentFrame,
  documentIdsOf,
  previewPanes,
  viewOfValue,
  viewValue,
  OVERVIEW_VALUE,
  type DocumentFrame,
  type PreviewView,
} from "@/lib/beta/loading-preview";
import { CrossIcon } from "../glyphs";
import { PickBox } from "./BlurBox";
import PatternPreviewFigure from "./PatternPreviewFigure";

/**
 * THE PRE-FLIGHT CHECK. What this Batch will actually write, before anybody hangs
 * the cassette.
 *
 * `"패턴 미리보기" 버튼을 맨위 "새 Batch 추가" 버튼 오른편에 둬서 실제 노광될
 * 패턴이 어떻게 생겼는지 팝업으로 볼 수 있도록 하면 좋겠어. 콤보박스 선택으로
 * 윈도우 옮겨다니면서 볼 수 있고, overview로 카세트 전체 범위로도 볼 수 있게
 * 해줘.`
 *
 * IT OPENS ON THE WINDOW THE DRAWING BEHIND IT IS SHOWING. `그 미리보기 버튼
 * 눌렀을 때 떠 있는 윈도우가 우선으로 뜨도록 하고.` The press now sits in that
 * drawing's own head, so the reader has already said which window they are
 * working on, and a popup that answered with the whole cassette made them say it
 * again.
 *
 * THIS PARAGRAPH USED TO ARGUE FOR THE OVERVIEW AND THAT ARGUMENT IS NOW WRONG.
 * It read: a window view hides the other windows' patterns, so a reader who
 * opened on one window, found it right and hung the cassette would have checked
 * a third of what they were about to shoot. What it missed is that the overview
 * is reached from here in one press of the select and the shown window was
 * reached in one press too, so the choice never protected anybody; it only
 * decided who pays the press. The reader who opened the popup from one window's
 * head is the one who should not.
 *
 * THE VIEW IS SEEDED ONCE PER OPENING, WHICH IS WHY THE CALLER MOUNTS THIS ONLY
 * WHILE IT IS OPEN. A component that outlives the close holds the view the
 * reader left it on, so the second opening draws the window they were looking at
 * last rather than the one they are looking at now -- which is the same defect
 * as opening on the overview, one press later and harder to see. Mounting on the
 * press is `MarkerDialog`'s own rule for the same reason it gives: remounting
 * reseeds, where an effect watching the prop would be a second rule about one
 * question.
 *
 * IT IS NOT A `BuilderDialog`, AND THE REASON IS THAT FILE'S OWN CONTRACT. `확인
 * IS THE WRITE AND CLOSING IS NOT` is the sentence its docblock opens the
 * question with, and every one of the builder's four popups is a draft that 확인
 * commits. This one writes nothing at all. A 확인 that commits nothing reads as a
 * press whose effect a reader has not understood, and the honest shape for a
 * popup you can only look at is a popup you can only close. What is shared is the
 * shell, `.slot-pick-dialog`, which the stylesheet already gives every dialog on
 * this surface.
 *
 * THE DOCUMENTS ARE FETCHED ONCE PER OPENING AND HELD FOR AS LONG AS IT IS OPEN.
 * One instance of this exists per screen, unlike the chip page's layer figure,
 * which mounts one per dose and therefore holds its one document outside React;
 * there is no sibling here to share a slot with, so the map is ordinary state.
 * Every distinct document is asked for once however many placements draw it, and
 * the whole cassette's set is fetched on opening rather than the shown window's,
 * because the shown window on opening IS the whole cassette and moving the select
 * afterwards should not start a fetch a reader waits on.
 */
export default function PatternPreviewDialog({
  loading,
  initialView,
  onClose,
}: {
  readonly loading: Loading;
  /** The view this opening starts on, which is the window the drawing behind is showing. */
  readonly initialView: PreviewView;
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [view, setView] = useState<PreviewView>(initialView);

  // On mount and once, because the caller mounts this on the press. The element
  // exists by the time an effect runs and not before, which is why `showModal`
  // cannot be called during the render that puts it there.
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="pattern-preview-dialog slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      {/* THE CLOSE SITS BESIDE THE TITLE BECAUSE THE READER'S EYE IS ALREADY IN
          THE DRAWING. `닫기 버튼은 우상단으로 옮기면 좋겠어. 그게 편해.` A reader
          who has pulled the figure in is looking at the middle of the popup, and
          a close under the legend and the gauge was the furthest point in it
          from where they were.

          IT IS THE GLYPH CELL AND NOT A WORD, which is the top-right corner's
          own convention and which leaves the title the whole line at 400. The
          name is on the `aria-label` because a glyph carries no text, and `닫기`
          is what it has to stay: nothing else on this popup says what the cross
          does.

          IT IS ALSO THE FIRST TAB STOP NOW, and that is the wanted order rather
          than a cost. Tab order follows the markup, so a close drawn top-right
          and ordered last would disagree with the reading order; and a popup
          that writes nothing has no draft for an accidental Enter to lose. The
          select is one Tab away and Escape still closes without any of it. */}
      <div className="pattern-preview-head">
        <h2 className="tagline" id={headingId}>
          {t("betaLoadingPatternPreview")}
        </h2>
        <button
          type="button"
          className={actionClass({ form: "glyph", tone: "neutral" })}
          aria-label={t("close")}
          onClick={() => dialog.current?.close()}
        >
          <CrossIcon />
        </button>
      </div>
      <div className="loading-cells">
        <PickBox
          caption="Window"
          width="digits"
          value={viewValue(view)}
          options={[
            { value: OVERVIEW_VALUE, label: t("betaLoadingPreviewOverview") },
            ...loading.windows.map((win) => ({ value: win.letter, label: win.letter })),
          ]}
          onPick={(picked) => setView(viewOfValue(loading, picked))}
        />
      </div>
      <PreviewBody loading={loading} view={view} />
    </dialog>
  );
}

/**
 * The figure, its legend, and the sentences a reader only gets when something is
 * missing: an empty window, an empty Batch, a document still in flight.
 *
 * SEPARATE FROM THE SHELL SO THE SHELL STAYS ONE SCREEN OF MARKUP. It used to be
 * separate for a stronger reason -- the shell was mounted always and this was
 * mounted only while open, which is what started the fetch on the press -- and
 * the whole dialog is now mounted on the press, so that half is the caller's.
 * What is left is three hooks and a figure, which do not belong in a shell whose
 * own job is a heading, a select and a close.
 */
function PreviewBody({ loading, view }: { readonly loading: Loading; readonly view: PreviewView }) {
  const { t, lang } = useLanguage();
  const panes = useMemo(() => previewPanes(loading, view), [loading, view]);
  /**
   * Every document the cassette needs, decided once rather than per view.
   *
   * The overview's own set is a superset of any window's, so asking for it on
   * opening means the select never starts a fetch: a reader moving to window D
   * sees its shapes on the frame the press lands on.
   */
  const wanted = useMemo(
    () => documentIdsOf(previewPanes(loading, { kind: "overview" })),
    [loading],
  );
  const documents = usePatternDocuments(wanted);
  const outstanding = wanted.filter((id) => !documents.has(id)).length;
  const placed = panes.reduce((total, pane) => total + pane.patterns.length, 0);

  const jobs = loading.jobs.map((job, index) => ({ name: job.name, accent: jobAccent(index) }));

  return (
    <div className="pattern-preview-body">
      {/* The figure is drawn whatever is in it, because an empty window is a
          true answer about a Batch and a reader checking before a run has to be
          able to see that a window is empty. The sentence below says which
          empty it is.

          IT CARRIES ITS OWN FRAME NOW, WHICH THE ZOOM IS WHAT MOVED. The frame
          is the box the magnification is bounded by and the box the scale bar is
          measured against, and both of those are the figure's own arithmetic. A
          wrapper here would be a second element with a claim on the same size,
          and the figure now has a second row of its own under the drawing. */}
      <PatternPreviewFigure panes={panes} documents={documents} label={t("betaLoadingPreviewAlt")} />
      {placed === 0 ? (
        <p className="step-sum">
          {view.kind === "overview"
            ? t("betaLoadingPreviewNonePlaced")
            : t("betaLoadingPreviewNoneInWindow")}
        </p>
      ) : null}
      {outstanding === 0 ? null : (
        <p className="step-sum">
          {countPhrase(outstanding, "betaLoadingPreviewFetching", lang)}
        </p>
      )}
      {/* WHICH COLOUR IS WHICH Job, which the figure cannot say for itself once
          several Jobs' patterns are on one drawing. Every Job of the loading and
          not only the ones in view, so the colours mean the same thing as the
          select moves. */}
      {jobs.length === 0 ? null : (
        <ul className="pattern-preview-legend">
          {jobs.map((job) => (
            <li key={job.name}>
              <span className="pattern-preview-swatch" style={{ backgroundColor: job.accent }} />
              <span className="step-sum">{job.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The documents behind the figure, fetched once each and parsed on arrival.
 *
 * PARSED HERE AND NOT AT EVERY RENDER. A 2 MB document costs a regex over the
 * whole string, which is the measured cost of one of these -- about 8.7 ms per
 * MiB over a 58 ms floor, read off the curve in lib/beta/layouts.ts's own
 * `PatternDocument` docblock -- and the select moving must not pay it
 * again. What is kept is the frame and the groups, so the raw body is dropped as
 * soon as it has been read.
 *
 * NOTHING WAITS FOR ANY OF IT. Each answer lands on its own, and a pattern whose
 * document has not come back yet is a rectangle, which is exactly the figure the
 * builder's canvas draws. So the popup is never blank and never worse than the
 * drawing behind it.
 *
 * ABANDONED ON UNMOUNT, which is the close. A reader who closes the popup
 * mid-flight and opens it again asks afresh rather than being handed a figure
 * assembled out of a request they walked away from.
 *
 * SO THERE IS NO PER-ID GUARD, AND `showModal` IS WHY ONE IS NOT NEEDED. A second
 * run of this would have to re-ask for documents already held, and the only thing
 * that could cause one is the loading itself being replaced underneath. Every
 * command that replaces it is a press on the page behind, which a modal dialog
 * makes inert for as long as it is up. Moving the select does not reach here: the
 * wanted set is the whole cassette's and is memoised on the loading, not on the
 * view.
 */
function usePatternDocuments(wanted: readonly number[]): ReadonlyMap<number, DocumentFrame> {
  const [documents, setDocuments] = useState<ReadonlyMap<number, DocumentFrame>>(new Map());

  useEffect(() => {
    const abort = new AbortController();
    for (const id of wanted) {
      void (async () => {
        try {
          const response = await fetch(`/api/beta/files/${id}`, { signal: abort.signal });
          if (!response.ok) return;
          const frame = documentFrame(await response.text());
          if (frame === null) return;
          setDocuments((held) => new Map(held).set(id, frame));
        } catch {
          // The pattern stays on its dashed rectangle, which is a true picture
          // of where it sits and how big it is. A refused or aborted fetch is
          // not a thing to interrupt the reader about, and it is not silent
          // either: `outstanding` counts documents that never arrived as well as
          // documents still coming, so `betaLoadingPreviewFetching` stands under
          // the figure for as long as one is missing.
        }
      })();
    }
    return () => abort.abort();
  }, [wanted]);

  return documents;
}
