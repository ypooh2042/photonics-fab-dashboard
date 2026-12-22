import { describe, expect, it } from "vitest";
import { translate, type DictKey } from "@/lib/i18n";
import { nameSlotsOfDay, slotHeadingKey } from "./slot-naming";
import type { Slot } from "./slots";

const t = (key: DictKey) => translate(key, "ko");
/** U+00A0, which every rung joins its figure to its unit with. fact-run.ts says why. */
const NB = " ";
/**
 * What stands between two facts in a name, which opens with that same U+00A0
 * since D325. Composed for NB's own reason: a separator typed out here would
 * hold a character no reader of this file can see, and the two spellings differ
 * in exactly that character.
 */
const SEP = `${NB}· `;

/**
 * One e-beam window, in a shape the registry allows.
 *
 * A READER CAUGHT THE FIRST FIXTURE ASSERTING STATES THE SURFACE REFUSES. It
 * defaulted to `beamCurrentNa: null` on an `ebeam_litho` slot, where
 * `STEP_TYPE_RULES.ebeam_litho.beamCurrent` is `"required"` and `slots.ts`
 * throws on the mismatch, and one case put a `window` schedule on a `cvd` slot,
 * where the registry says the schedule is a property of the process. The
 * assertions all held for real data anyway, which is exactly why it is worth
 * fixing: a fixture that can spell an impossible row is one nobody can read a
 * guarantee off.
 *
 * The cast is at the fixture rather than at each call, so the module keeps its
 * real type. It does NOT make a missing field fail here, which the first
 * version of this comment claimed: `as unknown as Slot` silences the compiler
 * and a field this module starts reading would be `undefined` at run time. It
 * is here to keep eighteen fields of a row out of seven tests, and nothing more.
 */
function window(fields: { id: number } & Omit<Partial<Slot>, "id">): Slot {
  return {
    placedBy: null,
    stepType: "ebeam_litho",
    schedule: { kind: "rationed", onDate: "2026-12-07", durationMinutes: 180 },
    beamCurrentNa: 5,
    ebeamLoadingCount: null,
    owner: null,
    canEdit: true,
    canClose: true,
    canDefer: false,
    ...fields,
  } as unknown as Slot;
}

/** A date slot, which is what CVD and dicing are. Neither carries minutes or a beam. */
function dateSlot(fields: { id: number } & Omit<Partial<Slot>, "id">): Slot {
  return window({
    stepType: "cvd",
    schedule: { kind: "unrationed", onDate: "2026-12-07" },
    beamCurrentNa: null,
    ...fields,
  });
}

const person = (name: string) =>
  ({ userId: 1, displayName: name, displayNameEn: name, email: "x@lab.example", retired: false }) as never;

const nameOf = (slots: readonly Slot[]) => nameSlotsOfDay(slots, t, "ko").map(({ name }) => name);

describe("what a day's slot cards call their controls", () => {
  /**
   * The heading is the run where a run placed the slot, because both oxide
   * timetables place a `cvd` slot and the step type cannot tell them apart.
   */
  it("names the run on a placed slot and the step type on a hand-opened one", () => {
    expect(t(slotHeadingKey(dateSlot({ id: 1 })))).toBe("CVD");
    expect(t(slotHeadingKey(dateSlot({ id: 2, placedBy: "cvd_oxide_pe" })))).toBe(
      translate("betaSlotsTimetableCvdOxidePe", "ko"),
    );
  });

  /**
   * A day holding one slot spends nothing on telling it apart from nobody, so
   * the 가용시간 that used to be in every window's name is gone from this one.
   * unique-names.ts states the rule: a fact in every name is noise in every
   * name.
   */
  it("gives a slot standing alone its heading and its day and no more", () => {
    expect(nameOf([window({ id: 1 })])).toEqual([`e-beam 노광${SEP}2026-12-07`]);
  });

  /**
   * D118's own case, seen from the side that works. Two windows on one day
   * whose lengths differ take the length, which is a line of the card's own
   * facts, so the name is a sentence a reader can check against the card.
   */
  it("reaches for the length where two windows of one day differ by it", () => {
    expect(
      nameOf([
        window({ id: 1 }),
        window({
          id: 2,
          schedule: { kind: "rationed", onDate: "2026-12-07", durationMinutes: 90 },
        }),
      ]),
    ).toEqual([`e-beam 노광${SEP}180${NB}분`, `e-beam 노광${SEP}90${NB}분`].map((tail) => tail.replace(`e-beam 노광${SEP}`, `e-beam 노광${SEP}2026-12-07${SEP}`)));
  });

  /**
   * The rung after it, which is what makes this a ladder rather than one extra
   * fact: equal lengths, so the length alone settles nothing and the beam is
   * reached for.
   *
   * THE LENGTH IS STILL IN BOTH NAMES, WHICH IS THE LADDER'S COST AND IS
   * DELIBERATE IN unique-names.ts. `nameAt` takes the first N rungs rather than
   * the one that worked, so a group that climbs carries everything it climbed
   * past. The one place a rung is dropped is when the whole ladder settles
   * nothing, which the test below is.
   */
  it("climbs to the beam when the two lengths are equal, carrying the length it climbed past", () => {
    expect(nameOf([window({ id: 1 }), window({ id: 2, beamCurrentNa: 20 })])).toEqual([
      `e-beam 노광${SEP}2026-12-07${SEP}180${NB}분${SEP}5${NB}nA`,
      `e-beam 노광${SEP}2026-12-07${SEP}180${NB}분${SEP}20${NB}nA`,
    ]);
  });

  /**
   * THE RUNG THAT USUALLY DOES THE WORK, which a reader asked for. Two windows
   * of one day are far likelier to differ by who runs them than by any of their
   * figures, and the card draws the 담당자 in its people block.
   */
  it("reaches the 담당자 when every figure on the two cards is equal", () => {
    expect(
      nameOf([
        window({ id: 1, ebeamLoadingCount: 2, owner: person("아침 담당") }),
        window({ id: 2, ebeamLoadingCount: 2, owner: person("오후 담당") }),
      ]),
    ).toEqual([
      `e-beam 노광${SEP}2026-12-07${SEP}180${NB}분${SEP}5${NB}nA${SEP}로딩${NB}횟수${NB}2${SEP}아침 담당`,
      `e-beam 노광${SEP}2026-12-07${SEP}180${NB}분${SEP}5${NB}nA${SEP}로딩${NB}횟수${NB}2${SEP}오후 담당`,
    ]);
  });

  /**
   * D118'S WORST CASE, WHICH IS WHY THE KEY IS THE LAST RUNG. Two windows whose
   * every printed fact matches, the 담당자 included, draw alike, so nothing a
   * reader can see separates them and the slot's own id does. Driven before
   * this, both of these cards' pens answered to one name and a role query took
   * the first.
   */
  it("falls to the slot's own id when every printed fact of the pair is equal", () => {
    expect(nameOf([window({ id: 7, ebeamLoadingCount: 2 }), window({ id: 8, ebeamLoadingCount: 2 })])).toEqual([
      `e-beam 노광${SEP}2026-12-07${SEP}#7`,
      `e-beam 노광${SEP}2026-12-07${SEP}#8`,
    ]);
  });

  /**
   * A date slot has no length and no beam, so its rung list is shorter than a
   * window's. A hand-opened CVD date beside a placed one separates on the
   * heading alone, because the timetable's label is not the step type's.
   */
  it("separates a placed oxide run from a hand-opened CVD date on the heading", () => {
    expect(nameOf([dateSlot({ id: 1 }), dateSlot({ id: 2, placedBy: "cvd_oxide_pe" })])).toEqual([
      `CVD${SEP}2026-12-07`,
      `${translate("betaSlotsTimetableCvdOxidePe", "ko")}${SEP}2026-12-07`,
    ]);
  });

  /**
   * ONE COLLIDING PAIR DOES NOT LENGTHEN ANYBODY ELSE'S NAME, which is the
   * property that makes the ladder worth having over putting every fact in
   * every name. The dicing slot beside the twins keeps the short form.
   */
  it("leaves a slot of another kind on the same day untouched", () => {
    expect(
      nameOf([window({ id: 1 }), window({ id: 2 }), dateSlot({ id: 3, stepType: "dicing" })]),
    ).toEqual([`e-beam 노광${SEP}2026-12-07${SEP}#1`, `e-beam 노광${SEP}2026-12-07${SEP}#2`, `다이싱${SEP}2026-12-07`]);
  });

  /**
   * A READER'S FINDING. The names exist on controls, so a card that draws none
   * is not in the list they have to be unique within. An operator who may act
   * on one of two identical windows sees one pen, and calling it `· #1` would
   * be separating it from a card with nothing to press.
   */
  it("does not lengthen a name to separate it from a card that draws no controls", () => {
    expect(
      nameOf([
        window({ id: 1 }),
        window({ id: 2, canEdit: false, canClose: false, canDefer: false }),
      ])[0],
    ).toBe(`e-beam 노광${SEP}2026-12-07`);
  });
});
