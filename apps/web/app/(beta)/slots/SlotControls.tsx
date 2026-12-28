"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { RECORD_CONTROLS } from "@/lib/beta/record-shape";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import type { DeferChoice, DeferDestinations } from "@/lib/beta/bookings";
import type { EquipmentOwner } from "@/lib/beta/equipment-owners";
import DeleteButton from "../DeleteButton";
import RenameButton from "../RenameButton";
import SlotDeferButton from "./SlotDeferButton";
import SlotForm, { type SlotFormValues } from "./SlotForm";

/**
 * Edit and close. The two are offered separately because they are not the same
 * authority: the opener may always withdraw their own window, while restating
 * one needs the operator grant, and the admin may close anybody's. Both flags
 * come from the slot itself, so this component decides nothing and the route
 * remains what enforces it.
 *
 * `"공정 슬롯 닫기" 버튼 -> 삭제 아이콘 버튼으로.` It was a worded secondary pill
 * in danger tone, and the can is the shape this surface already gives a
 * destructive action on a record. The glyph brings the question with it, which
 * is the other half of that trade: a worded button can carry its own warning
 * beside it and an unlabelled can cannot, so it asks twice instead. The
 * sentence that used to sit permanently under every closable card is that
 * warning, and it now appears only once the can is pressed.
 *
 * Closing is not deleting, and the warning is what says so. It stamps closed_at
 * and keeps the row; lib/beta/slots.ts says why it can never be a DELETE. So
 * there is no name to type back, which is the one thing this question is
 * lighter than a chip's.
 *
 * ONE QUESTION PER CARD, WHICH IS D164 AND IS WHY THIS VALUE NAMES THE
 * QUESTION RATHER THAN A PHASE OF ONE. The card could arm its close question
 * and its defer question at the same time and so offered two exits that looked
 * like different things: measured at six controls and five grammars with both
 * open. They are exclusive because a card asks one thing at a time, and that is
 * a fact about the card and not about either control, so it lives here, in the
 * one component both of them are inside.
 *
 * The earlier shape was `"idle" | "armed" | "closing"` for the close question
 * alone, and SlotDeferButton's comment argued correctly that two questions in
 * one such value would be the fourth combination that means nothing. That
 * argument is kept and this is not it: `Asking` holds which question is open,
 * at most one by construction, while each command keeps its own in-flight flag
 * where nothing outside it can be mid-flight.
 */
type Asking = "close" | "defer" | null;

export default function SlotControls({
  slotId,
  subject,
  initial,
  owners,
  canEdit,
  canClose,
  canDefer,
  deferChoices,
  deferDestinations,
}: {
  slotId: number;
  /** The card's own heading and when it runs, because the pen and the can carry no text. */
  subject: string;
  initial: SlotFormValues;
  /** Everybody the pen's form may name, which the page has already widened to include this slot's own owner. */
  owners: readonly EquipmentOwner[];
  canEdit: boolean;
  canClose: boolean;
  /** Whether this reader may move the slot's commitments to a later slot. */
  canDefer: boolean;
  /** What the deferral popup offers, read for a reader with `canDefer` and empty otherwise. */
  deferChoices: readonly DeferChoice[];
  /** Where they may go, on the same terms. */
  deferDestinations: DeferDestinations;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  /** Whether the close is in flight. Its own flag, for the reason `Asking` names. */
  const [closing, setClosing] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  // The can never unmounts while the question is open, so disarming can hand
  // focus back to it. Without this a reader who presses 취소 loses focus to the
  // document and starts tabbing from the top of the page again.
  const canRef = useRef<HTMLButtonElement>(null);

  const busy = closing;

  function disarm() {
    setAsking(null);
    setFailure(null);
    canRef.current?.focus();
  }

  async function close() {
    if (asking !== "close") return;
    setClosing(true);
    setFailure(null);

    const result = await postBeta<{ slot: { id: number } }>("/api/beta/slots", { type: "close", slotId });

    if (!result.ok) {
      // The question stays open rather than closing, so the message lands under
      // the warning it refused and the operator can press again.
      setClosing(false);
      setFailure(result.failure);
      return;
    }
    // BOTH IN ONE COMMIT, AND A SECOND READER FOUND WHAT HAPPENS OTHERWISE.
    // `setClosing(false)` used to sit above this branch, so on success the
    // refresh ran with the question still armed and `busy` already false: for
    // the whole round trip the warning stayed on screen, 닫기 확인 re-enabled,
    // its label flipped back from 닫기 중, and a second press cleared the
    // `asking !== "close"` guard and closed the slot again.
    //
    // It is a regression this wave wrote. Master's `Phase` held `closing`
    // through the refresh, so `busy` stayed true and the second press was
    // impossible; splitting the value into `Asking` plus a flag is what opened
    // the window. SlotDeferButton escapes it only because its two setStates
    // already batch, which is the shape copied here.
    setClosing(false);
    setAsking(null);
    router.refresh();
  }

  function disarmOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || asking !== "close") return;
    // One level at a time, which is this surface's rule and not this page's. The
    // slot's own page has nothing above these controls for an Escape to reach,
    // and the key still belongs to the question that is open rather than to
    // whatever is listening further out.
    event.stopPropagation();
    disarm();
  }

  /**
   * Escape drops the edit and stops there.
   *
   * IT WAS WRITTEN FOR THE DAY PANEL AND IT IS KEPT FOR THE RULE. These controls
   * stood on a card inside the month's panel until D231, and without this the
   * key reached the month shell: driven on the 24th, an operator who had typed
   * into the memo box and pressed Escape lost the panel, the form and what they
   * had written, in one key. The slot's own page has no such shell, so today the
   * stop guards nothing and states the rule the rest of this surface obeys, one
   * level at a time.
   *
   * Exactly what the x beside the form does, which is why this is a drop and
   * not a save.
   */
  function dropEditOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    setEditing(false);
  }

  if (editing) {
    return (
      // `display: contents`, so the handler sits in the DOM where an Escape has
      // to pass and sits nowhere at all in the card's grid. A real box here
      // would make the heading and the form one cell of it.
      <div className="escape-scope" onKeyDown={dropEditOnEscape}>
        <h3 className="meta">{t("betaSlotsEditHeading")}</h3>
        <SlotForm
          target={{ kind: "edit", slotId, subject }}
          initial={initial}
          owners={owners}
          onDone={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <>
      {/* Rendered only when it has a glyph to hold. The deferral is a separate
          box on the same line, so an empty cell here would be a gap between the
          name and the only control a reader with `canDefer` alone is offered. */}
      {canEdit || canClose ? (
        <div className={RECORD_CONTROLS} onKeyDown={disarmOnEscape}>
          {canEdit ? (
            <RenameButton
              subject={subject}
              action="betaSlotsEdit"
              disabled={busy}
              onPress={() => setEditing(true)}
            />
          ) : null}
          {canClose ? (
            <DeleteButton
              ref={canRef}
              subject={subject}
              action="betaSlotsClose"
              armed={asking === "close"}
              disabled={busy}
              onPress={() => {
                if (asking === "close") {
                  disarm();
                  return;
                }
                // Naming the question is what closes the other one. Pressed while
                // the defer question is open this is not a toggle: the reader is
                // asking the card something else, and the exit they were offered
                // goes with the question it belonged to.
                setFailure(null);
                setAsking("close");
              }}
            />
          ) : null}
        </div>
      ) : null}
      {asking !== "close" ? null : (
        <>
          <p className="notice notice-error">{t("betaSlotsCloseWarning")}</p>
          <div className="record-actions record-confirm" onKeyDown={disarmOnEscape}>
            <button
              className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
              type="button"
              disabled={busy}
              // ITS OWN WORD, NOT THE CAN'S. With both named
              // `<슬롯> · 공정 슬롯 닫기` the page held two controls answering
              // to one name, and a close driven by name pressed the can twice:
              // the question armed and then disarmed, and nothing closed. The
              // chip's row already splits them this way.
              aria-label={`${subject} · ${t(busy ? "betaSlotsClosing" : "betaSlotsCloseConfirm")}`}
              onClick={close}
            >
              {t(busy ? "betaSlotsClosing" : "betaSlotsCloseConfirm")}
            </button>
            <button
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              type="button"
              disabled={busy}
              aria-label={`${subject} · ${t("cancel")}`}
              onClick={disarm}
            >
              {t("cancel")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      )}
      {/* BESIDE THE PEN AND THE CAN NOW, WHICH THIS COMMENT USED TO REFUSE. It
          read `after the close question and not beside the pen and the can,
          because it is a worded control and those two are glyph cells: putting
          it in that row would make the row a 20px cell, a 20px cell and a pill.`
          That is the owner's own instruction, 수정/삭제/다음 런 미루기 버튼은 ...
          위쪽 제목 오른쪽에, and a 20px cell, a 20px cell and a pill against a
          page heading is a toolbar rather than a row of record controls.

          IT IS STILL A BOX OF ITS OWN AND NOT A THIRD CHILD OF `.record-controls`.
          That box is a track for a record's glyph cells, and the arm's armed
          question is three more elements that have to come out below the line
          rather than inside it. `.page-head` puts the two boxes on one line and
          the question under them; design-system.css carries that reading.

          ITS ARMED STATE IS THIS COMPONENT'S NOW, WHICH IS D164. It held its
          own, so a card could have both questions open and offer two exits that
          looked like different things. `Asking` above says why the pair belongs
          here rather than in either control. */}
      {canDefer ? (
        <SlotDeferButton
          slotId={slotId}
          subject={subject}
          scope={{ kind: "choose", choices: deferChoices }}
          destinations={deferDestinations}
          armed={asking === "defer"}
          onArm={() => setAsking("defer")}
          // Only clears the card's question while it is still this one. A move
          // that lands after the reader has pressed the can would otherwise
          // close the close question they had just opened, which is the one
          // real hazard lifting this value creates.
          onDisarm={() => setAsking((current) => (current === "defer" ? null : current))}
        />
      ) : null}
    </>
  );
}
