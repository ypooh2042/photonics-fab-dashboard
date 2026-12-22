import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { unbroken } from "./fact-run";
import { chosenSlotLabel, nameSlotsOfPick, type PickRow } from "./slot-pick-naming";

const t = (key: DictKey) => translate(key, "ko");
/** The same dictionary for the reader who asked for English. */
const en = (key: DictKey) => translate(key, "en");

const LP = translate("betaSlotsTimetableCvdOxideLp", "ko");
const PE = translate("betaSlotsTimetableCvdOxidePe", "ko");
const CVD = translate("betaSlotsStepCvd", "ko");
/**
 * One 담당자 for both oxide furnaces, which is the lab's own shape:
 * `STEP_TYPE_RULES.cvd.owners` is `"sole"`, so the two runs cannot name
 * different people and the owner's two rows really do agree on this fact.
 */
const 담당 = { displayName: "증착 담당", displayNameEn: "CVD owner" };

/** A row as the chip page bridges it, with only the fields this rule reads. */
function row(fields: Partial<PickRow> & { id: number }): PickRow {
  return {
    slotStepType: "cvd",
    stepTypeKey: "betaSlotsStepCvd",
    when: "2026-12-04",
    owner: 담당,
    // Null on every CVD and dicing row by the slots table's own biconditionals:
    // beam_current_na and ebeam_loading_count are an e-beam row's columns.
    beamCurrentNa: null,
    census: null,
    ...fields,
  };
}

/**
 * The measured pair's shape. Nobody is 담당자 of either window, which is the
 * state `STEP_TYPE_RULES.ebeam_litho.owners` of `"several"` leaves until an
 * operator picks among the people named for the column, and a current is on
 * every row because that table's CHECK makes it non-null exactly on an e-beam
 * one.
 */
function 이빔(fields: Partial<PickRow> & { id: number; beamCurrentNa: number }): PickRow {
  return row({
    slotStepType: "ebeam_litho",
    stepTypeKey: "betaSlotsStepEbeamLitho",
    when: "2026-12-08",
    owner: null,
    ...fields,
  });
}

/** A window whose operator stated this many loadings. What is already in them is nobody's name. */
const loadings = (count: number) => ({ loadings: count });

const 아무도 = translate("betaSlotsOwnerNobody", "ko");
const 이빔장비 = translate("betaSlotsStepEbeamLitho", "ko");
const 로딩 = translate("betaSlotsLoadingCount", "ko");

/**
 * U+00A0, composed rather than written, which is the one spelling that cannot
 * contradict the rule below.
 *
 * AN ESCAPE IS NOT ENOUGH HERE AND THAT IS MEASURED. fact-run.ts' own `NBSP`
 * docblock says a `Write` of the escape landed as the raw byte, so the guard
 * would then be asserting against a literal nobody can read, which is the
 * defect it exists to find.
 */
const NBSP = String.fromCharCode(0xa0);

/**
 * What stands between two facts, which is fact-run.ts' `FACT_SEPARATOR`.
 *
 * IT IS NO LONGER A U+0020 ON BOTH SIDES, WHICH IS D325. A plain space in front
 * of the mark is a break opportunity, so a row's facts could end a line on a
 * whole fact and begin the next on a `·`, and a reader read that as a bullet.
 * The mark is now bound to the fact before it and the one break this run offers
 * is the plain space after it.
 *
 * SPELLED HERE AND NOT IMPORTED, which is the point of the literal and was the
 * point of the one it replaces. An expectation that reads the module's own
 * constant agrees with whatever that constant becomes, and the decision is
 * exactly what it would then stop checking. Composed because one of the three
 * characters is invisible, which is the rule the first block below enforces on
 * the whole file.
 */
const SEPARATOR = `${NBSP}· `;

/**
 * One row's facts as a reader meets them, and the one string they spell.
 *
 * BUILT AND NEVER TYPED OUT, WHICH IS D316'S OWN LESSON. The facts carry U+00A0
 * inside them, the separator opens on one and closes on a U+0020, every one of
 * those is one glyph in source, and the failures the production change produced
 * here read `expected 'e-beam 노광 · …' to be 'e-beam 노광 · …'`. So an
 * expectation typed by hand is an expectation nobody can review, and the round
 * before this one tried typing them and could not tell its remaining failures
 * from passes. Running the surface's own primitive over a fact written with
 * ordinary spaces states the fact and derives the spelling instead.
 *
 * `spelled` IS BOTH OF THE STRINGS THIS MODULE BUILDS. A picker row's
 * accessible name is its facts joined, and `chosenSlotLabel`'s own docblock
 * says the panel's line is that name with at most the machine in front of it.
 */
function stating(...facts: readonly string[]): {
  readonly facts: readonly string[];
  readonly spelled: string;
} {
  const stated = facts.map(unbroken);
  return { facts: stated, spelled: stated.join(SEPARATOR) };
}

const namesOf = (rows: readonly PickRow[]) =>
  nameSlotsOfPick(rows, t, "ko").map(({ name }) => name);

/**
 * What a picker's rows are expected to say, asserted both ways a reader meets
 * it and once more as the requirement that binds them.
 *
 * ONE CALL AND NOT THREE ASSERTIONS, because what a row draws and what its
 * control answers to are one statement and they drifted three times while they
 * were written as two. WCAG 2.5.3 is checked on every list this file builds
 * now, rather than on the four that used to opt into a `spellsItsName` helper.
 * The last line reads `facts.join(SEPARATOR)` off the production values alone,
 * which is the requirement in its own words rather than a comparison against
 * this file's builder.
 */
function expectRows(
  rows: readonly PickRow[],
  said: readonly (readonly string[])[],
  lang: Lang = "ko",
): void {
  const named = nameSlotsOfPick(rows, (key) => translate(key, lang), lang);
  expect(named.map(({ facts }) => facts)).toEqual(said.map((facts) => stating(...facts).facts));
  expect(named.map(({ name }) => name)).toEqual(said.map((facts) => stating(...facts).spelled));
  named.forEach(({ facts, name }) => expect(facts.join(SEPARATOR)).toBe(name));
}

const SOURCE = readFileSync(path.resolve(import.meta.dirname, "slot-pick-naming.test.ts"), "utf8");

describe("how this file spells what it expects", () => {
  /**
   * THE ONE DEFECT NO ASSERTION ABOUT THE MODULE CAN CATCH. A U+00A0 typed into
   * an expectation looks exactly like the space beside it, so it passes review
   * and then passes or fails for a reason nobody reading the diff can see. The
   * round before this one tried substituting them by hand and left failures
   * standing that looked identical to passes. Every one in this file comes out
   * of `unbroken` or out of `NBSP` above, so the next fact added to a picker row
   * is written with ordinary spaces or it is not written at all.
   */
  it("types no U+00A0, because a reader cannot see one", () => {
    expect(SOURCE).not.toContain(NBSP);
  });
});

describe("what the slot picker's rows say", () => {
  /**
   * THE OWNER'S OWN CASE. `CVD 슬롯 예약 시에 PE oxide/LP oxide 슬롯 여부를
   * 확인할 수가 없음.` Two furnaces, one 담당자, one day: before this the pair
   * agreed character for character, so a designer comparing them had nothing to
   * compare and `drive` could reach only the first.
   */
  it("tells an LP oxide window from a PE oxide one on the same day", () => {
    const rows = [
      row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
      row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
    ];
    expectRows(rows, [
      [LP, "2026-12-04", 담당.displayName],
      [PE, "2026-12-04", 담당.displayName],
    ]);
    expect(new Set(namesOf(rows)).size).toBe(2);
  });

  /**
   * THE REASON THE PROCESS IS A FACT AND NOT A TIEBREAKER. The standing runs
   * put LP and PE on different Fridays, so the pair the owner has to choose
   * between usually differs by day already. A tiebreaker is climbed only by
   * rows that collide, so the ladder would read these two as distinct and
   * never say which furnace either one is.
   */
  it("names the furnace even when the two windows fall on different days", () => {
    expectRows(
      [
        row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp", when: "2026-12-04" }),
        row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe", when: "2026-12-11" }),
      ],
      [
        [LP, "2026-12-04", 담당.displayName],
        [PE, "2026-12-11", 담당.displayName],
      ],
    );
  });

  /**
   * The other half of the rule, and the one that keeps the e-beam picker as it
   * was. The lab runs one column, so every row of an e-beam picker would repeat
   * one word. unique-names.ts: a fact in every name is noise in every name.
   */
  it("says nothing about the process where the lab runs one of that machine", () => {
    expectRows(
      [
        row({ id: 1, slotStepType: "ebeam_litho", stepTypeKey: "betaSlotsStepEbeamLitho", when: "2026-12-08" }),
        row({ id: 2, slotStepType: "ebeam_litho", stepTypeKey: "betaSlotsStepEbeamLitho", when: "2026-12-15" }),
      ],
      [
        ["2026-12-08", 담당.displayName],
        ["2026-12-15", 담당.displayName],
      ],
    );
  });

  /**
   * THE ANSWER IS THE LAB'S AND NOT THE LIST'S, which is the defect verification
   * found and which this is the regression for. The first spelling counted the
   * distinct processes among the rows the picker held, so closing the PE windows
   * left nine LP rows that named no furnace at all and read exactly as they did
   * before the unit. Closing a run is ordinary. One LP row still says LP.
   */
  it("names the furnace on a CVD list that holds only one of them", () => {
    expectRows(
      [
        row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp", when: "2026-12-18" }),
        row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxideLp", when: "2026-12-25" }),
      ],
      [
        [LP, "2026-12-18", 담당.displayName],
        [LP, "2026-12-25", 담당.displayName],
      ],
    );
  });

  /**
   * A DISTINCTION THAT DOES NOT EXIST, and the second half of the same defect.
   * `chip_dicing.labelKey` is 칩 다이싱 and a hand-opened dicing slot carries
   * the step type's own 다이싱, two keys for one saw, so counting distinct keys
   * among the rows put a word on every dicing row and told a designer the lab
   * runs two machines. The lab runs one, so a dicing picker says nothing.
   */
  it("says nothing on a dicing list whose two labels name one saw", () => {
    expectRows(
      [
        row({ id: 1, slotStepType: "dicing", stepTypeKey: "betaSlotsTimetableChipDicing", when: "2026-12-04" }),
        row({ id: 2, slotStepType: "dicing", stepTypeKey: "betaSlotsStepDicing", when: "2026-12-11" }),
      ],
      [
        ["2026-12-04", 담당.displayName],
        ["2026-12-11", 담당.displayName],
      ],
    );
  });

  /**
   * WHAT THE ROW DRAWS IS WHAT THE NAME IS BUILT FROM. The defect unit 157
   * fixed was exactly these two disagreeing: the page bridged the process, the
   * name ladder took a list that left it out, and the row drew a third list of
   * its own. A reader hears the name and sees the facts, so a fact in one and
   * not the other is a row nobody can check against its own control.
   */
  it("hands back facts that spell the name the control answers to", () => {
    expectRows(
      [
        row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
        row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
      ],
      [
        [LP, "2026-12-04", 담당.displayName],
        [PE, "2026-12-04", 담당.displayName],
      ],
    );
  });

  /**
   * A hand-opened CVD date beside a placed one. The step type's label is all
   * `slotLabelKeyOf` has for a slot no run placed, so the row says `CVD` and
   * which furnace it is is not stored anywhere. The pair still reads apart,
   * which is the most this surface can do about it today.
   */
  it("gives a hand-opened CVD window the step type's own label", () => {
    expectRows(
      [
        row({ id: 1, stepTypeKey: "betaSlotsStepCvd" }),
        row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
      ],
      [
        [CVD, "2026-12-04", 담당.displayName],
        [PE, "2026-12-04", 담당.displayName],
      ],
    );
  });

  /**
   * Two windows of one furnace on one day, which the slot form permits. Nothing
   * a designer can see separates them, so unique-names.ts falls to the slot's
   * own id rather than to a figure that reads like a measurement.
   */
  it("falls to the slot's id when two windows of one furnace share a day", () => {
    expectRows(
      [
        row({ id: 7, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
        row({ id: 8, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
        row({ id: 9, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
      ],
      [
        [LP, "2026-12-04", 담당.displayName, "#7"],
        [LP, "2026-12-04", 담당.displayName, "#8"],
        [PE, "2026-12-04", 담당.displayName],
      ],
    );
  });

  /** A window no 담당자 runs says so, rather than ending on a dangling separator. */
  it("says that nobody is named rather than leaving the fact out", () => {
    expectRows(
      [row({ id: 1, slotStepType: "dicing", stepTypeKey: "betaSlotsStepDicing", owner: null })],
      [["2026-12-04", 아무도]],
    );
  });

  /**
   * THE MEASURED DEFECT, u155 verification F3. Two e-beam windows of one day in
   * the 의뢰 block of `/chips/1`, one opened by hand and one laid down by
   * the standing run, printed `2026-12-08 · 담당자 없음` character for character
   * while their controls answered to `· #29` and `· #1`. The tail was the whole
   * of the difference and it was nowhere on screen, so the names were unique and
   * a designer still could not say which window they were pressing.
   */
  it("tells two e-beam windows of one day apart by a fact the row then draws", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 2, census: loadings(2) }),
        이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
      ],
      [
        ["2026-12-08", 아무도, "2 nA"],
        ["2026-12-08", 아무도, "20 nA"],
      ],
    );
  });

  /**
   * THE SECOND RUNG, AND WHY THE CURRENT ALONE IS NOT ENOUGH. The standing run
   * places 20 nA on every one of its Tuesdays, so the pair the operator is most
   * likely to make is a hand-opened window at the run's own current beside the
   * placed one. The loadings are next because that is the order the row's own
   * `dl.slot-facts` draws the two.
   */
  it("climbs to the loadings when two windows of one day share a current", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 20, census: loadings(2) }),
        이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
      ],
      [
        ["2026-12-08", 아무도, "20 nA", `${로딩} 2`],
        ["2026-12-08", 아무도, "20 nA", `${로딩} 1`],
      ],
    );
  });

  /**
   * A WINDOW STATING NO LOADING COUNT IS A BLANK RUNG AND NOT A RUNG SPENT. 0025
   * leaves `ebeam_loading_count` nullable on an e-beam row on purpose, and
   * loading-seats.ts gives such a window no census at all, so the pair here is
   * separated by the figure one of them has.
   */
  it("separates a window that states its loadings from one that states none", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 20, census: loadings(1) }),
        이빔({ id: 1, beamCurrentNa: 20, census: null }),
      ],
      [
        ["2026-12-08", 아무도, "20 nA", `${로딩} 1`],
        ["2026-12-08", 아무도, "20 nA"],
      ],
    );
  });

  /**
   * THE ROW DRAWS THE ID TOO, which is what closes WCAG 2.5.3 where the ladder
   * genuinely runs out. Two windows of one day at one current with one loading
   * figure differ in nothing a designer can see, and the honest answer is the
   * handle rather than a figure that reads like a measurement. It is the answer
   * the reader who can see is now given as well.
   *
   * AND THE RUNGS GO WITH IT RATHER THAN STANDING BESIDE IT, which is
   * unique-names.ts' own rule and not a choice made here: a ladder that settles
   * nothing is dropped whole, because a current that separates neither of two
   * rows is noise in both of them exactly as the id would be in a name that did
   * not need it.
   */
  it("falls to the slot's id and puts it on the row", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 20, census: loadings(1) }),
        이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
      ],
      [
        ["2026-12-08", 아무도, "#29"],
        ["2026-12-08", 아무도, "#1"],
      ],
    );
  });

  /**
   * unique-names.ts' rule, kept: a fact in every name is noise in every name.
   * Only the colliding pair climbs, so the Tuesday that stands alone still reads
   * `[날짜] · [담당자]` and says nothing about a current.
   */
  it("leaves a window that collides with nothing at its two facts", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 2 }),
        이빔({ id: 1, beamCurrentNa: 20 }),
        이빔({ id: 4, beamCurrentNa: 10, when: "2026-12-22" }),
      ],
      [
        ["2026-12-08", 아무도, "2 nA"],
        ["2026-12-08", 아무도, "20 nA"],
        ["2026-12-22", 아무도],
      ],
    );
  });

  /**
   * THE RUNGS ARE A FACT OF THE ROW AND THE KEY IS NOT, so a CVD pair the
   * furnace cannot separate keeps falling to the id. Neither column exists on a
   * CVD row, which the slots table enforces both ways, so the ladder is empty
   * there and `uniqueNames` drops it whole.
   */
  it("still gives a CVD pair the id, and draws it", () => {
    expectRows(
      [
        row({ id: 7, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
        row({ id: 8, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
      ],
      [
        [LP, "2026-12-04", 담당.displayName, "#7"],
        [LP, "2026-12-04", 담당.displayName, "#8"],
      ],
    );
  });

  /**
   * The English surface spells both halves from the dictionary and the person's
   * English name. Written out, this assertion failed on D248's one-word fix to
   * a string it does not own and says nothing about.
   */
  it("spells the furnace and the 담당자 in the reader's language", () => {
    expectRows(
      [
        row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
        row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
      ],
      [
        [en("betaSlotsTimetableCvdOxideLp"), "2026-12-04", 담당.displayNameEn],
        [en("betaSlotsTimetableCvdOxidePe"), "2026-12-04", 담당.displayNameEn],
      ],
      "en",
    );
  });

  /** And so does a rung, which is a dictionary key and a figure like any other fact. */
  it("spells a rung in the reader's language", () => {
    expectRows(
      [
        이빔({ id: 29, beamCurrentNa: 20, census: loadings(2) }),
        이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
      ],
      [
        ["2026-12-08", en("betaSlotsOwnerNobody"), "20 nA", `${en("betaSlotsLoadingCount")} 2`],
        ["2026-12-08", en("betaSlotsOwnerNobody"), "20 nA", `${en("betaSlotsLoadingCount")} 1`],
      ],
      "en",
    );
  });
});

const labelOf = (rows: readonly PickRow[], chosenId: number | null) =>
  chosenSlotLabel(rows, chosenId, t, "ko");

describe("what the panel says the designer chose", () => {
  /**
   * THE MEASURED DEFECT, F14. The panel spelled this line itself as
   * `t(stepTypeKey) · when · ownerLabel`, so the two windows the rows had just
   * been taught to separate agreed character for character the moment the
   * dialog closed, and `이 슬롯에 예약` is pressed under that line.
   */
  it("tells the two e-beam windows of one day apart once the dialog has closed", () => {
    const rows = [
      이빔({ id: 29, beamCurrentNa: 2, census: loadings(2) }),
      이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
    ];
    expect(labelOf(rows, 29)).toBe(stating(이빔장비, "2026-12-08", 아무도, "2 nA").spelled);
    expect(labelOf(rows, 1)).toBe(stating(이빔장비, "2026-12-08", 아무도, "20 nA").spelled);
  });

  /**
   * THE ONE FACT THIS LINE STATES THAT THE ROWS DO NOT. `factsOf` drops the
   * process where the lab runs one of the machine, because a fact on every row
   * of a list separates none of them. This is not a list, and it is the only
   * sentence left on the screen about what was chosen.
   */
  it("names the machine the picker's rows leave out", () => {
    const rows = [이빔({ id: 29, beamCurrentNa: 2 })];
    expectRows(rows, [["2026-12-08", 아무도]]);
    expect(labelOf(rows, 29)).toBe(stating(이빔장비, "2026-12-08", 아무도).spelled);
  });

  /** And where the rows name the machine already, the line does not name it twice. */
  it("leaves a CVD list's furnace where the rows put it", () => {
    const rows = [
      row({ id: 1, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
      row({ id: 2, stepTypeKey: "betaSlotsTimetableCvdOxidePe" }),
    ];
    expect(labelOf(rows, 1)).toBe(stating(LP, "2026-12-04", 담당.displayName).spelled);
    expect(labelOf(rows, 2)).toBe(stating(PE, "2026-12-04", 담당.displayName).spelled);
  });

  /**
   * WHAT STOPS THE TWO DRIFTING A FOURTH TIME. The line is the row's own name
   * with at most the machine in front of it, so a rung the ladder reaches or
   * drops reaches or leaves this line in the same pass.
   */
  it("reads as the name the row's own control answers to", () => {
    const rows = [
      이빔({ id: 29, beamCurrentNa: 20, census: loadings(2) }),
      이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
      이빔({ id: 4, beamCurrentNa: 10, when: "2026-12-22" }),
    ];
    nameSlotsOfPick(rows, t, "ko").forEach(({ slot, name }) => {
      expect(labelOf(rows, slot.id)).toBe([unbroken(이빔장비), name].join(SEPARATOR));
    });
    const 증착 = [
      row({ id: 7, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
      row({ id: 8, stepTypeKey: "betaSlotsTimetableCvdOxideLp" }),
    ];
    nameSlotsOfPick(증착, t, "ko").forEach(({ slot, name }) => {
      expect(labelOf(증착, slot.id)).toBe(name);
    });
  });

  /**
   * THE HANDLE COMES ALONG, because where the ladder settles nothing the id is
   * the whole of what tells the two windows apart, and unit 157 put it on the
   * row. A line that dropped it would be the one place a designer could not
   * check which of the two they are holding.
   */
  it("carries the id where the row itself fell back to it", () => {
    const rows = [
      이빔({ id: 29, beamCurrentNa: 20, census: loadings(1) }),
      이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
    ];
    expect(labelOf(rows, 29)).toBe(stating(이빔장비, "2026-12-08", 아무도, "#29").spelled);
    expect(labelOf(rows, 1)).toBe(stating(이빔장비, "2026-12-08", 아무도, "#1").spelled);
  });

  /**
   * Nothing to say is one answer and not three. A designer who has chosen
   * nothing, a window that closed under a choice already made, and a picker
   * offering none all leave this line unsaid.
   */
  it("says nothing where there is no chosen window to name", () => {
    const rows = [이빔({ id: 29, beamCurrentNa: 2 })];
    expect(labelOf(rows, null)).toBe(null);
    expect(labelOf(rows, 7)).toBe(null);
    expect(labelOf([], 29)).toBe(null);
  });

  /** Every part of it off the dictionary and the person's own name, the rung included. */
  it("spells the machine and the facts in the reader's language", () => {
    expect(
      chosenSlotLabel(
        [
          이빔({ id: 29, beamCurrentNa: 20, census: loadings(2) }),
          이빔({ id: 1, beamCurrentNa: 20, census: loadings(1) }),
        ],
        1,
        en,
        "en",
      ),
    ).toBe(
      stating(
        en("betaSlotsStepEbeamLitho"),
        "2026-12-08",
        en("betaSlotsOwnerNobody"),
        "20 nA",
        `${en("betaSlotsLoadingCount")} 1`,
      ).spelled,
    );
  });
});
