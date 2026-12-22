/**
 * WHO RUNS A STEP, AND WHETHER THE LAB HAS GIVEN IT A DAY YET.
 *
 * `공정 목록 척추 그래프에서 의뢰 공정은 따로 다른 배경색을 주던지 하는 방식으로
 * 명확히 보여주면 좋겠어` and `어느 날짜에 슬롯 할당했는지도 ... 보여지게`. The
 * spine already said how far along a flow is. It could not say which of its
 * steps the designer has to go and do and which the facility owes them, and
 * those are two different kinds of waiting.
 *
 * TWO AXES AND TWO FIELDS, which is the whole of this file and which it used to
 * get wrong. The old shape was one union of `self | unbooked | booked`, where
 * `self` meant both "the designer runs this" and "there is no slot talk here".
 * That folding held only while the one slot kind was the e-beam window, whose
 * intake is a commission: a step with no commission could reach no booking, so
 * the two axes agreed on every row. `CVD랑 다이싱은 직접공정이어도 슬롯지정
 * 가능해야함` is the sentence that breaks it. A CVD step the designer runs
 * themselves is their own work AND is waiting on the lab's deposition day, so
 * it is `runBy: "designer"` with a slot standing of its own, and the old union
 * had no seat for it.
 *
 * `at: "none"` AND `at: "unbooked"` ARE DIFFERENT STATES, which is what the
 * split buys past representability. A cleaning step uses no window the lab ever
 * opens, so `슬롯 미지정` on it would be a warning about something that is not
 * owed. Only a step a slot can cover may be `unbooked`.
 *
 * `unbooked` IS NOT AN ERROR AND NOT A GAP. A designer adds a commission to a
 * flow and then goes looking for a window, so every commission is unbooked for
 * as long as that takes. It is the honest answer and the listing says so in
 * words rather than inventing a day.
 *
 * `withdrawn` IS THE THIRD READING OF THE SLOT AXIS, AND IT IS D247. The
 * operator closes a window and the bookings inside it stand, because 0006 made
 * closing a tombstone precisely so the reference could not break and 0009 says
 * in as many words that a closed slot keeps its bookings. So the day the
 * designer was given is a day the lab has taken back, and for as long as this
 * axis had two values the spine answered `booked` and told them a date the lab
 * no longer offers. Measured at unit 147 and again here: close the LP window a
 * self-run CVD step is booked into and the listing still reads
 * `2026-12-15 CVD 슬롯 예약됨`.
 *
 * IT IS NOT `unbooked` AND THAT IS THE WHOLE REASON IT IS ITS OWN STATE. The
 * two differ in what the reader does next and in what the lab owes. A commission
 * nobody has booked is waiting on a designer who has not picked a window yet; a
 * withdrawn one is waiting on a lab that took a window away, and the booking
 * row, the reserved minutes and the lab's debt are all still there. Folding it
 * into `unbooked` would also drop the date, which is a fact the designer needs
 * in order to ask about it.
 *
 * NAMED HERE RATHER THAN DERIVED AT EACH READER, which is why `closed_at`
 * reaches flows.ts's join rather than the components. A reading taken per reader
 * is a reading each new one can forget, and the slot axis already has two
 * readers on this surface: the band under the chain and every vertebra's
 * accessible name. One name in the union makes the compiler ask `slotNote` the
 * question once.
 *
 * Pure, with no database import, because the spine that renders it is a client
 * component. flows.ts builds these off the joins, and nothing else writes one.
 */

import type { DictKey } from "@/lib/i18n";
import { NBSP, unbroken } from "./fact-run";
import { STEP_TYPE_RULES, type SlotStepType } from "./slot-step-types";
import { SLOT_TIMETABLE_SHAPES, type SlotTimetableKey } from "./slot-timetables";

/**
 * Whether this step is the designer's own work or the facility's.
 *
 * The existence of a commission and nothing else, which is what keeps
 * `data-commissioned` meaning exactly what it meant: the band behind a
 * commission's three members. A designer's own CVD step gets no band however
 * the lab's calendar stands, because the lab running the tool for an afternoon
 * is not the lab owning the step.
 */
export type StepRunBy = "designer" | "lab";

/**
 * The window a booking names, which both readings of a booking carry.
 *
 * ONE STATEMENT FOR THE TWO ARMS, because a withdrawn booking is the same two
 * facts as a standing one read against a window the lab has closed. Spelled
 * twice, the two could drift into saying the day in different units, and the
 * date's own paragraph below would be the thing that got copied.
 */
interface HeldWindow {
  /**
   * The lab's calendar date, as `YYYY-MM-DD`, read straight off the slot's own
   * `on_date`.
   *
   * IT USED TO BE A CONVERSION AND THAT IS WHY THIS COMMENT IS LONGER THAN THE
   * FIELD. An e-beam slot stored a UTC instant, so a session at 00:30 on the
   * 24th was stored as the 23rd, and this field's value had to come from
   * `labDateOfSchedule` rather than from slicing the stored text. Getting that
   * wrong put a designer's booked day one day early on the spine, and only on
   * the lab's late evenings, which is the kind of bug that ships. Unit 148
   * removed the hour from the data model
   * (`전자빔리소그래피는 어차피 날짜 지정만 하고`), so a slot's day is a column
   * and there is no conversion left to get wrong.
   *
   * THE DATE AND NEVER A CLOCK TIME, which is now true of the whole system
   * rather than of this surface. No slot carries an hour at all.
   *
   * IT IS KEPT ON A WITHDRAWN BOOKING, which is D247's own instruction. The day
   * is how a designer says which window they are asking the lab about, and
   * dropping it would leave them a warning with no subject.
   */
  readonly labDate: string;
  readonly slotLabelKey: DictKey;
}

export type SlotStanding =
  /** No window this lab opens covers a step like this one. A clean, a coat, a CMP. */
  | { readonly at: "none" }
  /** A step a slot could cover, which no booking names yet. */
  | { readonly at: "unbooked" }
  /** A step the lab has given a day. */
  | ({ readonly at: "booked" } & HeldWindow)
  /** A step whose booking stands into a window the operator has since closed. */
  | ({ readonly at: "withdrawn" } & HeldWindow);

export interface StepStanding {
  readonly runBy: StepRunBy;
  readonly slot: SlotStanding;
}

/** Shared, because the listing hands one of these to most steps of most chips. */
export const NO_SLOT: SlotStanding = { at: "none" };
export const UNBOOKED: SlotStanding = { at: "unbooked" };

/**
 * What a slot is called, which is the timetable's name when a run put it there
 * and the step type's otherwise.
 *
 * Both oxide runs place a `cvd` slot, so the step type cannot tell a designer
 * whether the lab is depositing LP or PE that day.
 *
 * THE SLOT CARD'S OWN HEADING IS THIS FUNCTION NOW. It used to be a second
 * copy, and the sentence here said so and excused it because the card was
 * another unit's file; D118 moved the card's naming into lib/beta/slot-naming.ts
 * and that file's `slotHeadingKey` calls this one, so the rule has one
 * statement again. It takes the two fields rather than a `Slot` because the
 * spine holds them on a `SlotStanding` and never has a slot row.
 */
export function slotLabelKeyOf(stepType: SlotStepType, placedBy: SlotTimetableKey | null): DictKey {
  return placedBy === null
    ? STEP_TYPE_RULES[stepType].labelKey
    : SLOT_TIMETABLE_SHAPES[placedBy].labelKey;
}

/**
 * One phrase about this step's slot, and whether the reader has to act on it.
 *
 * `[날짜] [슬롯이름] 슬롯 예약됨`, the owner's own shape, composed here from one
 * dictionary key and two values because the dictionary holds no interpolation.
 *
 * ONE NOTE AND NOT AN ARRAY OF STRINGS, WHICH IS WHAT LETS IT BE COLOURED.
 * `슬롯 미지정` is a warning and the booked sentence is not, and the owner asked
 * for the difference to be visible: 문구 색깔을 다르게 해서 확실하게 주의문구
 * 느낌나게. A joined string cannot carry a colour on one of its pieces, so the
 * phrase is handed over whole with its grade beside it. The two renderings the
 * spine needs, a coloured span on screen and a plain word in the accessible
 * name, then come off one value rather than off two string builds that could
 * disagree.
 *
 * THREE PHRASES AND NOT TWO SINCE D247, and the third is the one that carries a
 * date AND the warning grade. That pairing is the whole of what the withdrawn
 * reading has to say: the day is still the subject of the sentence and the lab
 * has stopped standing behind it.
 *
 * Null for a step with no slot talk, which is what keeps every such row exactly
 * as it was.
 */
export interface SlotNote {
  /** The full accessible phrase. The band wraps only its date in <time>. */
  readonly text: string;
  readonly labDate: string | null;
  readonly tail: string;
  /**
   * Whether this step is still waiting on somebody.
   *
   * TRUE FOR `unbooked` AND FOR `withdrawn`, AND IT USED TO SAY ONLY THE FIRST.
   * A booked step is settled, so spending the hue on it would leave an actual
   * gap nothing louder to be, and that is still the rule. A withdrawn booking is
   * the other kind of gap and the one a designer cannot fix by reading more
   * carefully: it carries a date that has been taken back, so the quiet grade
   * would print a day in the same ink as a day the lab is keeping.
   *
   * It does not grade who owes the next move. The spine has one warning hue and
   * two readers, and which of the two gaps a reader is in is what the phrase
   * says; a second hue would make the line answer two questions in one channel,
   * which is the argument ChipSpine.tsx makes about the dot.
   */
  readonly warn: boolean;
}

/**
 * The tail of the withdrawn note.
 *
 * TWO WORDS BESIDE THE BOOKED ARM'S TWO, which is what lets the composition
 * below bind the verdict with `unbroken` while the machine name can wrap.
 * The band reads `2026-12-15 CVD 슬롯 닫힘` where the booked line reads
 * `2026-12-15 CVD 슬롯 예약됨`.
 *
 * NOT `betaBookClosedButHeld`, WHICH THIS HELD FOR ONE REVISION. That key is the
 * repo's own word for the same `closed_at` and `BookingPanel.tsx` prints it on
 * the chip page, so it was the right stand-in while the real key was somebody
 * else's file to add. What made it wrong here was its length: a full sentence
 * cannot be bound, for the reason `slotNote` above gives.
 *
 * NOT `betaChipsUnslotted`, WHICH IS THE ONE SUBSTITUTION THAT WOULD BE A
 * REGRESSION. It is the other gap's phrase, and collapsing the two is the whole
 * thing D247's third state exists to prevent.
 */
const WITHDRAWN_TAIL_KEY: DictKey = "betaChipsSlotWithdrawn";

/**
 * The booked note's three parts, bound so a reader cannot read one as two.
 *
 * SEVEN BREAK OPPORTUNITIES IN ONE FACT, WHICH IS D338. This was composed with
 * plain spaces, and at its longest it is
 * `2026-12-16 LP Oxide 500nm 증착 슬롯 예약됨`: a date, a machine name that is
 * itself three words, and a verdict that is two. The `.spine-peek` band draws
 * it beside the step's own name with a `·` between them, so a break anywhere in
 * the middle reads as the end of a fact and the start of another.
 *
 * NOT `unbroken` ON THE WHOLE, which is the trap D339 measured one surface
 * over. That rewrites every space, so the longest composition becomes one
 * unbreakable token of about 270px against the 236px a record has at 320, and
 * `overflow-wrap: anywhere` then breaks it mid-glyph. `unbroken`'s own stated
 * precondition is that short is not decorative.
 *
 * So the joins are bound and the machine's own name is left breakable. The fact
 * cannot come apart between the date and the machine, or between the machine
 * and the verdict; if it has to break it breaks inside a name, which is what
 * LayoutRecord.tsx recorded as the acceptable direction after `factRun` on a
 * whole run left one syllable starting a line. The verdict takes `unbroken`
 * because `슬롯 예약됨` is five characters and is exactly the short pair that
 * primitive is for.
 *
 * THE WITHDRAWN TAIL IS BOUND TOO, SINCE `betaChipsSlotWithdrawn` LANDED. u195
 * left a whole sentence in `WITHDRAWN_TAIL_KEY` as a placeholder and said
 * `unbroken` goes back on the day a short key arrives. It arrived, so it is
 * back. The joins leave the ISO hyphens breakable, so the band keeps the
 * date together in markup without changing the characters used for search.
 *
 * The reason the placeholder could not carry it is worth keeping, because it is
 * the bound that decides this key's length. `unbroken` on a sentence rewrites
 * every space in it and makes one token wider than a record is at 320, which
 * `overflow-wrap: anywhere` then breaks mid-glyph. That is D339's measured trap.
 * `슬롯 닫힘` is two words beside the booked arm's two, so the bind is affordable.
 */
export function slotNote(slot: SlotStanding, t: (key: DictKey) => string): SlotNote | null {
  switch (slot.at) {
    case "none":
      return null;
    case "unbooked": {
      const text = t("betaChipsUnslotted");
      return { text, labDate: null, tail: text, warn: true };
    }
    case "booked":
    case "withdrawn": {
      const warn = slot.at === "withdrawn";
      const verdict = t(warn ? WITHDRAWN_TAIL_KEY : "betaChipsSlotBooked");
      const tail = `${NBSP}${t(slot.slotLabelKey)}${NBSP}${unbroken(verdict)}`;
      return { text: slot.labDate + tail, labDate: slot.labDate, tail, warn };
    }
  }
}
