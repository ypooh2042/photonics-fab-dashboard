"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { RECORD_CONTROLS } from "@/lib/beta/record-shape";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import DeleteButton from "../DeleteButton";
import DuplicateChip from "./DuplicateChip";
import FlowReadoutButton from "./FlowReadoutButton";
import JobInfoButton, { type JobInfoGroup } from "./JobInfoButton";
import { useArmedChip } from "./ArmedChip";
import { PenIcon } from "../glyphs";
import type { StepReadout } from "@/lib/beta/flow-readout";
import type { LayoutChoiceView } from "@/lib/beta/layout-pick";

/**
 * What a chip's row offers, and the question the can opens under it.
 *
 * Deleting takes the flow and every record under it, so it asks twice. The
 * command still carries the chip's own name off this row, which is what makes
 * one stray request delete nothing; lib/beta/confirm-phrase.ts owns that check.
 *
 * The three states are one value rather than a nullable string beside a
 * boolean, which could also hold the fourth combination that means nothing.
 *
 * ARMING IS THE LIST'S AND NOT THIS ROW'S, which is D32. It used to be held
 * here, one copy per row, so arming A and then pressing B left both questions
 * open. app/(beta)/chips/ArmedChip.tsx holds the one armed row for the
 * whole listing and says why that costs the page no server rendering. This
 * row's phase is now read off that one value rather than stored, so there is no
 * second copy able to disagree with it and nothing to clear when another row
 * arms.
 *
 * Escape anywhere in the controls or the question disarms, which is the reason
 * for the handler on both runs.
 *
 * It owns the row's whole control cell rather than rendering into it, because
 * record-shape.ts gives the resting controls and a confirmation two different
 * containers and only this component knows which state it is in.
 */

export default function ChipRowControls({
  chipId,
  chipName,
  rowName,
  openHref,
  jobInfo,
  readout,
  layouts,
}: {
  chipId: number;
  /**
   * The chip's own name, which is what `delete_chip` carries and must stay the
   * stored string. confirm-phrase.ts checks it against the row.
   */
  chipName: string;
  /**
   * What this row's controls are called, which is `chipName` until two chips
   * share one.
   *
   * TWO PROPS AND NOT ONE, because the two are the same string on every row but
   * a colliding one and they answer different questions. One is a value the
   * server compares against a column; the other is prose for a reader. D33:
   * `chips.name` has no UNIQUE, and naming these controls by the stored name
   * left two cans and two pens answering to one name each. The page builds it,
   * because which rows collide is a fact about the list.
   */
  rowName: string;
  openHref: string;
  /**
   * What this flow has already been rehearsed as, per e-beam step.
   *
   * Empty on every flow with no saved rehearsal, which is most of them, and
   * JobInfoButton draws nothing at all for an empty one. The page builds it,
   * because it is a read across the whole listing.
   */
  jobInfo: readonly JobInfoGroup[];
  /** The flow as text, which the eye opens. Empty on a flow with no steps. */
  readout: readonly StepReadout[];
  /** The designer's layouts, which 공정 복제's popup offers for the copy. */
  layouts: readonly LayoutChoiceView[];
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const { arming, setArming } = useArmedChip();
  const [failure, setFailure] = useState<PostFailure | null>(null);
  // The can never unmounts, so disarming can hand focus back to it. Without
  // this a reader who presses 취소 loses focus to the document and starts
  // tabbing from the top of the page again.
  const canRef = useRef<HTMLButtonElement>(null);

  // Derived and never stored, which is what makes one armed row a property of
  // the page rather than a rule every row has to keep.
  const phase = arming?.chipId === chipId ? arming.phase : "idle";
  const busy = phase === "deleting";
  const answers = useRef<HTMLDivElement>(null);

  // Reveal the end of the question without moving focus off the can.
  useLayoutEffect(() => {
    if (phase === "armed") answers.current?.scrollIntoView({ block: "nearest" });
  }, [phase]);

  /**
   * This row's own way out, which is 취소 or Escape, and the one that hands
   * focus back.
   *
   * A row that goes idle because another row armed does not come through here
   * and must not: focus is already on the can the reader just pressed, and
   * pulling it back to this row's can would move it off the question they
   * opened. That falls out of the state being derived, since such a row simply
   * re-renders without running anything.
   */
  function disarm() {
    setArming(null);
    setFailure(null);
    canRef.current?.focus();
  }

  async function remove() {
    if (phase !== "armed") return;
    setArming({ chipId, phase: "deleting" });
    setFailure(null);

    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "delete_chip",
      chipId,
      confirmName: chipName,
    });

    if (!result.ok) {
      // Back to armed rather than to idle, so the message lands under the
      // warning it refused and the designer can press again.
      setArming({ chipId, phase: "armed" });
      setFailure(result.failure);
      // chipName is a prop of the rendered page, so a name that moved under
      // this row leaves every later press posting the same refused value and
      // the row stuck until a reload. This is that reload.
      if (result.failure.key === "betaErrConfirmationNameMismatch") router.refresh();
      return;
    }
    /* CLEARED ON THE WAY OUT, WHICH THE PER-ROW STATE DID NOT HAVE TO DO. A row
       that held its own phase took it away when the delete unmounted it. This
       one lives on the list, so a chip id left behind here outlives the row,
       and `chips.id` is `INTEGER PRIMARY KEY` with no AUTOINCREMENT.

       Measured on the verification instance: deleting the highest-id chip and
       creating another gave the new chip that same id back. Without this line
       the new chip's row would render in the phase its predecessor died in,
       which is a red warning and a disabled can on a chip the designer made
       seconds ago. */
    setArming(null);
    router.refresh();
  }

  function disarmOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || phase !== "armed") return;
    event.stopPropagation();
    disarm();
  }

  return (
    <>
      <div className={RECORD_CONTROLS} onKeyDown={disarmOnEscape}>
        {/* FIRST IN THE RUN, WHICH IS D41's READING APPLIED TO THE TAB ORDER.
            That row moved this record's whole control cell below its chain so
            that a reader travelling towards information never crosses the can;
            the same holds inside the cell. Job info is information and comes
            before the pen, the copy and the can, which act on the row. The eye
            is information too and stands after the pen, because the owner put
            it there: 수정 아이콘 오른쪽에. */}
        <JobInfoButton rowName={rowName} groups={jobInfo} />
        {/* The pen the owner named: 공정편집 이런것도 펜모양으로 가고. STILL A
            LINK, because what it does is open another page, and a button that
            navigates answers neither a middle click nor a modifier. The chip's
            name is in the accessible name for the reason the can's is: one of
            these per row, and a click by name otherwise takes whichever row is
            first. */}
        <Link className="icon-btn" href={openHref} aria-label={`${rowName} · ${t("betaChipsOpen")}`}>
          <PenIcon />
        </Link>
        <FlowReadoutButton rowName={rowName} chipName={chipName} steps={readout} />
        {/* Between the eye and the can: it acts on the row without taking
            anything away, so it stays off the can's side of the run. */}
        <DuplicateChip chipId={chipId} name={chipName} rowName={rowName} layouts={layouts} />
        <DeleteButton
          ref={canRef}
          subject={rowName}
          action="betaChipsDelete"
          armed={phase !== "idle"}
          disabled={busy}
          onPress={() => {
            if (phase !== "idle") {
              disarm();
              return;
            }
            setFailure(null);
            // Whatever row was armed is disarmed by the same write, which is
            // the whole of D32's fix: one id, one question.
            setArming({ chipId, phase: "armed" });
          }}
        />
      </div>
      {phase === "idle" ? null : (
        <>
          <p className="notice notice-error">{t("betaChipsDeleteWarning")}</p>
          <div ref={answers} className="record-actions record-confirm" data-chip-delete onKeyDown={disarmOnEscape}>
            <button
              className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
              type="button"
              disabled={busy}
              aria-label={`${rowName} · ${t(busy ? "betaChipsDeleting" : "betaDeleteConfirm")}`}
              onClick={remove}
            >
              {t(busy ? "betaChipsDeleting" : "betaDeleteConfirm")}
            </button>
            <button
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              type="button"
              disabled={busy}
              aria-label={`${rowName} · ${t("cancel")}`}
              onClick={disarm}
            >
              {t("cancel")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      )}
    </>
  );
}
