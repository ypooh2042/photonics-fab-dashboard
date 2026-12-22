import type { DictKey, Lang } from "@/lib/i18n";
import { unbroken, withUnit } from "./fact-run";
import { displayNameFor } from "./person-name";
import { formatBeamCurrent } from "./slot-step-types";
import { slotLabelKeyOf } from "./step-commission";
import type { Slot } from "./slots";
import { uniqueNames } from "./unique-names";

/**
 * What one day's slot cards call their controls.
 *
 * D118 IS WHY THIS IS A FUNCTION OF THE DAY AND NOT OF A SLOT. A card can only
 * spell a name out of its own facts, and the facts of two e-beam windows of
 * equal length on one day are identical, so SlotCard.tsx's own attempt said in
 * as many words that it did not separate them. Driven on the slots page with
 * two 180-minute windows on one Monday, both pens answered to
 * `e-beam 노광 · 2026-12-07 · 180 분 · 수정` and both cans to the matching
 * close. Every verb in the verification harness reaches a control by role and
 * name and takes `.first()`, so the second card was unreachable, and so it was
 * to anybody listening rather than looking.
 *
 * It lives beside the other slot vocabularies rather than in the panel because
 * a name the panel builds and a heading the card draws have to be the same
 * words, and because a component is the one shape of thing this repo's tests
 * do not import.
 */

/**
 * The card's heading, which is the run when a run put this slot here and the
 * step type otherwise.
 *
 * ONE STATEMENT OF THE RULE, WHICH IT WAS NOT WHEN THIS WAVE STARTED. The card
 * held a copy, and `step-commission.ts` held another whose comment excused
 * itself by pointing at the card. A reader caught that the card no longer makes
 * the choice, so this is a `Slot`'s view of that function and nothing more.
 * step-commission.ts carries the argument for the rule.
 */
export function slotHeadingKey(slot: Slot): DictKey {
  return slotLabelKeyOf(slot.stepType, slot.placedBy);
}

/**
 * The further facts a card already prints, in the order worth hearing, for the
 * rows of one day that would otherwise read alike.
 *
 * EVERY RUNG IS SOMETHING THE CARD DRAWS, which is what `uniqueNames` asks of a
 * tiebreaker and what makes a disambiguated name a sentence about the slot
 * rather than a row id. The first three are lines of its own `dl.slot-facts`,
 * in that list's order: the length the operator typed, then the beam, then the
 * loadings. The fourth is the 담당자, which the card draws one element lower in
 * its people block.
 *
 * THE 담당자 IS LAST AND IS THE RUNG THAT USUALLY DOES THE WORK. A reader
 * pointed out that two e-beam windows on one day are far more likely to differ
 * by who runs them than by any of their figures, and that the slot picker
 * already names a window by its day and its 담당자. It is last rather than
 * first because `uniqueNames` takes rungs cumulatively, so a pair that the
 * minutes alone separate should not also be made to carry a person's name.
 *
 * The day is not a rung, because a panel is one day and every row in this list
 * already shares it: offering it would be spending a rung on every name to
 * separate none of them.
 *
 * THE HOUR USED TO BE DELIBERATELY ABSENT FROM THIS LIST AND IT IS NOW ABSENT
 * FULL STOP, which closes the one gap this ladder had. It was the value that
 * always separated two e-beam slots on one day, and this list refused it because
 * `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지 말자` had taken it off the
 * card: a name spelled out of a fact the reader cannot see is a name they cannot
 * check against the thing they are looking at. Unit 148 took it out of the data
 * model too, so there is no longer a hidden fact being withheld here, and this
 * list is now the whole of what tells two slots of one day apart.
 *
 * Where these rungs run out, `uniqueNames` takes the slot's own id, which is at
 * least a stable handle rather than a figure that reads like a measurement. That
 * fallback does more work than it used to, and it is the same tiebreak
 * `soonestFirst` now sorts a day's slots by, so a card's name and its position
 * in the list break ties on one value rather than two.
 */
function tiebreakersOf(slot: Slot, t: (key: DictKey) => string, lang: Lang): readonly string[] {
  const when = slot.schedule;
  // Each rung is unbroken inside itself, which is fact-run.ts's rule and what
  // `formatBeamCurrent` already does. These names reach an `aria-label`, which
  // does not wrap, so nothing here is protecting a line break today; what it
  // protects is the rung reading the same as the cell the card prints it in.
  return [
    when.kind === "rationed" ? withUnit(String(when.durationMinutes), t("betaSlotsMinutes")) : "",
    slot.beamCurrentNa === null ? "" : formatBeamCurrent(slot.beamCurrentNa),
    slot.ebeamLoadingCount === null
      ? ""
      : unbroken(`${t("betaSlotsLoadingCount")} ${slot.ebeamLoadingCount}`),
    // The name as the card prints it, with its own spaces. It is a name and
    // not a figure with a unit, so `unbroken` would be this rung reading
    // differently from the cell it is quoting.
    slot.owner === null ? "" : displayNameFor(slot.owner, lang),
    // Dropped rather than left blank. `nameAt` drops a blank from the joined
    // name, so a blank rung costs no characters, but it does cost a RUNG: the
    // slice is positional, so a blank at the front would spend the first climb
    // on nothing while the figure that separates the pair sat one rung further
    // out. Today the registry makes that unreachable, because an e-beam window
    // always has both minutes and a beam and a date slot has neither, so the
    // list is only ever full from the front. This does not rest on that.
  ].filter((fact) => fact !== "");
}

/**
 * Whether this card draws anything a name could be given to.
 *
 * SlotCard renders its controls behind exactly this test, and the ladder is
 * about names, so a slot that offers none is not in the list being made unique.
 */
function drawsControls(slot: Slot): boolean {
  return slot.canEdit || slot.canClose || slot.canDefer;
}

/**
 * One day's slots with the name its card's controls answer to attached to each.
 *
 * THE LADDER CLIMBS OVER THE CARDS THAT DRAW CONTROLS AND NOT OVER THE DAY, a
 * reader's finding. `canEdit`, `canClose` and `canDefer` are decided per reader,
 * so an operator looking at their own window beside a colleague's identical one
 * sees one pen on the page; climbing over both would have called that one pen
 * `… · #7` to separate it from a card with nothing to press. A name only exists
 * on a control, so a slot with no controls is not in the list the names have to
 * be unique within.
 *
 * A slot with no controls still gets a name back, built from its facts alone,
 * because the card takes one prop either way and never renders it. Giving it
 * `undefined` would put a branch in the card for a value it does not read.
 */
export function nameSlotsOfDay<T extends Slot>(
  slots: readonly T[],
  t: (key: DictKey) => string,
  lang: Lang,
): readonly { readonly slot: T; readonly name: string }[] {
  const rowOf = (slot: T) => ({
    key: slot.id,
    facts: [t(slotHeadingKey(slot)), slot.schedule.onDate],
    tiebreakers: tiebreakersOf(slot, t, lang),
    slot,
  });
  const named = new Map(
    uniqueNames(slots.filter(drawsControls).map(rowOf)).map(({ slot, name }) => [slot.id, name]),
  );
  return slots.map((slot) => ({
    slot,
    name: named.get(slot.id) ?? rowOf(slot).facts.filter((fact) => fact !== "").join(" \u00b7 "),
  }));
}
