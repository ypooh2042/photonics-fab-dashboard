"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { actionClass } from "@/lib/beta/action-weight";
import { batchJobs, estimateBatchExposure } from "@/lib/beta/batch-exposure";
import {
  copyPlacements,
  pastePlacements,
  type PlacementClipboard,
} from "@/lib/beta/loading-clipboard";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { seatLetterSchema, type SeatLetter } from "@/lib/beta/cassette";
import type {
  EbeamJobCommand,
  EbeamJobResult,
  JobId,
  Loading,
  LoadingSummary,
  PatternSlot,
  PlacementId,
} from "@/lib/beta/ebeam-jobs";
import { withUnit } from "@/lib/beta/fact-run";
import { patternRef } from "@/lib/beta/loading-pattern-list";
import { chipsInWindow, jobsInWindow, shownWindow, JOB_BUILDER } from "@/lib/beta/loading-view";
import { mixedWindows } from "@/lib/beta/substrate-thickness";
import GuideButton from "../guide/GuideButton";
import BatchBar from "./BatchBar";
import { PickBox } from "./BlurBox";
import ChipList from "./ChipList";
import JobList from "./JobList";
import PatternList from "./PatternList";
import PatternPreviewDialog from "./PatternPreviewDialog";
import PlacementList from "./PlacementList";
import WindowCanvas, { type PlacementKeys } from "./WindowCanvas";

/**
 * THE BUILDER. One cassette loading, and every command the screen can make.
 *
 * ONE COMPONENT HOLDS THE LOADING BECAUSE ONE ANSWER REPLACES IT. Every command
 * on this surface hands back the whole loading, which is unit 1's decision and
 * is stated in its own words: `so a page never reads after a write and the old
 * tool's four parallel GETs after every press are one answer here`. So there is
 * one piece of state for what is stored, one function that writes, and the five
 * lists below are given what they draw.
 *
 * THE LISTS ARE ON THE LEFT AND THE DRAWING IS ON THE RIGHT, which is where the
 * owner put them back: `일단 칩이랑 Job 이거 왼쪽으로 다시 돌려보내야 해`, and
 * `패턴 이거는 왼쪽 아래가 맞는데`. A previous unit moved the drawing left on an
 * argument about column heights, which was its own reading rather than an
 * instruction. The height argument was not wrong and is answered differently
 * here: the placement list sits under the drawing, in the drawing's column,
 * because a placement is what is IN the window and belongs beside the window
 * rather than beside the boxes that make one.
 *
 * WHAT IS STATE HERE AND WHAT IS DERIVED. Four things are the reader's and
 * nothing else: which window the canvas shows, which Job the radio holds,
 * whether something is in flight, and which pattern is under the pointer right
 * now. Which Job is *shown* is derived from the second of those against the
 * loading, because a Job can be deleted under the radio and an effect putting
 * the selection back would be a second rule about the same question.
 *
 * WHICH PATTERNS ARE CHOSEN IS NOT AMONG THEM, AND THAT IS WHERE THE `key` ON
 * THE DRAWING COMES FROM. It belongs to the Job it was chosen in, every gesture
 * that writes it is a gesture on the drawing, and the only thing this component
 * knows about it is that changing the Job ends it. So it lives in the drawing
 * and the Job's id is that drawing's key, which is the whole of the rule.
 *
 * THE DRAG LIVES HERE BECAUSE IT CROSSES THE TWO COLUMNS. The pattern list is
 * the source and the drawing is the target, and only the component holding both
 * knows that a release over one came from the other. `dragging` is that one fact.
 *
 * REFUSALS DIVIDE TWO WAYS, which is the old screen's own division.
 * `오류 메시지는 Job별로 따로 쌓입니다. 한 Job을 고쳤다고 다른 Job의 미해결 오류가
 * 지워지지 않습니다` -- so a Job's refusal stays on that Job's row and a fix to
 * one clears only that one, and everything else is one line under the heading.
 *
 * TWO COMMANDS MOVE THE READER RATHER THAN THE STATE. Deleting a loading changes
 * which loading the URL may name; renaming one changes a label in the Batch
 * select, which the server rendered. Creating one is CreateBatchButton's, which
 * the empty page needs anyway. The page remounts this component per loading id,
 * so switching Batch cannot leave one Batch's draft in another's box.
 */
export default function LoadingBuilder({
  loading: initial,
  summaries,
}: {
  readonly loading: Loading;
  readonly summaries: readonly LoadingSummary[];
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(initial);
  const [letter, setLetter] = useState<SeatLetter | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<JobId | null>(null);
  const [busy, setBusy] = useState(false);
  const [pageFailure, setPageFailure] = useState<PostFailure | null>(null);
  const [jobFailures, setJobFailures] = useState<ReadonlyMap<number, PostFailure>>(new Map());
  const [dragging, setDragging] = useState<PatternSlot | null>(null);
  const [openPlacement, setOpenPlacement] = useState<PlacementId | null>(null);
  const [previewing, setPreviewing] = useState(false);
  /* Here and not in the drawing, because the drawing is remounted per Job and a
     group copied in one Job's window is pasted into another's. */
  const [clipboard, setClipboard] = useState<PlacementClipboard | null>(null);

  // Derived, not stored. A Job deleted under the radio leaves the selection
  // naming nothing, and the first Job is what the old screen opens on anyway.
  const selectedJob =
    loading.jobs.find((job) => job.id === selectedJobId) ?? loading.jobs[0] ?? null;
  /**
   * WHICH WINDOW THE DRAWING SHOWS, AND WHO DECIDED IT.
   *
   * `null` is nobody having chosen, and then the drawing follows the Job on the
   * radio, which is what a reader picking a Job means by it. Measured before
   * this: selecting a Job in window A left the drawing on B with the sentence
   * under it still naming that Job, so the page said a Job was drawn in bold in
   * a window the Job is not in.
   *
   * Once the reader works the Window select, the letter is theirs and the
   * drawing stops following, because looking at one window while editing a Job
   * in another is a thing somebody does on purpose: it is how you check what is
   * already in the window you are about to move a Job into.
   */
  const win =
    letter === null ? (selectedJob?.window ?? loading.defaultWindow) : shownWindow(loading, letter);
  const selectedIsHere = selectedJob !== null && selectedJob.window.letter === win.letter;
  const editable = loading.mine && !busy;

  /**
   * THE ONE FIGURE THE PAGE PRINTS, resolved here because the band that prints
   * it is `BatchBar`'s and `BatchBar` is this component's own line.
   *
   * It was JobList's until unit 245 and was handed to both cards until unit 247
   * deleted the breakdown; what is left is one reader, and the resolution stays
   * at the top because the loading this is computed from is what this component
   * holds.
   */
  const answer = estimateBatchExposure({ jobs: batchJobs(loading) });

  /**
   * A drag that ends anywhere but the drawing ends the drag and nothing else.
   *
   * The source holds pointer capture, so the drawing's own `pointerup` is the
   * only one that fires there, and a release over the rest of the page fires on
   * the source. This is what clears the flag for that case; without it a reader
   * who picked up a pattern, thought better of it and let go over the heading
   * would have the next release over the drawing place the pattern they had
   * forgotten they were holding.
   */
  useEffect(() => {
    if (dragging === null) return;
    const end = () => setDragging(null);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [dragging]);

  /**
   * One command, and where its refusal goes.
   *
   * `jobId` is the row a refusal belongs on, or null for the line under the
   * heading. It is an argument rather than read off the command, because the two
   * are not the same question: `add_job` carries no Job id and its refusal is
   * the page's, while `delete_job` carries one and its refusal belongs on the
   * row that is still there.
   */
  async function run(command: EbeamJobCommand, jobId: JobId | null = null): Promise<boolean> {
    return (await commit(command, jobId)) !== null;
  }

  /** `run`, handing back the answer, for the one caller that has to read the rows it made. */
  async function commit(
    command: EbeamJobCommand,
    jobId: JobId | null = null,
  ): Promise<EbeamJobResult | null> {
    setBusy(true);
    if (jobId === null) setPageFailure(null);
    else {
      setJobFailures((held) => {
        const next = new Map(held);
        next.delete(Number(jobId));
        return next;
      });
    }

    const result = await postBeta<EbeamJobResult>("/api/beta/ebeam-jobs", command);
    setBusy(false);

    if (!result.ok) {
      if (jobId === null) setPageFailure(result.failure);
      else setJobFailures((held) => new Map(held).set(Number(jobId), result.failure));
      return null;
    }

    if (command.type === "delete_loading") {
      router.push(JOB_BUILDER);
      return result.data;
    }
    if (result.data.loading !== null) setLoading(result.data.loading);
    // The Batch select's options are the server's, so a rename has to reach it.
    if (command.type === "rename_loading") router.refresh();
    return result.data;
  }

  /** The drop. The drawing has already turned the pointer into a coordinate. */
  function place(at: { readonly centerXUm: number; readonly centerYUm: number }) {
    const pattern = dragging;
    setDragging(null);
    if (pattern === null || selectedJob === null || !editable) return;
    void run({
      type: "place_pattern",
      jobId: selectedJob.id,
      pattern: patternRef(pattern),
      ...at,
    });
  }

  /**
   * The drawing's Ctrl+C, Ctrl+V and Delete, through the commands the drop and
   * the placement list's delete already send, one row at a time. A refusal stops
   * the run where it is and lands on the line under the heading, as a refused
   * drop does.
   */
  const placementKeys: PlacementKeys | null =
    !editable || selectedJob === null
      ? null
      : {
          copy: (ids) => {
            const chosen = selectedJob.placements.filter((placement) => ids.includes(placement.id));
            setClipboard(copyPlacements(selectedJob.window, chosen));
          },
          paste: async () => {
            if (clipboard === null) return [];
            const landing = pastePlacements(clipboard, selectedJob.window);
            setClipboard(landing.clipboard);
            const before = new Set(selectedJob.placements.map((placement) => placement.id));
            let after: Loading | null = null;
            for (const at of landing.placements) {
              const answer = await commit({ type: "place_pattern", jobId: selectedJob.id, ...at });
              if (answer === null) break;
              after = answer.loading;
            }
            const job = after?.jobs.find((candidate) => candidate.id === selectedJob.id);
            return (job?.placements ?? [])
              .filter((placement) => !before.has(placement.id))
              .map((placement) => placement.id);
          },
          remove: async (ids) => {
            for (const placementId of ids) {
              if (!(await run({ type: "delete_placement", placementId }))) return;
            }
          },
        };

  return (
    <>
      <div className="list-head">
        <h1 className="display-md">{t("betaLoadingHeading")}</h1>
        <GuideButton />
      </div>
      {loading.mine ? null : <p className="notice notice-warn">{t("betaLoadingReadOnly")}</p>}
      {/* `사라진 패턴 {n}개가 배치에 남아 있어...`. Counted across every Job of the
          loading, because a hole in the arrangement is a fact about the loading
          and a reader looking at Job2 still has to know Job1 has one. */}
      {loading.unresolvedPlacementCount === 0 ? null : (
        <p className="notice notice-warn">
          {countPhrase(loading.unresolvedPlacementCount, "betaLoadingUnresolvedWarning", lang)}
        </p>
      )}
      {mixedWindows(loading.chips).map(({ letter, thicknesses }) => (
        <p className="notice notice-warn" key={letter}>
          {t("betaLoadingMixedThickness")
            .replace("{window}", letter)
            .replace("{um}", thicknesses.map((um) => withUnit(String(um), "µm")).join(", "))}
        </p>
      ))}
      {pageFailure === null ? null : <p className="notice notice-error">{t(pageFailure.key)}</p>}

      <BatchBar
        loading={loading}
        summaries={summaries}
        answer={answer}
        busy={busy}
        run={run}
      />

      <div className="loading-split" data-dragging={dragging === null ? undefined : "true"}>
        {/* The loading's own setup: which rectangles are in the cassette, what
            the beam is set to, and what may be shot. All three are lists a
            reader works down, and all three are the owner's own left-hand
            column. The pattern list is last because it is the one that is read
            against the drawing beside it. */}
        <div className="loading-rail">
          <ChipList loading={loading} win={win} busy={busy} run={run} />
          <JobList
            loading={loading}
            selectedJobId={selectedJob?.id ?? null}
            failures={jobFailures}
            busy={busy}
            onSelect={setSelectedJobId}
            run={run}
          />
          <PatternList
            loading={loading}
            selectedJobId={selectedJob?.id ?? null}
            busy={busy}
            onDragPattern={setDragging}
            run={run}
          />
        </div>

        <div className="loading-stage">
          <div className="flow-card">
            <div className="flow-card-head">
              <span className="caption-strong">{`cassette: ${loading.cassetteType}`}</span>
              {/* `Window: 18mm`, the height alone, which is the figure the old
                  canvas prints. The width is 50mm on every window of both
                  cassettes, so the height is the whole of what changes, and it
                  belongs beside the letter that picks it rather than under the
                  drawing on a line of its own. */}
              <span className="meta loading-window-height">{`Window: ${win.heightUm / 1000}mm`}</span>
              <div className="loading-cells">
                {/* Never disabled, like the Batch select and for the same reason:
                    which window the drawing shows is a question about looking. */}
                <PickBox
                  caption="Window"
                  width="digits"
                  value={win.letter}
                  options={loading.windows.map((option) => ({
                    value: option.letter,
                    label: option.letter,
                  }))}
                  onPick={(picked) => setLetter(seatLetterSchema.parse(picked))}
                />
              </div>
              {/* `그 "패턴 미리보기" 버튼은 윈도우 섹션 상단 쪽으로 옮겨주라.
                  크기 조금 줄여주고.` It sat on the Batch line, among the presses
                  that make and unmake a loading, and it neither makes nor unmakes
                  anything: it answers `what will the beam write in the window I
                  am looking at`, which is this head's own question and the
                  select beside it is how the window is picked.

                  `quiet` IS THE SIZE. The three things already on this line are a
                  caption, a `.meta` and a 104px select, and a secondary pill is
                  14px type in 10px/23px of padding standing among them. The
                  quiet rung is caption type in 5px/11px, which is the same
                  silhouette the Batch line's two presses wear, so the press
                  shrinks by taking a rung rather than by a width written here.

                  NEVER DISABLED, like the two selects on this surface that are
                  about looking. A 담당자 reading somebody else's rehearsal has
                  every reason to check what it will shoot, and nothing this
                  opens can write. */}
              <button
                type="button"
                className={actionClass({
                  form: "labelled",
                  prominence: "quiet",
                  tone: "neutral",
                })}
                aria-expanded={previewing}
                onClick={() => setPreviewing(true)}
              >
                {t("betaLoadingPatternPreview")}
              </button>
            </div>
            {/* Mounted on the press, which is what seeds the popup's own Window
                select with the letter this head is showing. The file's docblock
                holds why a longer-lived component would open on a stale one. */}
            {previewing ? (
              <PatternPreviewDialog
                loading={loading}
                initialView={{ kind: "window", letter: win.letter }}
                onClose={() => setPreviewing(false)}
              />
            ) : null}
            <div className="loading-canvas-scroll">
              {/* KEYED ON THE Job BEING EDITED, WHICH IS HOW THE PATTERN PICK
                  INSIDE IT IS CLEARED. `그 윈도우에서 패턴 선택을 할 때 해당
                  Job이 선택되어 있을 경우에만 선택되게 해주고.` A chosen set of
                  patterns belongs to one Job, so changing the Job has to end it,
                  and the set lives in the drawing because every gesture that
                  writes it is a gesture on the drawing. An effect here watching
                  the id would be a second rule about one question, which is what
                  the `selectedJob` paragraph above refuses; a `key` makes the
                  rule structural, and the drawing holds nothing else that a
                  remount would cost. */}
              <WindowCanvas
                key={selectedJob === null ? "no-job" : String(selectedJob.id)}
                win={win}
                chips={chipsInWindow(loading, win)}
                jobs={jobsInWindow(loading, win, selectedJob?.id ?? null)}
                onDrop={place}
                onMovePlacements={
                  editable
                    ? (placementIds, by) =>
                        void run({
                          type: "move_placements",
                          placementIds: [...placementIds],
                          ...by,
                        })
                    : null
                }
                onOpenPlacement={setOpenPlacement}
                keys={placementKeys}
              />
            </div>
            {/* THE LINE SAYING HOW THE DRAWING WORKS IS GONE AND ONE ARM IS
                LEFT. `이 창에는 이 window에 배치된 모든 Job이 함께 표시됩니다.
                선택된 Job(굵게)은 "Job1"입니다.` ... `이 문구도 없애줘.
                필요없어.` It restated what the drawing already shows -- the
                bold shape IS the selected Job -- under a drawing the reader is
                looking at, and it stood there in both the selected and the
                unselected arm.

                WHAT STAYS IS THE ONE ARM THAT IS NOT A RESTATEMENT. A selected
                Job sitting in ANOTHER window is a fact no drawing of THIS
                window can show: without the sentence the drawing reads as that
                Job having no placements at all. So the element is drawn only
                for that arm rather than kept as a shell with two empty ones. */}
            {selectedJob !== null && !selectedIsHere ? (
              <p className="meta">
                {t("betaLoadingWindowElsewhere")
                  .replace("{job}", selectedJob.name)
                  .replace("{window}", selectedJob.window.letter)}
              </p>
            ) : null}
          </div>

          {/* Under the drawing, because a placement is what is IN the window: the
              dialog this list's pen opens is the same one a double click on the
              drawing opens, and the two should not be a column apart. */}
          <PlacementList
            job={selectedJob}
            editable={editable}
            busy={busy}
            openId={openPlacement}
            onOpen={setOpenPlacement}
            run={run}
          />
        </div>
      </div>
    </>
  );
}
