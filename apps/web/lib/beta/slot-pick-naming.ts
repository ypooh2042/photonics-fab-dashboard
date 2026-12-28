import type { DictKey, Lang } from "@/lib/i18n";
import { FACT_SEPARATOR, unbroken, withUnit } from "./fact-run";
import type { SeatCensus } from "./loading-seats";
import { displayNameFor, type PersonNames } from "./person-name";
import { formatBeamCurrent, type SlotStepType } from "./slot-step-types";
import { namesItsRun } from "./slot-timetables";
import { nameTail, uniqueNames } from "./unique-names";

/**
 * What one row of the slot picker says, what its control answers to, and what
 * the panel says it chose.
 *
 * ONE LIST FEEDS BOTH, WHICH IS THE WHOLE POINT OF THE MODULE. The dialog used
 * to spell the visible row in its spans and the accessible name at its own call
 * to `uniqueNames`, and the two drifted: the page bridged the process each slot
 * runs, the dialog's type documented it as a fact the dialog renders, and
 * neither the spans nor the name ladder read it. The owner found it from the
 * other end. `CVD 슬롯 예약 시에 PE oxide/LP oxide 슬롯 여부를 확인할 수가
 * 없음.` One person is 담당자 of both oxide furnaces, so an LP row and a PE row
 * of one day agreed character for character in the visible line and in the name
 * alike.
 *
 * AND THE LIST LEAKED AT ONE END, WHICH IS WHAT UNIT 157 CLOSES. The tail
 * `uniqueNames` appends where a group's facts collide was never in the list
 * this module hands back, so it reached the control and not the eye. Measured
 * in the 의뢰 block of `/chips/1`: two e-beam windows of 2026-12-08, one
 * opened by hand and one laid down by the standing run, both printed
 * `2026-12-08 · 담당자 없음` while answering to `· #29` and `· #1`. Unique
 * names and an unreadable page are the same defect this header opens with, seen
 * from the other side, and WCAG 2.5.3 fails on it because the name holds text
 * the row does not show. The rows now draw whatever the ladder reached, which
 * is what `nameTail` in unique-names.ts exists for.
 *
 * AND THE PANEL HELD A THIRD SPELLING, WHICH IS WHAT UNIT 163 CLOSES. The two
 * above are both inside the dialog. BookingPanel.tsx draws one line after the
 * dialog closes, `고른 슬롯`, and wrote that line itself as
 * `t(stepTypeKey) · when · ownerLabel`, so every rung this module reaches
 * stopped at the dialog's edge. F14 measured it in the 의뢰 block of
 * `/chips/1`: picking the 2 nA window of 2026-12-08 and picking the 20 nA
 * window both left that line reading `e-beam 노광 · 2026-12-08 · 담당자 없음`,
 * and `이 슬롯에 예약` is pressed under it. The line a designer commits by was
 * therefore the one surface the whole module had not reached.
 * `chosenSlotLabel` at the foot of this file is that line now.
 *
 * It lives in lib rather than in the dialog for the reason slot-naming.ts gives
 * about the slot card: a component is the one shape of thing this repo's tests
 * do not import, and a naming rule nothing can assert is a rule that drifts
 * again.
 */

/** What this rule needs off a slot. Structural, so lib never imports the view type the dialog owns. */
export interface PickRow {
  readonly id: number;
  /**
   * Which machine's slot this is, which is what decides whether the row has to
   * name its run. The slot's own step type and not the flow step type beside it
   * on the view: slot-coverage.ts is where those two registries are reconciled
   * and it says in as many words that they are deliberately independent.
   */
  readonly slotStepType: SlotStepType;
  /** The process this slot runs, which is the timetable's name where a run placed it. slot-naming.ts resolves it. */
  readonly stepTypeKey: DictKey;
  readonly when: string;
  readonly owner: PersonNames | null;
  /**
   * The current the column is set to, or nothing for a machine that has none.
   *
   * 0043's `CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT
   * NULL))` makes this a biconditional rather than a nullable figure: every
   * e-beam window states one and no CVD or dicing day can acquire one.
   */
  readonly beamCurrentNa: number | null;
  /**
   * What this window's loadings hold, or nothing where nobody said.
   *
   * ONLY THE COUNT, WHICH IS THE HALF THAT DOES NOT MOVE. `taken` is the other
   * half and it changes as other designers commission into the window, so a
   * name built on it would be a different name an hour later and a different
   * name to two readers at once.
   */
  readonly census: Pick<SeatCensus, "loadings"> | null;
}

/** A row of the slots a deferral may move work into. */
export interface DeferralPickRow extends PickRow {
  readonly openedByHand: boolean;
  /** Null for a day that rations no minutes. */
  readonly minutesLeft: number | null;
}

/**
 * Who to ask about this window, or that nobody is named.
 *
 * IT IS NO LONGER EXPORTED, AND THAT IS UNIT 163'S HALF OF THE DRIFT. The panel
 * imported it to spell the one fact of its own line that this file already
 * owned, which left the line two thirds hand-written and read as agreement
 * between the two surfaces. The panel takes the whole line from
 * `chosenSlotLabel` now, so sharing one fact is not something this module has
 * to offer.
 */
function ownerLabel(
  owner: PersonNames | null,
  lang: Lang,
  t: (key: DictKey) => string,
): string {
  return owner === null ? t("betaSlotsOwnerNobody") : displayNameFor(owner, lang);
}

/**
 * The facts one row states, in the order a designer chooses by.
 *
 * THE PROCESS IS FIRST BECAUSE IT IS THE MACHINE. LP oxide and PE oxide are two
 * furnaces laying down two films, so somebody booking a deposition picks the
 * furnace before they pick a day. `목록은 슬롯 날짜 / 담당자만 보이다가` asked
 * for the two that are here already, and it was written about a picker whose
 * rows were each one machine.
 *
 * IT IS A FACT AND NOT A TIEBREAKER, which is the one choice in this file worth
 * arguing. A tiebreaker is climbed only by rows whose facts collide, and the
 * standing runs put LP and PE on different Fridays, so the pair that the owner
 * cannot read apart is usually a pair whose days already differ. The ladder
 * would look at those two names, find them distinct, and never say a word about
 * which furnace either one is. The collision is the rarer case and the question
 * is asked on every row.
 *
 * ABSENT WHERE THE MACHINE CAN ONLY BE ONE THING, because unique-names.ts
 * states the cost: a fact in every name is noise in every name. A dicing picker
 * and an e-beam picker each offer one machine's windows, so a word naming it
 * would stand on every row and separate none of them. Absent from the list and
 * not from the surface: `chosenSlotLabel` puts it back for the panel's one
 * line, where there is no second row for it to be noise against.
 *
 * ASKED OF THE REGISTRY AND NOT OF THE LIST, WHICH IS WHERE THIS WAS WRONG.
 * The first spelling counted the distinct processes among the rows the picker
 * had been handed, which made the answer a property of whatever the operator
 * had open. Verification closed the PE windows through the real route and the
 * nine LP rows left behind dropped the word and went back to
 * `[날짜] · [담당자]`, byte-identical to the rows the owner complained about.
 * `namesItsRun` in slot-timetables.ts asks the lab instead, so a `cvd` picker
 * names its furnace on every list it can ever show, and that file carries the
 * argument plus the dicing distinction the list-level count invented.
 *
 * EACH FACT UNBREAKABLE, WHICH IS fact-run.ts' RULE APPLIED WHERE THE FACT IS
 * MADE. D316 measured `담당자 없음` breaking after `담당자` at 400px, in the
 * 233.8px `dd` the panel draws this list's facts into, so one fact read as two
 * under the press a designer commits by. `rungsOf` below already protected its
 * own pair and this list protected none of its three.
 *
 * WHERE THE RUN MAY BREAK IS NO LONGER THIS LIST'S TO SAY, which is D325. The
 * sentence here used to be that the separator's spaces stay plain, so the run
 * wraps between facts and never inside one. Half of that was never true: a
 * plain space on each side of the mark is two break opportunities, and the one
 * in front of it ends a line on a whole fact and starts the next on a `·`.
 * `FACT_SEPARATOR` is the whole of the answer now and fact-run.ts argues it.
 */
function factsOf(
  slot: PickRow,
  namesProcess: boolean,
  lang: Lang,
  t: (key: DictKey) => string,
): readonly string[] {
  return [
    ...(namesProcess ? [t(slot.stepTypeKey)] : []),
    slot.when,
    ownerLabel(slot.owner, lang, t),
  ].map(unbroken);
}

/**
 * The further facts a colliding row climbs to, in the order the row's own
 * expansion draws them.
 *
 * THERE IS NO E-BEAM ANSWER TO THE FURNACE, WHICH IS THE QUESTION THIS LADDER
 * WAS BUILT AGAINST. `factsOf` above states the process on every CVD row
 * because which furnace a window is is machine identity, and a list holding one
 * of them still has to say which. The e-beam has nothing of that kind.
 * `namesItsRun` is false for it because the lab runs one column, and the
 * registry goes further than that: `SLOT_TIMETABLE_SHAPES.ebeam_window.labelKey`
 * and `STEP_TYPE_RULES.ebeam_litho.labelKey` are the same dictionary key, so a
 * window the standing run placed and a window an operator opened resolve to one
 * name. Whether a run placed it is therefore not a fact about the machine, and
 * naming it would be the dicing mistake slot-timetables.ts records, where
 * counting labels told a designer the lab has two saws. Everything that is left
 * is a condition of the window, and the owner put conditions behind the press:
 * `목록은 슬롯 날짜 / 담당자만 보이다가`. So they are rungs.
 *
 * THE CURRENT FIRST, BECAUSE IT IS THE RUNG THAT IS NEVER BLANK. 0043's
 * biconditional puts a current on every e-beam row, so this list is full from
 * the front, and slot-naming.ts states the cost of getting that wrong: the
 * slice is positional, so a blank at the front spends the first climb on
 * nothing. It is also what a designer picks a column window by, and it carries
 * its own unit, which the minutes below do not.
 *
 * THE LOADINGS SECOND AND THAT IS THE ROW'S OWN ORDER, not a judgement made
 * here. `SlotConditions` draws 빔 전류 and then 로딩 횟수, so each rung quotes
 * the cell the reader will see on pressing the row. Blank where nobody stated a
 * count, which 0025 keeps representable on purpose.
 *
 * WHAT IS NOT A RUNG, AND WHY NONE OF IT IS. The 가용시간 is the one that looks
 * like it belongs: it is on every e-beam row too. The remaining half of it moves
 * as other designers book, so it would name a window differently to two readers,
 * and the total is drawn only as the denominator of 남은 가용시간, so a row head
 * reading `30 분` states a figure the reader has to subtract to use and cannot
 * label itself the way a current and a 로딩 횟수 do. The 칩 크기 is 22 on every
 * window that states a set, because 0043 admits one set on this machine and
 * slot-requirements.ts gives it one square, so it separates nothing. The
 * operator's memo is a paragraph of up to 2000 characters and fact-run.ts says
 * in as many words that its idiom is for a figure and not a sentence. The
 * created_at is on every row and on no surface, which is the fact the reader
 * cannot check that slot-naming.ts refuses the hour for.
 */
function rungsOf(slot: PickRow, t: (key: DictKey) => string): readonly string[] {
  return [
    slot.beamCurrentNa === null ? "" : formatBeamCurrent(slot.beamCurrentNa),
    // The label and the figure as the cell below prints them, unbroken for
    // fact-run.ts's reason: this rung is quoting a pair.
    slot.census === null ? "" : unbroken(`${t("betaSlotsLoadingCount")} ${slot.census.loadings}`),
  ].filter((rung) => rung !== "");
}

/**
 * The rows one picker offers, each with the facts it states and the name its
 * control answers to.
 *
 * THE FACTS SPELL THE NAME EXACTLY, which is how WCAG 2.5.3's "the name
 * contains the visible text" holds by construction rather than by a comment
 * claiming it. It is a guarantee and no longer a coincidence: it used to hold
 * only for the rows `uniqueNames` left alone, and a row that collided carried a
 * rung or an id in its name that was on no part of the page.
 */
export function nameSlotsOfPick<T extends PickRow>(
  slots: readonly T[],
  t: (key: DictKey) => string,
  lang: Lang,
): readonly { readonly slot: T; readonly facts: readonly string[]; readonly name: string }[] {
  // Every row a picker offers runs one machine, which BookingPanel's own filter
  // guarantees, so the first row answers for the list. An empty list names
  // nothing because it draws nothing.
  const namesProcess = slots.length > 0 && namesItsRun(slots[0].slotStepType);
  return uniqueNames(
    slots.map((slot) => ({
      key: slot.id,
      facts: factsOf(slot, namesProcess, lang, t),
      tiebreakers: rungsOf(slot, t),
      slot,
    })),
  ).map(({ slot, facts, name }) => {
    // Blanks dropped before the join, because `nameAt` drops them too and a base
    // that kept one would be a separator longer than the name it is read out of.
    const stated = facts.filter((fact) => fact !== "");
    const tail = nameTail(stated.join(FACT_SEPARATOR), name);
    return {
      slot,
      // Split on the separator rather than rebuilt from the rungs, because the
      // id `uniqueNames` appends where the ladder settles nothing is not one of
      // them and this module cannot tell which depth settled. The split is on
      // all three characters and not on a space: every fact and every rung is
      // `unbroken`, so a U+00A0 can be a fact's own, and the plain space that
      // closes the separator is the only one anywhere in the name.
      facts: tail === null ? stated : [...stated, ...tail.split(FACT_SEPARATOR)],
      name,
    };
  });
}

/**
 * What the panel says the designer chose, or nothing where there is no chosen
 * window to name.
 *
 * ONE LINE AND NOT A LIST, WHICH REVERSES THE ONE DECISION ABOVE AND COPIES
 * NONE OF IT. `factsOf` drops the process where the lab runs one of the
 * machine, because a fact on every row of a list separates none of them. The
 * dialog is closed by the time this line is read, there is no second row for
 * that word to be noise against, and the machine is what a designer books. So
 * the fact the list leaves out is the lead here, off the same `namesItsRun` the
 * list asks. Reversing one reader's answer is not the same as keeping a second
 * rule, and a second rule is exactly what F14 cost.
 *
 * IT TAKES THE WHOLE LIST AND NOT THE CHOSEN SLOT, which is the part that
 * cannot be shortened. A row's facts hold whatever rungs `uniqueNames` had to
 * climb, and which rungs those are is a property of the rows it collided with,
 * so a label built from one slot could not state the current at all. The panel
 * passes the array it passes the dialog, which is what makes this line and that
 * row agree by construction rather than by a comment claiming they do.
 *
 * ASKED OF THE CHOSEN ROW AND NOT OF THE FIRST ONE. Every row a picker offers
 * runs one machine, so the two answers are the same today: BookingPanel's
 * filter pins a step picker to one flow step type, and `ebeam_litho` is the
 * only `commission` intake in STEP_TYPE_RULES, so a commission picker is one
 * column's windows. Asking about the row being named is the reading that stays
 * true if either of those ever stops holding.
 *
 * NULL IS THE WHOLE OF "NOTHING TO SAY", which is three states on the panel and
 * one answer here: nothing chosen yet, a choice whose window has since left the
 * list, and a picker offering none.
 */
export function chosenSlotLabel<T extends PickRow>(
  slots: readonly T[],
  chosenId: number | null,
  t: (key: DictKey) => string,
  lang: Lang,
): string | null {
  // No row's id is null, so the three states above are one path rather than a
  // guard and a lookup that can each answer differently.
  const chosen = nameSlotsOfPick(slots, t, lang).find(({ slot }) => slot.id === chosenId);
  if (chosen === undefined) return null;
  const { slot, facts } = chosen;
  // The machine is the one fact this line makes itself, so it is protected
  // here, which is where fact-run.ts says the pair is made. Everything in
  // `facts` was wrapped by the row. Wrapping the joined line instead would take
  // the plain space that closes each separator with it, which is the line's
  // only break opportunity, and leave it none at all.
  return (namesItsRun(slot.slotStepType) ? facts : [unbroken(t(slot.stepTypeKey)), ...facts]).join(
    FACT_SEPARATOR,
  );
}

/**
 * The slots a deferral offers, named the way the booking picker names them.
 *
 * AND WHICH OF THEM A PERSON OPENED, WHICH A DESIGNER'S PICKER NEVER SAYS. The
 * operator moving work has to know: a hand-opened oxide slot records no furnace,
 * so it reads `CVD` where a placed one reads its run, and it may run at another
 * current than the run it stands among. Last, because it is about the row and not
 * what separates it from its neighbours.
 *
 * THE CURRENT AND THE MINUTES LEFT STAND ON EVERY E-BEAM ROW HERE, where the
 * booking picker keeps the first as a rung and the second behind the press.
 * `그 슬롯의 전류를 기준으로 시간을 계산해서 생각해야함`: these are the two an
 * operator weighs one slot against another by, and a select has no press to put
 * them behind. The current is added only where the ladder did not already climb
 * to it, so no name says it twice.
 */
export function nameDeferralSlots(
  slots: readonly DeferralPickRow[],
  t: (key: DictKey) => string,
  lang: Lang,
): readonly { readonly id: number; readonly name: string }[] {
  return nameSlotsOfPick(slots, t, lang).map(({ slot, facts }) => {
    const current = slot.beamCurrentNa === null ? null : formatBeamCurrent(slot.beamCurrentNa);
    return {
      id: slot.id,
      name: [
        ...facts,
        ...(current === null || facts.includes(current) ? [] : [current]),
        ...(slot.minutesLeft === null
          ? []
          : [withUnit(String(slot.minutesLeft), t("betaSlotsDeferMinutesLeft"))]),
        ...(slot.openedByHand ? [unbroken(t("betaSlotsDeferOpenedByHand"))] : []),
      ].join(FACT_SEPARATOR),
    };
  });
}
