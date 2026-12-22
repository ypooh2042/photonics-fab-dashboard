"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { useRouter } from "next/navigation";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import type { CompletionReview } from "@/lib/beta/completion-review";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { asksToClose, frontierAfterPress, progressOf } from "@/lib/beta/flow-progress";
import { STEP_REGISTRY, type StepType } from "@/lib/beta/step-registry";
import { slotNote, type SlotNote, type StepStanding } from "@/lib/beta/step-commission";
import type { DictKey } from "@/lib/i18n";
import FlowCompletionDialog from "./FlowCompletionDialog";

/**
 * One flow's progress, drawn as a spine on the listing row, where every
 * vertebra is also the control that moves it.
 *
 * 맨 첫 페이지에 각 공정별로 현재 진행도를 척추로 보여주는 형식이면 좋을 것
 * 같음. 각 사용자가 알아서 진행도 업데이트하면 됨. So this is the only writer of
 * a flow's progress and the designer is the only caller. Nothing here derives
 * anything: a booked step is not a done step and a filled-in parameter is not a
 * done step, and a spine that guessed either would be telling a designer where
 * they are from evidence they did not give it.
 *
 * THE SEGMENT IS THE CONTROL, which is what keeps this to one row of one
 * listing. The alternative was a 다음 스텝 완료 button per row, which can only
 * ever move the marker one way and leaves a designer who pressed it by mistake
 * with nowhere to go but the editor. One dot still moves the marker both ways:
 * pressing the step the flow is at retreats the frontier by one, pressing a dot
 * behind it rewinds to there, and pressing one ahead of it fills everything up
 * to it. 뒤에 단계를 클릭하면 아래 단계들은 자동으로 채워져야 함, which is the
 * same sentence read forwards and backwards, because a fab flow is linear and
 * no dot of it can be true on its own.
 *
 * A CHAIN OF DOTS RATHER THAN A ROW OF PILLS, which is the owner's shape:
 * `....--○--○--...` 형태 척추 그래프인데, 완료된 항목들엔 초록색으로 되고,
 * 아직 안된것은 회색이고. The pills before it were twenty featureless
 * rectangles and said nothing about which step was which, so the measure was
 * legible and its content was not.
 *
 * WHICH STEP A DOT IS COMES FROM POINTING AT IT, and that is the whole of why
 * the stretch exists: 저 동그라미 하나에 커서를 올려놓으면 그 부분 동그라미
 * 근처만 늘어나는 애니메이션 되면서 stepN. [공정이름] 이렇게 뜨게 하는거지.
 * 이러면 step 수가 엄청 많아도 하나하나 쉽게 볼 수 있을 것 같아. A flow runs to
 * forty-four steps, so no label can be drawn per dot; one label at a time, with
 * the dot under the pointer swollen to say which one it is about, is how a
 * forty-four step flow is read one step at a time.
 *
 * THE LABEL IS STATE HERE AND NOT CSS, for one measured reason. The chain
 * scrolls inside its own strip at narrow widths, and `overflow-x: auto` clips
 * both axes, so a label drawn inside the strip by a `:hover` rule is cut off by
 * the thing that makes the chain fit. Held as state it renders outside the
 * strip, where nothing clips it. `onFocus` sits beside `onMouseEnter` because a
 * tooltip that only answers a pointer is invisible to the keyboard and to
 * `drive reach`.
 *
 * A dot carries no text, so `drive buttons` prints it as an empty label; its
 * accessible name is the chip, the step's position, what kind of step it is,
 * and what pressing it will do, which is what `drive reach` and `drive click`
 * match on. The chip is in there because a listing of a year's chips puts up to
 * forty-four dots per chip on one page and position-plus-type repeats across
 * them. It narrows the collision rather than closing it: `chips` has no unique
 * constraint on `name`, so two chips called the same thing still collide.
 */

export interface SpineStep {
  readonly id: number;
  readonly position: number;
  readonly stepType: StepType;
  readonly done: boolean;
  readonly standing: StepStanding;
}

/**
 * What a step says past its own name, as the two pieces the line is made of.
 *
 * TWO CHANNELS FOR TWO AXES, which is the one design decision in this
 * component's half of unit 93. Done-ness is the dot's fill and whose step it is
 * is the segment's ground, so a commissioned step still reads done or not done
 * and the measure keeps one meaning. A third dot colour would have made the
 * chain answer two questions in one channel.
 *
 * 의뢰 공정 is in the accessible name and not in the visible line, because the
 * visible line already has the tint saying it and the line is the one thing on
 * this row that can wrap. A reader with no colour gets the word.
 *
 * TWO PIECES AND NOT ONE JOINED STRING, which is unit 147. The slot phrase is
 * drawn in the warning hue when it is a gap and the head never is, so the line
 * needs the pieces apart in order to put a span round one of them. Both of this
 * function's readers take the same pair: the peek joins them as elements and
 * every accessible name joins them as text, and neither assembles a string the
 * other cannot see.
 */
interface SpineLine {
  readonly head: string;
  readonly note: SlotNote | null;
}

function spineLine(step: SpineStep, t: (key: DictKey) => string): SpineLine {
  return {
    head: `step${step.position}. ${t(STEP_REGISTRY[step.stepType].label)}`,
    note: slotNote(step.standing.slot, t),
  };
}

/** The line as one string, which is what an accessible name takes: it has no colour to carry the grade. */
function spineText(line: SpineLine): string {
  return line.note === null ? line.head : `${line.head} · ${line.note.text}`;
}

/**
 * What pressing this dot will do, as the action half of its accessible name.
 *
 * Here and not in flow-progress.ts, which is pure domain and names no
 * dictionary key. The three answers are the three things a press can mean on a
 * linear flow.
 */
function pressKey(position: number, doneThrough: number): DictKey {
  if (position > doneThrough) return "betaChipsFillThrough";
  return position === doneThrough ? "betaChipsClearStep" : "betaChipsClearAfter";
}

export default function ChipSpine({
  chipId,
  steps,
  chipClosed,
  rowName,
  review,
}: {
  readonly chipId: number;
  readonly steps: readonly SpineStep[];
  /**
   * Whether the designer has already declared this flow finished, which is the
   * one thing the press needs to know past the marks themselves.
   *
   * 이미 완료 처리된 공정에서는 다시 뜨면 안 된다. The question is asked by the
   * press that fills the spine, so this is what stops it being asked a second
   * time by a press that fills a spine which is already closed over. It cannot
   * be derived from the marks: a full spine is exactly the state both answers
   * share.
   */
  readonly chipClosed: boolean;
  /**
   * What this row is called, which is the chip's own name until two chips share
   * one.
   *
   * D33. Every vertebra here is an icon whose accessible name is the only name
   * it has, so two chips called `run A3` running the same steps gave each
   * position two identical names, and a nineteen-step pair gave the page
   * nineteen collisions. The page builds it, because which rows collide is a
   * fact about the list; ChipRowControls.tsx says why it is not the stored name.
   */
  readonly rowName: string;
  /** What the closing popup asks, from the last dot or from 완료 처리. */
  readonly review: CompletionReview;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  /**
   * What the pointer is on and what the keyboard is on, kept apart.
   *
   * One slot could not hold both, and the CSS never thought it could: it swells
   * on `:hover` or `:focus-visible` independently, so a reader with a hand on
   * each can name two dots at once. Held as one value, leaving the hovered dot
   * cleared the label while the focused dot was still swollen and still asking
   * to be named. The pointer wins when both are set, because it is the one that
   * just moved.
   */
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  /**
   * Whether the question is up, which is state and not a derivation.
   *
   * 척추를 끝까지 채우면 ... 묻는 팝업 띄우기 is a thing that happens at a
   * moment, and the moment is the press. A dialog opened from a render
   * condition would reopen on every load of a listing whose flows are finished,
   * and would reopen on the one a designer had just taken a closing back from,
   * which is the case the owner named: 되돌린 뒤에 또 떠서는 안 된다. Held here,
   * the deferral needs nothing stored at all, because a press is the only thing
   * that can set it: the one that fills the chain, or 완료 처리 under it.
   */
  const [asking, setAsking] = useState(false);

  /**
   * Where the flow is, derived on every render from the marks themselves rather
   * than stored beside them, so it cannot disagree with them. A flow with every
   * step marked is at no step, which is the honest answer: there is nothing to
   * be at.
   */
  const progress = progressOf(steps);
  const peeked = hovered ?? focused;
  const peek = steps.find((step) => step.id === peeked) ?? null;
  /**
   * What the line under the chain says with nothing pointed at.
   *
   * The line is already there on every row and `min-height: 1lh` already holds
   * it open blank, so naming the step the flow is at costs no height at all,
   * and naming a step is what this line is for.
   *
   * IT IS ALSO WHERE `현재 step이면 ... 슬롯 예약됨` LANDS, and that is the whole
   * of why no tooltip was built. The owner asked for the date on hover and for
   * the sentence on the current step, and this one line answers both: it says
   * the current step at rest, it says whichever step is pointed at or focused,
   * and spineLabel puts the booking on either. A tooltip would have been the
   * surface's first, unreachable on a phone, and a second disclosure grammar
   * beside LayoutRulesDisclosure's button-and-aria-expanded.
   *
   * A CLOSED FLOW SAYS 칩 제작 완료 HERE, which is unit 326: `완전 끝난 애들은
   * 진행바 아래에 "칩 제작 완료" 문구 뜨도록`. Completely finished is closed
   * (`chipClosed`, 공정 최종 완료), not merely every dot marked. The words left
   * the facts run when they came here, so the row says the closing once.
   * Pointing at a dot still names that step.
   *
   * A FLOW MARKED TO THE END AND NOT CLOSED SAYS 완료 보류됨, which is unit 342:
   * `지금은 아니다 누르면 그냥 마지막 스텝까지 색칠된 채로 끝나버리잖아. 이거
   * 아래에 "완료 보류됨" 문구 색깔 줘서 뜨게 하고, 그 오른쪽에 "완료 처리" 버튼
   * 조그맣게`. The line was blank there, so a row waiting to be closed looked
   * like one that was done. Read from the marks and the closing, so a flow
   * whose closing was taken back says it too, and nothing remembers the answer.
   */
  const restingLine = progress.stance.at === "step" ? spineLine(progress.stance.step, t) : null;
  const made = chipClosed ? t("betaChipsChipMade") : null;
  const held = asksToClose(progress.doneThrough, progress.total, chipClosed)
    ? t("betaChipsCloseHeld")
    : null;
  const resting = made ?? held ?? (restingLine === null ? "" : spineText(restingLine));
  const peekLine = peek === null ? restingLine : spineLine(peek, t);

  async function press(step: SpineStep) {
    setBusy(true);
    setFailure(null);

    const doneThrough = frontierAfterPress(step.position, progress.doneThrough);
    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "set_flow_progress",
      chipId,
      doneThrough,
    });

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    /**
     * 척추를 끝까지 채우면 ... 묻는 팝업 띄우기, and this line is where "끝까지
     * 채우면" is read.
     *
     * AFTER THE WRITE LANDED AND NOT BEFORE IT. The marks have to be on disk
     * before the question is worth asking, because the command the answer sends
     * is refused over a spine that is not full and the designer would be shown
     * a question whose only answer is an error.
     *
     * `doneThrough` AND NOT THE RENDERED FRONTIER, which is still the old one
     * here: this component's `steps` come from the server and arrive on the
     * render that `router.refresh()` below causes. The number the press sent is
     * what the press did.
     *
     * `asksToClose` AND NOT THE COMPARISON WRITTEN OUT HERE, because the rule
     * is a statement about a flow and this file is a drawing of one.
     * flow-progress.ts is where the other two readings of these numbers live
     * and where the empty-flow case is handled; a copy of the predicate in JSX
     * is a copy nothing tests.
     *
     * Pressing the last dot of a closed flow retreats the frontier and reopens
     * the flow, so the next press of it fills the spine and is asked about
     * again. That is right: a designer refilling a spine they had emptied is
     * not the site asking twice about one closing.
     */
    if (asksToClose(doneThrough, steps.length, chipClosed)) setAsking(true);
    router.refresh();
  }

  return (
    <>
      {/* The resting line is in the group's own name as well as under the
          chain, so a screen reader hears where the flow is on entering the
          group rather than having to find the ringed dot. */}
      <div
        className="step-spine"
        role="group"
        aria-label={`${rowName} · ${t("betaChipsProgress")} · ${resting}`}
      >
        {/* The pointer's slot is cleared here as well as on each dot. A press
            disables all of them for the round trip, and a disabled control does
            not dispatch the leave event in every browser, which strands the
            label on a step the pointer has left. */}
        <div className="spine-track" onMouseLeave={() => setHovered(null)}>
          {steps.map((step) => {
            // Read off the frontier rather than off this step's own mark, which
            // is the booleans becoming one position in the drawing as well as
            // in the writing.
            const done = step.position <= progress.doneThrough;
            const here = progress.stance.at === "step" && progress.stance.step.id === step.id;
            /**
             * The end of the measure, which is the frontier on a flow that has
             * reached it.
             *
             * D37. A finished flow gave no dot the ring, because `progressOf`
             * reports a finished flow as being at no step and that is the right
             * answer to where the designer is. Drawn, it cost the chain the one
             * mark that makes it a chain: eleven identical green dots at an
             * even pitch read as a green dotted rule, and the row beside it
             * with a ring in the middle of it read as a chain. The information
             * disappeared exactly when the flow was complete.
             *
             * THE RING IS THE FRONTIER AND NOT THE CURRENT STEP, which is why
             * this shares `data-current`'s rule rather than taking a colour of
             * its own. On a running flow the frontier is the step nobody has
             * marked; on a finished one it is the last step there is. The
             * spine's two channels are unchanged, and nothing is added to the
             * accessible name: 현재 단계 would be a lie about a flow that is at
             * no step, and the row's own facts already say `11/11 완료`.
             */
            const ended = progress.stance.at === "finished" && step.position === progress.total;
            const note = slotNote(step.standing.slot, t);
            return (
              <button
                key={step.id}
                className="spine-step"
                type="button"
                // NOT `aria-pressed`, which is the one place the frontier
                // would still have been drawn as a set of toggles. A toggle's
                // press flips it, and a dot behind the frontier announces done
                // and is still done after its own press, because pressing it
                // sets the frontier to itself. Measured on the five-chip scene,
                // 17 of 44 dots on one screen were in that state. Done-ness is
                // in the name instead: only a done step is offered a 완료 취소
                // and only an undone one 여기까지 완료.
                data-done={done ? "true" : undefined}
                // The ground, which is the owner's 다른 배경색. On the segment
                // and not on the dot, so it is a band behind a commission's
                // three members rather than a third fill competing with done.
                //
                // `runBy` AND NOT THE SLOT, which is unit 147 keeping this
                // attribute's meaning: it is the 의뢰 공정 band, and a CVD step
                // the designer runs themselves takes no band however the lab's
                // calendar stands. The slot talks in the line below instead.
                data-commissioned={step.standing.runBy === "lab" ? "true" : undefined}
                data-current={here || ended ? "true" : undefined}
                aria-label={[
                  rowName,
                  `${step.position} ${t(STEP_REGISTRY[step.stepType].label)}`,
                  t(pressKey(step.position, progress.doneThrough)),
                  ...(step.standing.runBy === "lab" ? [t("betaChipsCommissioned")] : []),
                  ...(note === null ? [] : [note.text]),
                  ...(here ? [t("betaChipsCurrentStep")] : []),
                ].join(" · ")}
                disabled={busy}
                onClick={() => void press(step)}
                onMouseEnter={() => setHovered(step.id)}
                onMouseLeave={() => setHovered((at) => (at === step.id ? null : at))}
                onFocus={() => setFocused(step.id)}
                onBlur={() => setFocused((at) => (at === step.id ? null : at))}
              >
                <span className="spine-dot" />
              </button>
            );
          })}
        </div>
        {/* The held words and their button stay where they are while a dot is
            pointed at, and the step is named after them: a button that slid
            along the line would move from under a pointer coming down to it
            across the chain. */}
        <div className="spine-foot">
          {held === null ? null : (
            <>
              <p className="spine-peek" aria-hidden="true">
                <span className="fact-warn">{held}</span>
              </p>
              <button
                type="button"
                className={`${actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })} capsule-small`}
                aria-label={`${rowName} · ${t("betaChipsCloseHeldPress")}`}
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => setAsking(true)}
              >
                {t("betaChipsCloseHeldPress")}
              </button>
            </>
          )}
          {/* Hidden from the reading order, because every word of it is already
            said elsewhere: pointed at, by the accessible name of the dot that
            put it there, and at rest by the group's own name. A live line that
            changes under focus would say each step twice. */}
          <p className="spine-peek" aria-hidden="true">
            {/* `step` in English in both languages, deliberately, and the only
              visible string on this surface that does not come from the
              dictionary. It is the owner's own spelling of what he wanted
              here: stepN. [공정이름]. */}
            {/* The ok ink on an inner span, the idiom `.fact-warn` below
              follows, so no second colour class sits on the line itself. */}
            {peek === null && made !== null ? <span className="fact-ok">{made}</span> : null}
            {peekLine?.head}
            {/* THE SLOT PHRASE IS ITS OWN ELEMENT SO THE GRADE CAN BE COLOURED.
              슬롯 미지정 is a thing left to do and 슬롯 예약됨 is not, and the
              owner asked for the difference to carry: 문구 색깔을 다르게 해서
              확실하게 주의문구 느낌나게. `.fact-warn` is the hue the listing's
              facts already spend on exactly this grade. D247 added a third
              phrase, a booking whose window the operator closed, and it takes
              the warning hue with a date in front of it; `SlotNote.warn` is
              where that pairing is argued and this element renders whatever it
              says.

              The separator is inside the span's sibling text rather than in the
              span, so the coloured run is the phrase and not the punctuation
              in front of it.

              This costs the reading order nothing: the line is
              `aria-hidden="true"` and every word of it is in the dot's own
              accessible name as text, where the word does the work the colour
              does here. */}
            {peekLine?.note == null ? null : (
              <>
                {FACT_SEPARATOR}
                <span className={peekLine.note.warn ? "fact-warn" : undefined}>
                  {peekLine.note.labDate === null ? null : <time>{peekLine.note.labDate}</time>}
                  {peekLine.note.tail}
                </span>
              </>
            )}
          </p>
        </div>
      </div>
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      {/* Outside the group, because it is not part of the measure. */}
      <FlowCompletionDialog
        open={asking}
        chipId={chipId}
        subject={rowName}
        review={review}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
