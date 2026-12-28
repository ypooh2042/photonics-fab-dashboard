"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  BOOKING_BLOCK_KEYS,
  doseRun,
  isClear,
  type BookingBlock,
  type BookingPreflight,
  type BookingWarning,
  thicknessFacts,
} from "@/lib/beta/booking-verdict";
import {
  BOOKING_DEAD_END_KEYS,
  BOOKING_FIX_KEYS,
  isDeadEnd,
  UNSAVED_KEYS,
  type BookingFix,
  type BookingWayOn,
  type UnsavedStep,
} from "@/lib/beta/booking-fix";
import type { BookedWindow } from "@/lib/beta/bookings";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { EXPOSURE_KIND_RULES } from "@/lib/beta/exposure-alignment";
import { FACT_SEPARATOR, unbroken, withUnit } from "@/lib/beta/fact-run";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import type { SeatAsk } from "@/lib/beta/loading-seats";
import { chosenSlotLabel } from "@/lib/beta/slot-pick-naming";
import { STEP_REGISTRY } from "@/lib/beta/step-registry";
import { slotFacts, stillStands, type BookingReads, type VerdictGround } from "@/lib/beta/verdict-ground";
import { countPhrase, type DictKey, type Lang } from "@/lib/i18n";
import BookingWarningBox from "../../BookingWarningBox";
import SlotPickerDialog, { type BookableSlotView } from "./SlotPickerDialog";

/**
 * Where a designer hands one step to an operator.
 *
 * The gate runs the moment a slot is picked, not when the designer commits. A
 * refusal read after committing is a refusal they have to undo; read on
 * selection it is just the answer to the question they asked. So picking a slot
 * posts a preflight and the verdict lands under it, and the one primary control
 * on this panel is disabled until the verdict is clear.
 *
 * Every number on screen comes back from the server. Nothing here recomputes a
 * reservation or re-judges a rule: the browser is not where that decision may
 * be made, and a second implementation of it would be a second answer.
 *
 * IT BOOKS A SUBJECT AND NOT A STEP. A CVD or a dicing step goes into a window
 * on its own; a commission goes in as one body of three, and one booking covers
 * all of it. The panel is the same panel either way, because what a designer
 * does here is identical and the difference is what they are promising.
 *
 * THE SLOT PICKER IS A DIALOG: `슬롯을 왜 다 주루룩 보여주냐... 보기 안좋네.`
 * Six windows inline, each a card of conditions, measured 1362px of panel at
 * 1440 and put the control a designer came here to press below everything. The
 * list lives in SlotPickerDialog.tsx now and this panel keeps one line of it.
 */

/** What this panel is booking. The same shape the wire carries and the preflight echoes back. */
export type SubjectView =
  | { readonly kind: "step"; readonly stepId: number }
  | { readonly kind: "commission"; readonly commissionId: number };

/** The booking this step already has, if it has one. */
export interface BookingView {
  readonly id: number;
  /**
   * The window this booking is in, beside the windows of its machine it has to
   * be read apart from.
   *
   * THE PAIR AND NOT TWO FACTS ABOUT THE SLOT, which is what stood here and is
   * what F19 was. This type carried `slotStepTypeKey` and `slotWhen`, the panel
   * joined them with a dot, and two e-beam windows of one day therefore read
   * `e-beam 노광 · 2026-12-20` alike the moment the booking stood. F14 had
   * already taught the picker's rows and the line before the press to separate
   * them, and neither the census nor the list that rule climbs was on this
   * type, so the fix stopped at the press. bookings.ts argues what the list is.
   */
  readonly window: BookedWindow;
  /** Null for a booking into a date slot, which reserves nothing because the slot rations nothing. */
  readonly reservedMinutes: number | null;
  readonly slotClosed: boolean;
  /**
   * When the run was that the facility moved this booking out of, or null for
   * one that has never moved.
   *
   * Already in the lab's clock, read as the day the run was and nothing finer,
   * which is the same reading `window.slot.when` above gets. The slot's id is
   * not here because there is nothing on this panel a designer could do with
   * it: what they need is which day they thought they had.
   */
  readonly deferredFrom: { readonly when: string } | null;
  /**
   * What is wrong with this standing booking and did not stop it, recomputed on
   * every load off the row as it now stands.
   *
   * Here and not on the preflight, which is the other half of the same answer
   * read before anything was promised. The preflight's warnings are about a
   * booking the designer has not made yet; these are about one they have, which
   * is why the figures are the reservation against the estimate rather than the
   * estimate against what the window has left.
   */
  readonly warnings: readonly BookingWarning[];
}

export default function BookingPanel({
  subject,
  stepType,
  seatAsk,
  slots,
  booking,
  busy: editorBusy,
  fixOf,
  onFix,
  exposurePosition,
  valuesRead,
  onBeforeSend,
  onChanged,
}: {
  subject: SubjectView;
  stepType: string;
  /**
   * What seat the body books, its exposure's kind and the chip's thickness, or
   * null for a standalone step, which asks for none.
   *
   * A PROP AND NOT A FIELD ON SubjectView, because that type is the wire's: it
   * is what the commit posts and what the preflight echoes back, and a display
   * fact riding on it would be a fact the server has to accept and ignore.
   */
  seatAsk: SeatAsk | null;
  slots: readonly BookableSlotView[];
  booking: BookingView | null;
  busy: boolean;
  /** Where a refusal is put right, worked out by the editor because only it can see the whole flow. */
  fixOf: (block: BookingBlock) => BookingWayOn | null;
  onFix: (fix: BookingFix) => void;
  /** Where the exposure this books stands now, or null for a standalone step. */
  exposurePosition: number | null;
  /** The values this booking is judged by. */
  valuesRead: BookingReads;
  /** Awaited before anything is asked of the server, so the row this panel prices holds what the designer typed. Answers with the steps this booking reads whose edits did not save. */
  onBeforeSend: () => Promise<readonly UnsavedStep[]>;
  onChanged: () => void;
}) {
  const { t, lang } = useLanguage();
  const exposureKind = seatAsk?.kind ?? null;
  /**
   * The window the designer confirmed, which is not the dialog's pending row: a
   * designer who opens the list, reads three windows and presses Escape has
   * changed nothing here, so the verdict below still belongs to its own window.
   */
  const [chosen, setChosen] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [preflight, setPreflight] = useState<BookingPreflight | null>(null);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  /** What stopped the last question from being asked: steps whose boxes and rows disagree. */
  const [unsaved, setUnsaved] = useState<readonly UnsavedStep[]>([]);
  /**
   * What the answer on screen was read off, whether it is a verdict or the steps
   * that stopped one. Once that has changed the answer is withdrawn and the
   * designer is told to pick again: a missing dose went on being reported after
   * it was typed and saved. verdict-ground.ts says what counts as changed.
   */
  const [judgedAt, setJudgedAt] = useState<VerdictGround | null>(null);
  const groundOf = (slotId: number | null): VerdictGround => ({
    ...valuesRead,
    slot: slotFacts(slots.find((slot) => slot.id === slotId)),
  });
  // The latest render's, for a press that has waited for a save to compare with.
  const groundRef = useRef(groundOf);
  useEffect(() => {
    groundRef.current = groundOf;
  });
  /** Which question is the last one asked. An answer to any before it is dropped, because the slot it is about is no longer the chosen one. */
  const askedRef = useRef(0);
  /** Whether a booking or a cancellation is out, from its press on, for the reason the editor's own sendingRef gives. */
  const committingRef = useRef(false);
  const [committing, setCommitting] = useState(false);
  const busy = editorBusy || committing;

  const isCommission = subject.kind === "commission";

  /**
   * The windows this subject can actually go into.
   *
   * Two conditions, not one. The step type has to match, and the window's
   * intake has to be what this subject is: an e-beam window takes a commission
   * and nothing else, so a designer holding a loose exposure is offered none of
   * them rather than offered one and then refused. The server refuses it too,
   * which is where the rule lives; this is the page not asking.
   */
  const offered = slots.filter(
    (slot) => slot.takesCommission === isCommission && (isCommission || slot.flowStepType === stepType),
  );
  /**
   * What this panel says it is holding, which is the picker's own row and not a
   * second spelling of it.
   *
   * IT IS ALSO THE TEST FOR WHETHER ANYTHING IS HELD, which is what retired the
   * `offered.find` that used to sit here. A chosen id whose window has left the
   * list and no choice at all are the same state on this panel, and they were
   * two expressions answering it.
   */
  const chosenLabel = chosenSlotLabel(offered, chosen, t, lang);
  /** An answer about a slot that has left the list, or about other values, is not an answer to what is on screen. */
  const answered = chosenLabel !== null && (preflight !== null || unsaved.length > 0);
  const standing = answered && stillStands(judgedAt, groundOf(chosen));

  /**
   * A question or a commit, neither of which is sent while the boxes and the row
   * disagree.
   *
   * Before the request and not after it. The preflight and the commit both
   * price this work off the values stored on the row, and the editor may be
   * holding a keystroke that has not been written yet, so a designer who types a
   * dose and reaches straight for a window would otherwise be quoted for the
   * dose they replaced. Where that keystroke cannot be written the verdict goes
   * with it: what it cleared is not what the boxes say.
   */
  async function sendSaved(
    body: Readonly<Record<string, unknown>> & { readonly slotId: number },
    wanted: () => boolean,
    clearedAt?: VerdictGround | null,
  ) {
    const stopped = await onBeforeSend();
    if (!wanted()) return null;
    const ground = groundRef.current(body.slotId);
    // The boxes stay open while the save is out. A value changed there has
    // withdrawn the verdict this press was read off, so the press goes with it.
    if (clearedAt !== undefined && !stillStands(clearedAt, ground)) return null;
    setJudgedAt(ground);
    setUnsaved(stopped);
    if (stopped.length === 0) return send(body, wanted);
    setFailure(null);
    setPreflight(null);
    return null;
  }

  async function send(body: Record<string, unknown>, wanted: () => boolean = () => true) {
    setFailure(null);
    const result = await postBeta<{ preflight: BookingPreflight | null }>("/api/beta/bookings", body);
    if (!wanted()) return null;
    if (!result.ok) {
      setFailure(result.failure);
      // A refusal overrules the verdict that let it be asked. A request that
      // was lost says nothing about it, and the same press can be tried again.
      if (result.failure.key !== ACCOUNT_ERROR_KEYS.internal) setPreflight(null);
      if (chosen !== null && result.failure.key === ACCOUNT_ERROR_KEYS.booking_refused) {
        await judgeAgain(chosen, wanted);
      }
      return null;
    }
    return result.data;
  }

  /**
   * What a refused booking is answered with: the refusal carries no figures, and
   * the verdict that now holds says why.
   *
   * NOT FOR booking_changed, whose fresh verdict is clear. It put a live 예약 back
   * under the pointer, and the second half of a double press booked the 63 minutes
   * that nobody had read. The designer picks the slot again instead.
   */
  async function judgeAgain(slotId: number, wanted: () => boolean) {
    const ground = groundRef.current(slotId);
    const again = await postBeta<{ preflight: BookingPreflight | null }>("/api/beta/bookings", {
      type: "preflight",
      subject,
      slotId,
    });
    if (!wanted() || !again.ok) return;
    setJudgedAt(ground);
    setPreflight(again.data.preflight);
  }

  /** Starts a question, and answers whether it is still the last one asked. */
  function asking(): () => boolean {
    const asked = askedRef.current + 1;
    askedRef.current = asked;
    return () => askedRef.current === asked;
  }

  /** The gate, run the moment 확인 lands: a designer comparing six windows is not asking six questions of the server. */
  async function pickSlot(slotId: number) {
    setChosen(slotId);
    setPreflight(null);
    setChecking(true);
    const wanted = asking();
    const data = await sendSaved({ type: "preflight", subject, slotId }, wanted);
    if (!wanted()) return;
    setChecking(false);
    if (data?.preflight) setPreflight(data.preflight);
  }

  /** One booking or cancellation at a time, shut at the press and not once the save before it is over. */
  async function once(work: () => Promise<void>) {
    if (committingRef.current) return;
    committingRef.current = true;
    setCommitting(true);
    try {
      await work();
    } finally {
      committingRef.current = false;
      setCommitting(false);
    }
  }

  async function book() {
    if (chosen === null) return;
    const hold = preflight?.hold ?? null;
    const shownMinutes = hold?.kind === "minutes" ? hold.reservation.reservedMinutes : null;
    const data = await sendSaved(
      { type: "book", subject, slotId: chosen, shownMinutes },
      asking(),
      judgedAt,
    );
    // The fresh verdict either way. A commit that lost a race leaves the
    // refusal on screen with the minutes that now hold rather than the ones the
    // designer read a moment ago.
    if (data?.preflight) setPreflight(data.preflight);
    if (data) onChanged();
  }

  async function cancel() {
    if (!booking) return;
    // Saved first like the rest and never stopped by it: giving a window back
    // reads no value of the step.
    await onBeforeSend();
    const data = await send({ type: "cancel", bookingId: booking.id });
    if (!data) return;
    setChosen(null);
    setPreflight(null);
    onChanged();
  }

  if (booking) {
    /**
     * What this panel says the booking is in, which is the same rule the
     * picker's rows and the line before the press are named by.
     *
     * The list it reads holds the held window itself, so the lookup cannot
     * miss and there is nothing for a null to fall back to. A fallback here
     * would be a spelling of this line that the ladder does not own, which is
     * what F14 and F19 each cost.
     */
    const bookedInto = chosenSlotLabel(
      [booking.window.slot, ...booking.window.alongside],
      booking.window.slot.id,
      t,
      lang,
    );
    return (
      <div className="flow-card book-card" data-booked="true">
        {/* The head holds the heading alone. `.flow-card-head` spreads its
            children with space-between, so a fact beside the heading lands at
            the opposite edge of a card as wide as the form: measured at about
            1300px of white between the heading and the minutes it described.
            Both facts sit in the list below, where the second one already was. */}
        <div className="flow-card-head">
          <h2 className="tagline">{t("betaBookSlotHeading")}</h2>
        </div>
        <dl className="slot-facts">
          {/* First, above the window, because it is the fact that decided
              whether this window had room for the request at all. A reader
              checking a standing promise is checking what was promised, and the
              kind is half of it. */}
          {exposureKind === null ? null : (
            <>
              <dt>{t("betaBookExposureKind")}</dt>
              <dd>{t(EXPOSURE_KIND_RULES[exposureKind].labelKey)}</dd>
            </>
          )}
          <dt>{t("betaBookBookedInto")}</dt>
          {/* The window's own words, whole, exactly as the line above the press
              reads them. This row used to spell `[공정] · [날짜]` itself, which
              is one fact short of what tells a day's two windows apart and was
              F19. */}
          <dd>{bookedInto}</dd>
          {/* Directly under the run it is in now, because the pair is the whole
              fact: this is the day you have, and that is the day it came out of.
              Not "the day you chose": 0027 keeps only the last move, so after a
              second deferral this is the run the lab moved it out of rather than
              the one the designer originally picked. */}
          {booking.deferredFrom === null ? null : (
            <>
              <dt>{t("betaBookDeferredFrom")}</dt>
              <dd>{booking.deferredFrom.when}</dd>
            </>
          )}
          {/* Only where there is a figure, which is the operator's holdings
              page's own rule for this row. A date slot rations nothing, so this
              arm used to say `확보한 것 · 그 날 공정에 포함` instead, and the
              owner asked for that phrase gone. What it said is what the row
              above already says: the booking is in that day's run, and naming
              it a second time as something 확보한 was the panel promising on a
              slot that rations nothing to promise. A zero is the one thing this
              must never print, which is why the arm is a row and not a
              figure. */}
          {booking.reservedMinutes === null ? null : (
            <>
              <dt>{t("betaBookEstimate")}</dt>
              <dd>{withUnit(String(booking.reservedMinutes), t("betaSlotsMinutes"))}</dd>
            </>
          )}
        </dl>
        {/* A BOX AND NO LONGER FINE PRINT, WHICH IS D115 AND REACHES BOTH OF
            THESE. Each of them is news about a promise somebody else changed
            while the designer was not looking, and both were `.step-sum`, the
            same 12px muted sentence as the boilerplate underneath saying that
            values stay editable. Driven at 1440 and looked at: the card read as
            a booking with nothing wrong, and the heaviest thing on it was the
            red 예약 취소, so a delay the lab caused arrived with cancelling as
            the loudest answer to it.

            The box is the shape this surface gives "there is something to
            read", and it is what separates these two sentences from a
            paragraph of standing policy. No modifier, which is the grade: the
            booking is not refused, nothing is unfinished, and the reader did
            not press anything, so this is a fact about the record rather than
            any of the three the hues name. `.notice-done` next to it in
            design-system.css is for the other case, an answer to a press. */}
        {booking.slotClosed ? <p className="notice">{t("betaBookClosedButHeld")}</p> : null}
        {booking.deferredFrom === null ? null : (
          <p className="notice">
            {t(booking.reservedMinutes === null ? "betaBookDeferredNoteDay" : "betaBookDeferredNote")}
          </p>
        )}
        {/* WHAT THE RESERVATION NO LONGER COVERS, WHERE THE DESIGNER WHO MOVED
            IT WILL SEE IT. This panel used to say `예약하면 이 스텝의 값은
            고정됩니다`, which was a true description of a form nobody could
            type into. The form is open now, so the sentence under the facts
            says what a booking does and does not promise, and the box below it
            appears only when an edit has actually outgrown the minutes.

            Below the two 'something happened while you were not looking'
            sentences and above the cancel, because cancelling is one of the two
            remedies and the other one is not this page's to offer. Only the
            facility moves a reservation. */}
        {/* The sentence follows the row. `betaBookEditableHold` says `위의 예상
            노광 시간은`, and on a date slot the arm above printed nothing for it
            to point at, so the same figure that decides whether the row is
            drawn decides which sentence is read. */}
        <p className="step-sum">
          {t(booking.reservedMinutes === null ? "betaBookEditableNoHold" : "betaBookEditableHold")}
        </p>
        {booking.warnings.map((warning) => (
          <BookingWarningBox key={warning.kind} warning={warning} t={t} />
        ))}
        {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        <div className="record-actions">
          {/* Danger in the label rather than the fill. It is the only
              destructive control on this panel and it takes a guarantee away,
              so it reads as the same shape as the panel's other controls and
              only its colour says what it does. */}
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "danger" })}
            disabled={busy}
            onClick={() => void once(cancel)}
          >
            {t(busy ? "betaBookCancelling" : "betaBookCancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flow-card book-card" data-unslotted={isCommission}>
      <div className="flow-card-head">
        <h2 className="tagline">{t("betaBookHeading")}</h2>
      </div>

      {/* THE WARNING. An unbooked commission is a promise with no window, and
          the owner asked for it to be said out loud rather than left to a
          designer to notice: `슬롯 지정이 안되어있으면 경고 문구를 명시적으로
          보이게 표시해줘야겠지`.

          It is the surface's existing notice box in the warning colour, not a
          filled pill and not a line of fine print. A box says there is
          something to read, which there is. The warning hue rather than the
          danger hue because this is an unfinished plan and not a refusal, and
          spending the refusal colour on "you have not done this yet" would
          leave a real refusal nothing louder to be. action-weight.ts already
          says danger is never carried in a fill; a warning is not even danger.

          It is derived from `booking === null` on every load, so it comes back
          by itself when a booking is cancelled and it survives a reload. There
          is no toast and nothing to dismiss.

          CHOOSING A WINDOW CHANGES THE SENTENCE AND NOT THE COLOUR. The box
          used to go on saying no slot was named, directly over the line naming
          one. Nothing is promised until the booking lands, so it stays a
          warning and says that instead. */}
      {isCommission ? (
        <p className="notice notice-warn">
          {t(chosenLabel === null ? "betaBookUnslottedWarning" : "betaBookChosenNotBooked")}
        </p>
      ) : null}
      <p className="step-sum">{t(isCommission ? "betaBookCommissionIntro" : "betaBookIntro")}</p>

      {/* ON THE SCREEN WHERE A WINDOW IS CHOSEN, which is the one place a
          designer is making the decision the kind governs. A loading holds four
          seats and only two of them take an aligned exposure, so what a reader
          picking a window has to know about their own request is which of the
          two it is. Above the cards rather than on each of them: it is a fact
          about the request and repeating it per window would read as a property
          of the windows. */}
      {/* D109'S SECOND SITE, AND THE SAME DECISION. The row found this drawn in
          the `dl.slot-facts` the window cards right below it use for their own
          남은 시간 and 빔 전류, so a fact about the request wore the garment the
          windows wear and read as a property of them. The position was already
          right, once above the cards rather than on each of them, for the reason
          the comment above gives. `.facts-inline` is the garment for a labelled
          fact that belongs to the sentence over it rather than to a record. */}
      {exposureKind === null ? null : (
        <dl className="facts-inline">
          <div>
            <dt>{t("betaBookExposureKind")}</dt>
            <dd>{t(EXPOSURE_KIND_RULES[exposureKind].labelKey)}</dd>
          </div>
        </dl>
      )}

      {offered.length === 0 ? (
        <p className="notice">
          {t(isCommission ? "betaBookUnslottedNoneOpen" : "betaBookNoSlotsForStep")}
        </p>
      ) : (
        <>
          {/* A commission holding a choice has read this in its box above. */}
          {chosenLabel !== null && isCommission ? null : (
            <p className="step-sum">
              {t(chosenLabel === null ? "betaBookNoSlotChosenYet" : "betaBookChosenNotBooked")}
            </p>
          )}
          {chosenLabel === null ? null : (
            <dl className="slot-facts slot-chosen-facts">
              <dt>{t("betaBookSlotChosen")}</dt>
              {/* The row's own words, whole. This line used to spell its own
                  `[공정] · [날짜] · [담당자]`, and F14 measured it printing
                  `e-beam 노광 · 2026-12-08 · 담당자 없음` for either of two
                  windows the picker had just separated by their current. The
                  one fact it says that the rows do not is the machine, which
                  slot-pick-naming.ts argues and this panel does not decide. */}
              <dd>{chosenLabel}</dd>
            </dl>
          )}
          <div className="record-actions">
            {/* Not gated on `checking`: closing the dialog returns focus here,
                and 확인 is what starts the preflight, so a control gated on it
                would be disabled at the instant focus came back. A second slot
                can be picked mid-preflight, and askedRef is what drops the
                first one's answer. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-haspopup="dialog"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (busy) return;
                setPicking(true);
              }}
            >
              {t(chosenLabel === null ? "betaBookPickOpen" : "betaBookPickAgain")}
            </button>
          </div>
          <SlotPickerDialog
            open={picking}
            slots={offered}
            seatAsk={seatAsk}
            chosenId={chosen}
            onConfirm={(slotId) => void pickSlot(slotId)}
            onClose={() => setPicking(false)}
          />
        </>
      )}

      {checking ? <p className="step-sum">{t("betaBookChecking")}</p> : null}
      {answered && !standing ? <p className="notice">{t("betaBookValuesChanged")}</p> : null}
      {(standing ? unsaved : []).map((step) => (
        <div key={step.id} className="notice notice-error book-block">
          <p>{t(UNSAVED_KEYS[step.why])}</p>
          <p className="book-figures">
            {t("betaFlowStepWord")} {step.position}
            {FACT_SEPARATOR}
            {t(STEP_REGISTRY[step.stepType].label)}
          </p>
        </div>
      ))}
      {standing && preflight ? (
        <Verdict
          preflight={preflight}
          t={t}
          lang={lang}
          busy={busy}
          fixOf={fixOf}
          onFix={onFix}
          exposurePosition={exposurePosition}
          /* The commit sits inside the verdict, directly under the line that
             clears it and above the figures that support it. Measured at 1440
             with it after the figures: a designer read `조건을 모두
             만족합니다.` and the one control they wanted was below the fold. */
          commit={
            isClear(preflight) ? (
              <div className="record-actions">
                <button
                  type="button"
                  className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                  disabled={busy}
                  onClick={() => void once(book)}
                >
                  {t(busy ? "betaBookCommitting" : "betaBookCommit")}
                </button>
              </div>
            ) : null
          }
        />
      ) : null}
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </div>
  );
}

/**
 * The verdict: the answer, then the one action it permits, then the figures
 * behind it.
 *
 * That order is the point. The figures are evidence for the answer rather than
 * a step on the way to it, so putting the commit after them pushed the one
 * control a cleared designer wants below the fold.
 *
 * A failed rule is shown beside both of its numbers, because the slot's bound
 * and the analyzer's measurement are what a designer compares to know what to
 * change. The passing rules are not listed: a reader whose layout is fine does
 * not need four green lines, and the one sentence saying every rule passed is
 * the whole fact.
 *
 * THE FIGURES ARE THE MINUTES HOLD'S AND NOBODY ELSE'S. A date slot clears with
 * nothing to show: there is no estimate, because nothing measured it, and no
 * remaining time, because the slot rations none. So the verdict there is the
 * cleared line and the commit, which is the whole truth about it. The union is
 * what makes that the shape of the code rather than a run of null checks.
 */
export function Verdict({
  preflight,
  t,
  lang,
  busy,
  fixOf,
  onFix,
  exposurePosition,
  commit,
}: {
  preflight: BookingPreflight;
  t: (key: DictKey) => string;
  lang: Lang;
  busy: boolean;
  fixOf: (block: BookingBlock) => BookingWayOn | null;
  onFix: (fix: BookingFix) => void;
  exposurePosition: number | null;
  commit: ReactNode;
}) {
  const { hold, coveredSteps, blocks, warnings } = preflight;

  return (
    <>
      {/* A pass is a line and a refusal is a box, so the two differ in shape
          and not only in hue. They were the same grey bar in the same place
          with only the text colour between them, which put the whole answer
          this panel exists to give into a colour: a reader who cannot separate
          red from grey read the same screen either way. There is also nothing
          to box here. A refusal has to hold a rule and its numbers; a pass is
          one sentence, and a box around it says there is more to read.

          A warning silences it, and not because a warning is nearly a refusal.
          `조건을 모두 만족합니다.` is a claim about the rules, and a layout that
          breaks one does not satisfy them: printing both sentences would be the
          panel contradicting itself in two colours. While nothing refuses it the
          booking still goes through, which the warning's own sentence says. */}
      {isClear(preflight) && warnings.length === 0 ? (
        <p className="book-ok">{t("betaBookClear")}</p>
      ) : null}
      {blocks.map((block) => (
        <Block
          key={block.kind}
          block={block}
          fix={fixOf(block)}
          busy={busy}
          onFix={onFix}
          exposurePosition={exposurePosition}
          t={t}
        />
      ))}

      {/* BETWEEN THE ANSWER AND THE BUTTON, on purpose. The one thing this box
          must not read as is the refusal it replaced, and a designer who sees
          the old red block with a live 예약 button under it will read the page as
          broken. Two things separate them. The hue is `--color-status-warn`, the
          surface's existing third notice, whose own rule in design-system.css
          argues that spending the refusal colour on something that has not been
          refused leaves a real refusal nothing louder to be. And the box sits
          directly above a control that works, which is the half no colour can
          say.

          The box shape is the refusal's, which is the point rather than a
          saving: `.book-block` and `.book-rules` are what a designer already
          reads a rule and its two numbers in. `지금 안받아주는 이유를 띄워주는
          것처럼.`

          THE SENTENCE THAT SAYS IT IS ACCEPTED ANYWAY IS DRAWN WITH THE BUTTON
          AND NEVER WITHOUT IT. A warning can stand beside a refusal, which is a
          different fact about the same pairing, and then there is no button and
          the sentence would be promising a booking the block above refuses. */}
      {warnings.map((warning) => (
        <BookingWarningBox key={warning.kind} warning={warning} t={t}>
          {isClear(preflight) ? ` ${t("betaBookWarnAcceptedAnyway")}` : null}
        </BookingWarningBox>
      ))}

      {commit}

      {hold?.kind === "minutes" ? (
        <dl className="slot-facts">
          {/* First, because "one booking, three steps" is the fact a designer
              has to believe before any of the figures below mean what they say.
              Only shown when it is more than one: a standalone step saying it
              covers one step is a line that tells nobody anything. */}
          {coveredSteps > 1 ? (
            <>
              <dt>{t("betaBookCovers")}</dt>
              <dd>{unbroken(countPhrase(coveredSteps, "betaBookSteps", lang))}</dd>
            </>
          ) : null}

          <dt>{t("betaBookEstimate")}</dt>
          <dd>
            {withUnit(String(hold.reservation.reservedMinutes), t("betaSlotsMinutes"))}
            {FACT_SEPARATOR}
            <span className="step-sum">{t("betaBookEstimateBand")}</span>
          </dd>

          <dt>{t("betaBookRemaining")}</dt>
          <dd>{withUnit(String(hold.remainingMinutes), t("betaSlotsMinutes"))}</dd>

          {/* The measured figures, which are the reason to trust the minutes
              above. They are here rather than hidden because the one failure
              this surface must never have is an estimate built from a typed
              number, and an area in square millimetres beside a layer count is
              what lets a designer notice it instantly. */}
          <dt>{t("betaBookAreaMeasured")}</dt>
          <dd>{squareMillimetres(hold.reservation.patternAreaUm2)}</dd>

          <dt>{t("betaBookLayers")}</dt>
          <dd>{hold.reservation.patternLayerCount}</dd>

          {/* D130. THE TWO ABOVE STOPPED BEING ENOUGH AND THIS ROW IS WHY THEY
              ARE AGAIN. Measured: two chips off one layout both read 7.400 mm²
              and 2 layers here, and the window gave one of them 92 minutes and
              the other 1442. The doses were the whole of the difference, they
              were on the step's own card eight lines up this very page, and the
              verdict could not say them. `betaBookCommissionIntro` has promised
              `측정 면적과 노광량으로 계산합니다` the whole time, so the panel was
              naming an input it then withheld.

              Last of the three, because the order is the one a reader checks
              in: the minutes, then what the window has left, then the figures
              the minutes came off the file and the step. */}
          <dt>{t("betaBookDose")}</dt>
          <dd>{doseRun(hold.reservation.dosesUcCm2)}</dd>
        </dl>
      ) : null}
    </>
  );
}

function Block({
  block,
  fix,
  busy,
  onFix,
  exposurePosition,
  t,
}: {
  block: BookingBlock;
  /** The one place this refusal is put right or why it cannot be from here, or null where there is no single one. */
  fix: BookingWayOn | null;
  busy: boolean;
  onFix: (fix: BookingFix) => void;
  exposurePosition: number | null;
  t: (key: DictKey) => string;
}) {
  const deadEnd = fix !== null && isDeadEnd(fix) ? fix : null;
  const noPrep = fix?.kind === "add_prep" || deadEnd !== null;
  return (
    <div className="notice notice-error book-block">
      <p>{t(noPrep ? "betaBookBlockThicknessNoPrep" : BOOKING_BLOCK_KEYS[block.kind])}</p>
      {deadEnd === null ? null : <p>{t(BOOKING_DEAD_END_KEYS[deadEnd.kind])}</p>}
      {block.kind === "over_capacity" ? (
        <p className="book-figures">
          {t("betaBookNeeds")} {withUnit(String(block.reservedMinutes), t("betaSlotsMinutes"))}
          {FACT_SEPARATOR}
          {t("betaBookRemaining")} {withUnit(String(block.remainingMinutes), t("betaSlotsMinutes"))}
        </p>
      ) : null}
      {block.kind === "dose_missing" ? (
        <p className="book-figures">
          {/* Where the exposure is now. The block's own number is where it was when the slot was judged. */}
          {t("betaFlowStepWord")} {exposurePosition ?? block.position}
        </p>
      ) : null}
      {/* Which ceiling, then the pair behind it. `kind` names the exposure kind
          because that is the ceiling this request is against and the other kind
          still fits; `every` names the whole window, because naming a kind there
          would read as a window with room for the other one. */}
      {block.kind === "loading_full" ? (
        <p className="book-figures">
          {t(
            block.bound === "kind"
              ? EXPOSURE_KIND_RULES[block.exposureKind].labelKey
              : "betaBookSeatsAll",
          )}
          {FACT_SEPARATOR}
          {t("betaBookSeats")} {block.seats}
          {FACT_SEPARATOR}
          {t("betaBookSeatsTaken")} {block.taken}
        </p>
      ) : null}
      {block.kind === "thickness_apart" ? (
        <p className="book-figures">{thicknessFacts(block, t)}</p>
      ) : null}
      {block.kind === "step_type_mismatch" ? (
        <p className="book-figures">
          {t("betaBookRequired")} {block.slotTakes}
          {FACT_SEPARATOR}
          {t("betaBookMeasured")} {block.stepIs}
        </p>
      ) : null}
      {fix === null || isDeadEnd(fix) ? null : (
        <div className="record-actions">
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
            disabled={busy}
            onClick={() => onFix(fix)}
          >
            {t(BOOKING_FIX_KEYS[fix.kind])}
          </button>
        </div>
      )}
    </div>
  );
}
