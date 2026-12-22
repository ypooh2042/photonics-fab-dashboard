"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { EbeamJobCommand, Job, Placement, PlacementId } from "@/lib/beta/ebeam-jobs";
import { factRun } from "@/lib/beta/fact-run";
import { markerRun } from "@/lib/beta/loading-view";
import DeleteButton from "../DeleteButton";
import { PenIcon } from "../glyphs";
import BuilderDialog from "./BuilderDialog";
import { NumberBox } from "./DialogBox";
import MarkerFields, { blankDraft, draftOf, isBlank, markersOf, type MarkerDraft } from "./MarkerFields";

/**
 * `패턴 배치 · {Job 이름}`. Where the selected Job shoots each pattern it holds.
 *
 * THE COORDINATES ARE IN A POPUP NOW, OPENED FROM THE DRAWING OR FROM THIS ROW.
 * `배치 후에 그 윈도우 창 안에서 더블클릭해갖고 배치 파라미터들을 정하거든.` The
 * drawing is where a reader with a pointer opens it; a double click has no
 * keyboard spelling, so the pen on this row is the other door to the same
 * dialog. The list itself is one line per placement, which is the grammar the
 * chip and Job lists now wear.
 *
 * THE LIST STAYS EVEN THOUGH THE DRAWING HAS THE MARKS, for two things the
 * drawing cannot do. A placement whose pattern is gone has no mark -- there is no
 * letter to write and no extent to size it with, which `jobsInWindow` drops -- so
 * this list is the only place those rows are visible and the only place they can
 * be deleted. And a placement in a window the canvas is not showing is off
 * screen, where its row is not.
 *
 * ONLY THE SELECTED JOB'S, WHICH IS THE ONE PLACE A FILTER IS RIGHT. The canvas
 * draws every Job in the window, because `Job끼리 겹치는 것을 피하는 게 한 Job만
 * 보는 것보다 중요하기` -- but a coordinate is an edit, and an edit belongs to the
 * Job the radio holds. The old builder splits them the same way.
 *
 * A PLACEMENT WHOSE PATTERN IS GONE KEEPS ITS ROW. 0051 holds those rows on
 * purpose -- `a person who placed a pattern and then lost it should be told
 * their arrangement has a hole in it, not handed a loading that quietly
 * rearranged itself` -- so the row reads `(사라진 패턴)` and still offers the can
 * that is the only thing to do about it. Its pen is refused: there is nothing
 * left to move.
 */

/** What the popup's boxes hold, which is text until 확인. */
export interface PlacementDraft {
  readonly centerXUm: string;
  readonly centerYUm: string;
  readonly marks: MarkerDraft;
}

/**
 * The boxes the popup opens holding: the placement's centre, and its chip marks
 * or every mark box empty for a placement with none. NOT the Job's own set,
 * which is already drawn.
 */
export function placementDraftOf(placement: Placement): PlacementDraft {
  return {
    centerXUm: String(placement.centerXUm),
    centerYUm: String(placement.centerYUm),
    marks: placement.chipMarks === null ? blankDraft() : draftOf(placement.chipMarks),
  };
}

function finite(raw: string): number | null {
  const value = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(value) ? value : null;
}

/**
 * The command 확인 sends, or null while a box holds something it would refuse.
 *
 * ONE ANSWER FOR THE VALIDITY AND THE VALUE, `markersOf`'s rule one level up. Every
 * mark box empty is "no chip marks", a whole set is that set, and anything between
 * the two holds 확인 with `MarkerFields`' refusal showing, as an unreadable centre
 * does.
 */
export function placementEdit(
  placementId: PlacementId,
  draft: PlacementDraft,
): Extract<EbeamJobCommand, { type: "edit_placement" }> | null {
  const centerXUm = finite(draft.centerXUm);
  const centerYUm = finite(draft.centerYUm);
  const chipMarks = isBlank(draft.marks) ? null : markersOf(draft.marks);
  if (centerXUm === null || centerYUm === null) return null;
  if (chipMarks === null && !isBlank(draft.marks)) return null;
  return { type: "edit_placement", placementId, centerXUm, centerYUm, chipMarks };
}

/**
 * The placement parameters, as a popup.
 *
 * THE CENTRE AND THE CHIP MARKS. `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된
 * 파라미터야. 배치된 패턴 더블클릭했을 때 나오는 파라미터 목록에 있어야 돼.` So the
 * marks are this placement's own, measured from its centre, and sit under the
 * centre's two boxes as the Job's create popup puts its markers under the beam
 * figures. A placement's extent is the layout's, so there is no size box.
 *
 * ONE 확인, ONE COMMAND. `edit_placement` carries every box, so a refused mark set
 * holds the centre too rather than landing half the press.
 */
export function PlacementDialog({
  open,
  placement,
  subject,
  busy,
  onClose,
  run,
}: {
  readonly open: boolean;
  readonly placement: Placement;
  /** The letter, or the sentence standing in for one. The heading is what tells two placements of one pattern apart. */
  readonly subject: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<PlacementDraft>(() => placementDraftOf(placement));
  const command = placementEdit(placement.id, draft);

  return (
    <BuilderDialog
      open={open}
      heading={`${subject} · ${t("betaLoadingPlacementDialog")}`}
      canConfirm={command !== null}
      busy={busy}
      onConfirm={() => {
        if (command !== null) void run(command);
      }}
      onClose={onClose}
    >
      <div className="loading-dialog-fields">
        <NumberBox
          caption="center_x (µm)"
          width="digits"
          value={draft.centerXUm}
          onType={(raw) => setDraft({ ...draft, centerXUm: raw })}
        />
        <NumberBox
          caption="center_y (µm)"
          width="digits"
          value={draft.centerYUm}
          onType={(raw) => setDraft({ ...draft, centerYUm: raw })}
        />
      </div>
      <p className="caption-strong loading-dialog-section">{t("betaLoadingChipMarks")}</p>
      <MarkerFields
        draft={draft.marks}
        busy={busy}
        onType={(change) => setDraft({ ...draft, marks: { ...draft.marks, ...change } })}
      />
    </BuilderDialog>
  );
}

/**
 * What this placement is called on screen.
 *
 * THREE STATES AND NOT TWO, AND THE MISSING ONE WAS READ AS THE WRONG ONE.
 * `gone` used to be `placement.letter === null`, and a letterless placement is
 * two different things. `placementsOf` writes `null` when the pattern's own
 * source is deleted, and it writes `null` again when the source is alive but
 * absent from THIS reader's own pattern list -- which, since the list became a
 * selection, is also what a pattern the reader took out of the list looks like.
 * The third state says plainly that the pattern is not in the list rather than
 * claiming it is gone, and keeps the boxes live, because a placement pointing at
 * a live pattern is one the server will happily move.
 */
function subjectOf(placement: Placement, missing: string, unnamed: string): string {
  if (placement.pattern === null) return missing;
  return placement.letter ?? unnamed;
}

export default function PlacementList({
  job,
  editable,
  busy,
  openId,
  onOpen,
  run,
}: {
  /** The Job the radio holds, or null while no Job is selected. */
  readonly job: Job | null;
  readonly editable: boolean;
  readonly busy: boolean;
  /** The placement whose popup the drawing has opened, so a double click and a pen reach one dialog. */
  readonly openId: PlacementId | null;
  readonly onOpen: (id: PlacementId | null) => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const [armed, setArmed] = useState<PlacementId | null>(null);
  const { t } = useLanguage();

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">
          {job === null
            ? t("betaLoadingPlacementsHeading")
            : `${t("betaLoadingPlacementsHeading")} · ${job.name}`}
        </span>
      </div>
      {job === null || job.placements.length === 0 ? (
        <p className="meta">{t("betaLoadingPlacementsNone")}</p>
      ) : (
        <div className="loading-lines">
          {job.placements.map((placement, index) => {
            const gone = placement.pattern === null;
            const subject = subjectOf(
              placement,
              t("betaLoadingMissingPattern"),
              t("betaLoadingUnnamedPattern"),
            );
            // The row's position and not its letter alone, because a reorder
            // rewrites every letter on the list and two placements of one pattern
            // answer to the same one.
            const row = `${subject} ${index + 1}`;
            return (
              <div className="loading-line" key={placement.id}>
                <span
                  className={gone || placement.letter === null ? "loading-letter fact-warn" : "loading-letter"}
                >
                  {subject}
                </span>
                <span className="loading-line-name meta">
                  {factRun([
                    t("betaLoadingCentreFact").replace("{um}", `x ${placement.centerXUm}`),
                    t("betaLoadingCentreFact").replace("{um}", `y ${placement.centerYUm}`),
                  ])}
                </span>
                <button
                  type="button"
                  className={actionClass({ form: "glyph", tone: "neutral" })}
                  disabled={!editable || gone}
                  aria-label={`${row} · ${t("betaLoadingEditPlacement")}`}
                  onClick={() => onOpen(placement.id)}
                >
                  <PenIcon />
                </button>
                <DeleteButton
                  subject={row}
                  armed={armed === placement.id}
                  disabled={!editable}
                  onPress={() => setArmed(armed === placement.id ? null : placement.id)}
                />
                {placement.chipMarks === null ? null : (
                  <p className="step-sum loading-line-sub">{markerRun(placement.chipMarks)}</p>
                )}
                {armed === placement.id ? (
                  <div className="record-actions record-confirm loading-line-confirm">
                    <button
                      type="button"
                      className={actionClass({
                        form: "labelled",
                        prominence: "primary",
                        tone: "danger",
                      })}
                      disabled={!editable}
                      aria-label={`${row} · ${t("betaDeleteConfirm")}`}
                      onClick={() =>
                        void run({ type: "delete_placement", placementId: placement.id })
                      }
                    >
                      {t("betaDeleteConfirm")}
                    </button>
                    <button
                      type="button"
                      className={actionClass({
                        form: "labelled",
                        prominence: "quiet",
                        tone: "neutral",
                      })}
                      disabled={busy}
                      aria-label={`${row} · ${t("cancel")}`}
                      onClick={() => setArmed(null)}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                ) : null}
                {openId === placement.id ? (
                  <PlacementDialog
                    open
                    placement={placement}
                    subject={row}
                    busy={busy}
                    onClose={() => onOpen(null)}
                    run={run}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
