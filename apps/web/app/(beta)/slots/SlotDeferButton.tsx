"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DeferChoice, DeferDestinations, DeferPick } from "@/lib/beta/bookings";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import {
  firstTarget,
  minutesLine,
  minutesThere,
  pickedInOrder,
  pickKey,
  standingTarget,
  toggledAll,
  toggledPick,
  type DeferTarget,
} from "@/lib/beta/defer-pick";
import { FACT_SEPARATOR, NBSP } from "@/lib/beta/fact-run";
import DeferPickDialog from "./DeferPickDialog";
import DeferTargetField from "./DeferTargetField";

/**
 * WHAT THE PRESS MOVES, which the page decides.
 *
 * The slot's page offers every flow the slot holds and the operator ticks the
 * ones to move, `미룰 공정 플로우를 선택하게`. A holding's page is about one
 * commitment, so it moves that one. Both ask which slot it goes to.
 */
export type DeferScope =
  | { readonly kind: "choose"; readonly choices: readonly DeferChoice[] }
  | {
      readonly kind: "one";
      readonly booking: DeferPick;
      /** Null on a date slot, which rations nothing. */
      readonly reservedMinutes: number | null;
    };

/**
 * MOVES WHAT THIS SLOT IS HOLDING, OR THE PART OF IT CHOSEN, TO A LATER SLOT.
 *
 * `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는 경우가
 * 발생할 수 있음.`
 *
 * ITS OWN COMPONENT RATHER THAN A THIRD PHASE INSIDE SlotControls, because that
 * component's `Phase` is one armed question and two in one value is the fourth
 * combination that means nothing: a reader would have to work out what
 * `armed` plus `closing` was supposed to mean. Two components each holding one
 * question is the same state in a shape where the impossible pair cannot be
 * written.
 *
 * ARMED, IN SlotControls' SHAPE, because it is the same weight of question: it
 * changes other people's bookings and nothing is deleted. The move is reversible
 * by deferring the slot it landed in, so there is no name to type back, exactly as
 * closing has none.
 *
 * A WORDED BUTTON AND NOT A GLYPH. The can and the pen are the owner's own
 * gestures and this is not one of them; `다음 런으로 미루기` is also not a thing
 * a picture says, and this surface's rule is that a glyph gets its meaning from
 * the owner's list rather than from a drawing somebody invented.
 */
export default function SlotDeferButton({
  slotId,
  subject,
  scope,
  destinations,
  armed,
  onArm,
  onDisarm,
}: {
  slotId: number;
  /** The card's own heading and when it runs, so this control's name is the name of the run it moves. */
  subject: string;
  scope: DeferScope;
  /** The slots this one's work may go to, and whether they can be filled in turn. */
  destinations: DeferDestinations;
  /**
   * Whether this question is the one the card has open, which the card decides
   * and this component no longer holds.
   *
   * D164 IS WHY THIS IS A PROP. A slot card could arm its close question and
   * its defer question at the same time, so it offered two exits that looked
   * like different things: measured at six controls and five grammars with both
   * open. The two are exclusive because one card asks one question, and that is
   * a fact about the card rather than about either control, so the card is
   * where it lives. Held here as a third state it would have been a value two
   * components could disagree about, which is the shape the paragraph below
   * already refuses for `armed` and `moving`.
   */
  armed: boolean;
  onArm: () => void;
  onDisarm: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  /**
   * Whether the move is in flight, which stays here because it is this
   * command's own business and nothing outside can be mid-flight on it.
   *
   * A boolean beside `armed` rather than a third member of one value, which is
   * the comment above's own rule applied to what is left: a move can only be in
   * flight while the question is open, so `moving` without `armed` is a state
   * the card cannot produce and this pair cannot spell.
   */
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  /**
   * What the move did, kept so the outcome can be read after the refresh, and
   * whose move it was. The refresh follows one commitment to its new slot, and a
   * later one may put another's under the same address.
   */
  const [moved, setMoved] = useState<{ movedCount: number; targetCount: number; of: string } | null>(null);
  const movable = scope.kind === "one" ? pickKey(scope.booking) : `slot/${slotId}`;
  const outcome = moved?.of === movable ? moved : null;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [chosenTarget, setChosenTarget] = useState<DeferTarget>(() => firstTarget(destinations));
  const target = destinations.slots.length === 0 ? null : standingTarget(destinations, chosenTarget);
  // Kept mounted across every phase below, which is what makes this focus call
  // land. SlotControls says why it has to: a reader who arms the question and
  // then cancels loses focus to the document and starts tabbing from the top of
  // the page. Measured when the arm did unmount, with Enter then Escape on it,
  // the focused element was `null` after both keys.
  const armRef = useRef<HTMLButtonElement>(null);

  const busy = moving;

  function disarm() {
    onDisarm();
    setFailure(null);
    armRef.current?.focus();
  }

  /** Another slot is another question, so the last one's refusal goes with it. */
  function retarget(next: DeferTarget) {
    setChosenTarget(next);
    setFailure(null);
  }

  async function defer() {
    const chosen: readonly DeferPick[] =
      scope.kind === "one" ? [scope.booking] : pickedInOrder(scope.choices, picked);
    if (!armed || target === null || chosen.length === 0) return;
    setMoving(true);
    setFailure(null);

    const result = await postBeta<{ deferral: { movedCount: number; targetCount: number } | null }>(
      "/api/beta/bookings",
      {
        type: "defer",
        slotId,
        // The minutes on the screen at this press, which the server holds the move
        // to. In turn there are none on it, so none are sent.
        bookings: chosen.map(({ bookingId, subject: about }) => ({
          bookingId,
          subject: about,
          ...(target === "in-turn" ? {} : { shownMinutes: minutesThere(destinations, target, bookingId) }),
        })),
        ...(target === "in-turn" ? {} : { toSlotId: target }),
      },
    );

    setMoving(false);
    if (!result.ok) {
      // The question stays open rather than closing, so the message lands under
      // the warning it refused and the operator can press again once they have
      // raised a loading count or opened a window. `onDisarm` is deliberately
      // not called here.
      setFailure(result.failure);
      // BookingPanel's answer to `booking_changed`, for its reason: new minutes
      // put under a live 옮기기 are moved at by the second half of a double press
      // before anybody reads them. So the slot is let go, and picking it again is
      // what shows them.
      if (result.failure.key === "betaErrDeferralMinutesChanged") {
        setChosenTarget(null);
        router.refresh();
      }
      return;
    }
    // The field is nullable because three of the four commands on this route
    // move nothing and answer null for it; `defer` never does. Guarded rather
    // than asserted, because the one thing that must not happen is a press that
    // succeeded and said nothing at all, and a wire shape is not a promise.
    if (result.data.deferral !== null) setMoved({ ...result.data.deferral, of: movable });
    // Closes the question without taking focus, which is the one place this
    // differs from `disarm` above: a reader who cancelled wants the arm back
    // under their finger, and a reader whose move landed wants to read the
    // outcome rather than to be moved to a control.
    onDisarm();
    router.refresh();
  }

  function disarmOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || !armed) return;
    // Or the day panel this card sits in takes the Escape and shuts, which would
    // close the day under an operator who was answering a question on it.
    event.stopPropagation();
    disarm();
  }

  return (
    // `display: contents`, so the handler sits in the DOM where an Escape has to
    // pass and sits nowhere at all in the card's grid. SlotControls uses the same
    // class around its own form for the same reason: a real box here would make
    // the warning and the two buttons one cell of the card.
    <div className="escape-scope" onKeyDown={disarmOnEscape}>
      <div className="record-actions">
        <button
          ref={armRef}
          type="button"
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
          // ITS OWN WORD, like the confirm and the cancel below. SlotControls
          // wrote that lesson down after two controls answered to one name and
          // a close driven by name pressed the can twice: the question armed
          // and then disarmed, and nothing closed.
          //
          // The same name in both phases, because this control is still the
          // thing that opens the question and the harness that drives it
          // reaches a control by name.
          aria-label={`${subject} · ${t("betaSlotsDefer")}`}
          // The arm is the way back out as well as the way in, exactly as the
          // can is, so `aria-expanded` is what says which press this is.
          aria-expanded={armed}
          aria-haspopup={scope.kind === "choose" ? "dialog" : undefined}
          // `aria-disabled` and never `disabled`, which is this surface's rule
          // and is sharpest right here: a native `disabled` while the move is
          // in flight would drop this element out of the tab order under a
          // reader who is holding focus on it.
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return;
            if (armed) {
              disarm();
              return;
            }
            setFailure(null);
            setMoved(null);
            setPicked(new Set());
            setChosenTarget(firstTarget(destinations));
            onArm();
          }}
        >
          {t("betaSlotsDefer")}
        </button>
      </div>

      {!armed && outcome !== null ? (
        /* The outcome, which the refresh cannot say on its own: a card whose
           holdings are gone looks the same as a card that never had any.
           "Nothing to move" is its own sentence, because that is what pressing
           twice answers and an operator who read the other one would think the
           work had moved again.

           AND THE TWO FIGURES, WHICH D112 IS THE MEASUREMENT OF. The sentence
           alone read the same whether three commissions went to one slot or to
           three, so an operator could not tell a tidy move from a scattered one
           from the only thing the page said to them. The counts were already on
           the wire and already in this component's state. They are a facts line
           rather than words inside the sentence, because `translate` holds no
           interpolation and a figure spliced into a Korean sentence and an
           English one needs two different splices. */
        <>
          {/* `notice-done` AND NOT A PLAIN `notice`, WHICH IS D114. The card's
              empty state is a plain notice about 180px above this one, so with
              no modifier the answer to a press and a placeholder were the same
              grey box in the same type and nothing said which was which.
              design-system.css carries the measurement and what the grade
              means. */}
          <p className="notice notice-done">
            {t(outcome.movedCount === 0 ? "betaSlotsDeferredNone" : "betaSlotsDeferredDone")}
          </p>
          {outcome.movedCount === 0 ? null : (
            <p className="meta">
              {/* Name then figure, which is the order these two read in, so
                  `unbroken` rather than `withUnit`. Neither may end a line
                  without the other: `옮긴 의뢰` alone says nothing.

                  THE MARK IS THE DECLARATION'S AND THE PAIRS STAY AS THEY ARE.
                  `NBSP` binds each name to its own figure and leaves the name's
                  own space breakable, which is u189's reading and which
                  `factRun` here would undo: `unbroken` rewrites every space it
                  is given, and the English run reads `Slots they went to 3`.
                  Only the separator was hand-spelled, and only it moves. */}
              {`${t("betaSlotsDeferredCommissions")}${NBSP}${outcome.movedCount}`}
              {FACT_SEPARATOR}
              {`${t("betaSlotsDeferredRuns")}${NBSP}${outcome.targetCount}`}
            </p>
          )}
        </>
      ) : null}

      {scope.kind === "choose" ? (
        <DeferPickDialog
          open={armed}
          subject={subject}
          choices={scope.choices}
          picked={picked}
          destinations={destinations}
          target={target}
          busy={busy}
          failure={failure}
          onToggle={(choice) => setPicked(toggledPick(picked, choice))}
          onToggleAll={() => setPicked(toggledAll(scope.choices, picked))}
          onTarget={retarget}
          onConfirm={() => void defer()}
          // The element has already closed and handed focus back to the arm,
          // so this only lets go of the question.
          onClose={() => {
            onDisarm();
            setFailure(null);
          }}
        />
      ) : !armed ? null : (
        <>
          <DeferTargetField
            destinations={destinations}
            target={target}
            busy={busy}
            onTarget={retarget}
          />
          {scope.reservedMinutes === null ? null : (
            <p className="meta">
              {`${t("betaHeldReserved")}${NBSP}`}
              {minutesLine(
                scope.reservedMinutes,
                minutesThere(destinations, target, scope.booking.bookingId),
                t,
              )}
            </p>
          )}
          <div className="record-actions record-confirm">
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              disabled={busy}
              aria-disabled={target === null || undefined}
              aria-label={`${subject} · ${t(busy ? "betaSlotsDeferring" : "betaSlotsDeferConfirm")}`}
              onClick={() => void defer()}
            >
              {t(busy ? "betaSlotsDeferring" : "betaSlotsDeferConfirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              disabled={busy}
              aria-label={`${subject} · ${t("betaSlotsDeferCancel")}`}
              onClick={disarm}
            >
              {t("betaSlotsDeferCancel")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      )}
    </div>
  );
}
