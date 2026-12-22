import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";
import { translate, type DictKey } from "@/lib/i18n";
// Imported directly and not through the module map, because it reads nothing:
// it takes the standing and a translator and returns a string.
import { slotNote } from "./step-commission";

/**
 * Who runs each step of a flow and where its slot stands, as the listing
 * answers both.
 *
 * DRIVEN THROUGH listChips AND NOT THROUGH standingOf, which is private and is
 * not what the spine reads. What this pins is the contract the row has: a step
 * the designer runs says so, a step no window can cover says nothing about
 * slots at all, one that a window could cover and none has says so without
 * inventing a day, and a booked one carries the lab's own date and the key its
 * slot is named by. On screen those are a tint, a blank, a warning-coloured
 * phrase and a sentence.
 *
 * THE TWO AXES ARE ASSERTED TOGETHER, which is unit 147 and is why these
 * expectations hold whole `standing` objects. The pair that used to be
 * unrepresentable is the one the owner asked for: a CVD step he runs himself,
 * which is `runBy: "designer"` and still waiting on the lab's deposition day.
 *
 * The slot and the booking are written in SQL rather than through
 * lib/beta/bookings.ts on purpose. The booking gate measures a layout against a
 * requirement set, which is a different unit's contract entirely, and a test
 * that had to satisfy it would be pinned to the fit rules as well as to the
 * read under test. The columns are the schema's own, and 0010's two UNIQUE
 * subject columns under one exclusive CHECK are what the read relies on.
 */

let fixture: MigratedDb;
let mod: {
  listChips: typeof import("./flows").listChips;
  runFlowCommand: typeof import("./flows").runFlowCommand;
};

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `이름 ${username}`,
    displayNameEn: `Person ${username}`,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

/**
 * An e-beam day the lab opened by hand, which is named after its step type.
 *
 * It took a stored UTC `startsAt` and sliced ten characters off it for
 * `placed_for_date`, which is the slice the spine's own date used to come out of
 * and the one unit 148 removed. Both are the lab's calendar date now, so this
 * takes one.
 */
function insertEbeamWindow(openedBy: number, onDate: string, placedBy: string | null): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na,
                            requirement_set, placed_by_timetable, placed_for_date)
         VALUES (?, 'ebeam_litho', ?, 180, 5, 'kanc_ebeam_v1', ?, ?)`,
      )
      .run(
        // 0025 pairs the two: a placed slot has no opener and a hand-opened one
        // has no timetable, and the CHECK refuses anything else.
        placedBy === null ? openedBy : null,
        onDate,
        placedBy,
        placedBy === null ? null : onDate,
      ).lastInsertRowid,
  );
}

/**
 * A day the lab will get to a deposition or a dicing run, which is the `date`
 * schedule and carries no clock time at all.
 *
 * Takes the timetable rather than defaulting it, because which standing run
 * placed the day is the whole of what tells LP oxide from PE oxide: both place
 * a `cvd` slot, so the step type cannot.
 */
function insertDateSlot(stepType: "cvd" | "dicing", timetable: string, onDate: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, placed_by_timetable, placed_for_date)
         VALUES (NULL, ?, ?, ?, ?)`,
      )
      .run(stepType, onDate, timetable, onDate).lastInsertRowid,
  );
}

function bookCommission(commissionId: number, slotId: number, bookedBy: number): void {
  fixture.db
    .prepare(
      `INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 60)`,
    )
    .run(commissionId, slotId, bookedBy);
}

/**
 * The other of 0010's two subjects, and the one the listing could not see at
 * all before unit 147. A date slot rations nothing, so the booking reserves no
 * minutes and the trigger on `bookings` refuses a figure here.
 */
function bookStep(stepId: number, slotId: number, bookedBy: number): void {
  fixture.db
    .prepare(`INSERT INTO bookings (flow_step_id, slot_id, booked_by) VALUES (?, ?, ?)`)
    .run(stepId, slotId, bookedBy);
}

/**
 * The operator withdrawing a window, as the one column that says so.
 *
 * `datetime('now')` AND NOT A LITERAL, which is this repo's second gate rather
 * than a style: a written-down timestamp is a test that expires, and
 * `test:web:clock` walks the suite 900 days ahead to find exactly that. 0006's
 * CHECK accepts only what `strftime` reproduces, so the function is also the
 * one form that cannot be spelled wrong.
 *
 * Written in SQL, for the reason this file's header gives about the slot and the
 * booking: the real close route is `POST /api/beta/slots {"type":"close"}`, and
 * reaching it from here would pin this read to the operator grant and to the
 * route's own session shape. The HTTP path is driven in verification instead.
 */
function closeSlot(slotId: number): void {
  fixture.db.prepare(`UPDATE slots SET closed_at = datetime('now') WHERE id = ?`).run(slotId);
}

function commissionIdOf(chipId: number): number {
  const row = fixture.db
    .prepare(`SELECT commission_id AS id FROM flow_steps WHERE chip_id = ? AND commission_id IS NOT NULL`)
    .get(chipId) as { id: number };
  return row.id;
}

function stepIdAt(chipId: number, position: number): number {
  const row = fixture.db
    .prepare(`SELECT id FROM flow_steps WHERE chip_id = ? AND position = ?`)
    .get(chipId, position) as { id: number };
  return row.id;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const flows = await import("./flows");
  mod = { listChips: flows.listChips, runFlowCommand: flows.runFlowCommand };
});

afterEach(() => {
  fixture.close();
});

const DESIGNER_NO_SLOT = { runBy: "designer", slot: { at: "none" } } as const;
const DESIGNER_UNBOOKED = { runBy: "designer", slot: { at: "unbooked" } } as const;
const LAB_UNBOOKED = { runBy: "lab", slot: { at: "unbooked" } } as const;

/**
 * Two of the designer's own steps, then a commission, then one more of their
 * own, which is the shape the owner's commissioned chips actually have. The
 * last one is a CVD, which is the step type that made one union into two axes.
 */
function mixedChip(designer: ActiveCaller, name: string): number {
  const chip = mod.runFlowCommand(designer, {
    type: "create_chip",
    name,
    layoutId: null,
    ebeamMode: "commissioned",
    substrate: { kind: "typed", text: "SiN300" },
  });
  const chipId = (chip.chip as { id: number }).id as never;
  mod.runFlowCommand(designer, { type: "add_step", chipId, stepType: "chip_prep", atPosition: 1 });
  mod.runFlowCommand(designer, { type: "add_step", chipId, stepType: "cleaning", atPosition: 2 });
  mod.runFlowCommand(designer, { type: "add_commission", chipId, atPosition: 3 });
  // 4 and not 6: a position counts blocks, and the commission is one block.
  mod.runFlowCommand(designer, { type: "add_step", chipId, stepType: "cvd", atPosition: 4 });
  return chipId as unknown as number;
}

/** A chip its designer runs end to end, with the two step types a window covers on it. */
function selfRunChip(designer: ActiveCaller, name: string, stepTypes: readonly string[]): number {
  const chip = mod.runFlowCommand(designer, {
    type: "create_chip",
    name,
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  });
  const chipId = (chip.chip as { id: number }).id as never;
  for (const [index, stepType] of stepTypes.entries()) {
    mod.runFlowCommand(designer, { type: "add_step", chipId, stepType, atPosition: index + 1 } as never);
  }
  return chipId as unknown as number;
}

describe("what the spine knows about who runs a step", () => {
  /**
   * The axis that decides the band behind a segment, which is 의뢰 공정 and
   * nothing else. The CVD at the end answers `designer` even though the lab
   * runs the tool, because the band is about whose step it is.
   */
  it("says the designer runs every step that is not a commission member", () => {
    const designer = insertPerson("designer_self");
    mixedChip(designer, "칩 혼합");

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing.runBy)).toEqual([
      "designer",
      "designer",
      "lab",
      "lab",
      "lab",
      "designer",
    ]);
  });

  /**
   * A clean and a chip prep are run by no window this lab opens, so a 슬롯
   * 미지정 on either would warn about something nobody owes. This is the state
   * `at: "none"` exists for and the easiest one to lose: before the split it
   * was spelled `self`, the same word as "the designer runs it", and a CVD step
   * breaks that folding in both directions at once.
   */
  it("says nothing about a slot for a step type no window covers", () => {
    const designer = insertPerson("designer_clean");
    mixedChip(designer, "칩 세정");

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.slice(0, 2).map((step) => step.standing)).toEqual([
      DESIGNER_NO_SLOT,
      DESIGNER_NO_SLOT,
    ]);
  });

  /**
   * The case a designer is in for as long as it takes them to find a window,
   * and the one that must not print a date. There is no day to print, and a row
   * that invented one would be the listing telling them the lab had committed.
   */
  it("says a commission has no slot rather than inventing a date", () => {
    const designer = insertPerson("designer_waiting");
    mixedChip(designer, "칩 대기");

    const commissioned = mod
      .listChips(designer)[0]
      .steps.filter((step) => step.standing.runBy === "lab");

    expect(commissioned).toHaveLength(3);
    for (const step of commissioned) expect(step.standing).toEqual(LAB_UNBOOKED);
  });

  /**
   * `CVD랑 다이싱은 직접공정이어도 슬롯지정 가능해야함.` The pair that had no
   * seat in the old union: the designer's own step, waiting on the lab's day.
   */
  it("warns that a self-run CVD or dicing step has no slot yet", () => {
    const designer = insertPerson("designer_own_cvd");
    selfRunChip(designer, "칩 직접 증착", ["cleaning", "cvd", "dicing"]);

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing)).toEqual([
      DESIGNER_NO_SLOT,
      DESIGNER_UNBOOKED,
      DESIGNER_UNBOOKED,
    ]);
  });

  /**
   * All three members at once, which is what makes the tint a band rather than
   * a mark: one booking covers the body, so one date reaches every step of it.
   */
  it("gives every member of a booked commission the lab's date and the slot's name", () => {
    const designer = insertPerson("designer_booked");
    const chipId = mixedChip(designer, "칩 예약");
    const slot = insertEbeamWindow(designer.userId, "2026-11-24", null);
    bookCommission(commissionIdOf(chipId), slot, designer.userId);

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing)).toEqual([
      DESIGNER_NO_SLOT,
      DESIGNER_NO_SLOT,
      { runBy: "lab", slot: { at: "booked", labDate: "2026-11-24", slotLabelKey: "betaSlotsStepEbeamLitho" } },
      { runBy: "lab", slot: { at: "booked", labDate: "2026-11-24", slotLabelKey: "betaSlotsStepEbeamLitho" } },
      { runBy: "lab", slot: { at: "booked", labDate: "2026-11-24", slotLabelKey: "betaSlotsStepEbeamLitho" } },
      DESIGNER_UNBOOKED,
    ]);
  });

  /**
   * THE WHOLE OF UNIT 147'S DATA DEFECT, DRIVEN. A CVD booking is keyed on
   * `flow_step_id`, so the listing's one join on `commission_id` could never
   * reach it and the step said nothing however firmly the lab had committed.
   *
   * LP AND PE IN ONE TEST, because that is why the name comes from the
   * timetable rather than from the step type. `"LP oxide"/"PE oxide"` is the
   * owner's own wording and both runs place a `cvd` slot, so a reading off the
   * step type would call both of these CVD and tell him nothing.
   */
  it("gives a step booked by flow_step_id the lab's date and the timetable's name", () => {
    const designer = insertPerson("designer_cvd_booked");
    const chipId = selfRunChip(designer, "칩 산화막", ["cvd", "cvd", "dicing"]);

    bookStep(
      stepIdAt(chipId, 1),
      insertDateSlot("cvd", "cvd_oxide_lp", "2026-12-02"),
      designer.userId,
    );
    bookStep(
      stepIdAt(chipId, 2),
      insertDateSlot("cvd", "cvd_oxide_pe", "2026-12-09"),
      designer.userId,
    );
    bookStep(
      stepIdAt(chipId, 3),
      insertDateSlot("dicing", "chip_dicing", "2026-12-11"),
      designer.userId,
    );

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing)).toEqual([
      {
        runBy: "designer",
        slot: { at: "booked", labDate: "2026-12-02", slotLabelKey: "betaSlotsTimetableCvdOxideLp" },
      },
      {
        runBy: "designer",
        slot: { at: "booked", labDate: "2026-12-09", slotLabelKey: "betaSlotsTimetableCvdOxidePe" },
      },
      {
        runBy: "designer",
        slot: { at: "booked", labDate: "2026-12-11", slotLabelKey: "betaSlotsTimetableChipDicing" },
      },
    ]);
  });

  /**
   * D247, THE SELF-RUN HALF, WHICH IS THE PART THAT WAS NEW. A CVD step the
   * designer booked themselves into a window the operator then closed. Before
   * this the row read `booked` and the listing told them a date the lab had
   * taken back.
   *
   * THE OTHER TWO BOOKINGS OF THE SAME CHIP ARE IN THE CASE ON PURPOSE. A fix
   * that answered `withdrawn` off anything but this slot's own column would
   * repaint the dicing step beside it, and a filter on the join would have
   * dropped the closed window and made the first step read `unbooked`. One
   * expectation holding all three is what separates those.
   */
  it("says a self-run booking is withdrawn once the operator closes its window", () => {
    const designer = insertPerson("designer_withdrawn_cvd");
    const chipId = selfRunChip(designer, "칩 철회", ["cvd", "cvd", "dicing"]);

    const closed = insertDateSlot("cvd", "cvd_oxide_lp", "2026-12-02");
    bookStep(stepIdAt(chipId, 1), closed, designer.userId);
    bookStep(
      stepIdAt(chipId, 2),
      insertDateSlot("cvd", "cvd_oxide_pe", "2026-12-09"),
      designer.userId,
    );
    bookStep(
      stepIdAt(chipId, 3),
      insertDateSlot("dicing", "chip_dicing", "2026-12-11"),
      designer.userId,
    );
    closeSlot(closed);

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing)).toEqual([
      {
        runBy: "designer",
        slot: { at: "withdrawn", labDate: "2026-12-02", slotLabelKey: "betaSlotsTimetableCvdOxideLp" },
      },
      {
        runBy: "designer",
        slot: { at: "booked", labDate: "2026-12-09", slotLabelKey: "betaSlotsTimetableCvdOxidePe" },
      },
      {
        runBy: "designer",
        slot: { at: "booked", labDate: "2026-12-11", slotLabelKey: "betaSlotsTimetableChipDicing" },
      },
    ]);
  });

  /**
   * D247's older half, which the debt row says the commission side has had since
   * before unit 147. One booking covers the body, so withdrawing the window
   * withdraws it from all three members at once, exactly as booking it reached
   * all three.
   *
   * The designer's own steps either side are unmoved, which is what says the
   * third state is about the slot axis and leaves `runBy` alone.
   */
  it("withdraws every member of a commission whose window closed", () => {
    const designer = insertPerson("designer_withdrawn_body");
    const chipId = mixedChip(designer, "칩 의뢰 철회");
    const slot = insertEbeamWindow(designer.userId, "2026-11-24", null);
    bookCommission(commissionIdOf(chipId), slot, designer.userId);
    closeSlot(slot);

    const steps = mod.listChips(designer)[0].steps;
    const withdrawn = {
      runBy: "lab",
      slot: { at: "withdrawn", labDate: "2026-11-24", slotLabelKey: "betaSlotsStepEbeamLitho" },
    };

    expect(steps.map((step) => step.standing)).toEqual([
      DESIGNER_NO_SLOT,
      DESIGNER_NO_SLOT,
      withdrawn,
      withdrawn,
      withdrawn,
      DESIGNER_UNBOOKED,
    ]);
  });

  /**
   * THE BOOKING ROW IS NOT WHAT CHANGED, AND THIS IS THE CASE THAT SAYS SO.
   * 0006 made closing a tombstone so the reference could not dangle and 0009
   * keeps a closed slot's bookings, so a reading that deleted or ignored the row
   * would be a different unit's bug wearing this one's sentence.
   */
  it("leaves the booking row and its reserved minutes alone", () => {
    const designer = insertPerson("designer_withdrawn_row");
    const chipId = mixedChip(designer, "칩 묘비");
    const slot = insertEbeamWindow(designer.userId, "2026-11-24", null);
    bookCommission(commissionIdOf(chipId), slot, designer.userId);
    closeSlot(slot);

    void mod.listChips(designer);

    expect(
      fixture.db
        .prepare(`SELECT slot_id, reserved_minutes FROM bookings WHERE commission_id = ?`)
        .get(commissionIdOf(chipId)),
    ).toEqual({ slot_id: slot, reserved_minutes: 60 });
  });

  /**
   * One row per step whatever the joins reach, which is what the three LEFT
   * JOINs are argued for in flows.ts. Both subject columns are UNIQUE under one
   * exclusive CHECK, so neither join can match twice; this is the case where
   * both of them match something on one chip at once.
   */
  it("keeps one spine entry per step with both kinds of booking in play", () => {
    const designer = insertPerson("designer_both");
    const chipId = mixedChip(designer, "칩 둘다");
    bookCommission(
      commissionIdOf(chipId),
      insertEbeamWindow(designer.userId, "2026-11-24", null),
      designer.userId,
    );
    bookStep(
      stepIdAt(chipId, 6),
      insertDateSlot("cvd", "cvd_oxide_lp", "2026-12-02"),
      designer.userId,
    );

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(steps[5].standing).toEqual({
      runBy: "designer",
      slot: { at: "booked", labDate: "2026-12-02", slotLabelKey: "betaSlotsTimetableCvdOxideLp" },
    });
  });

  /**
   * A CASE RETIRED HERE BECAUSE THE STATE IT GUARDED CANNOT EXIST, and the
   * sentence stays so nobody writes it again.
   *
   * It was `reads the lab's date and not the stored UTC day`, and it booked a
   * commission into an e-beam slot stored at 15:30 UTC, which is half past
   * midnight the next day in the lab. The spine had to convert, and slicing the
   * stored text instead put the designer's evening on the wrong day one evening
   * in three. Unit 148 made a slot's day a column, so the spine reads the
   * column, and asking this file about it now means passing a day in and
   * expecting the same day back.
   *
   * The conversion still happens exactly once, in 0043, which turned every
   * stored instant into a day. It is graded per row by
   * scripts/check-slot-day-migration.ts and held across the lab's midnight by
   * schema-slots.test.ts, which inserts at an old version and reads back after
   * the migration. That is where this case went rather than where it stopped
   * mattering.
   */

  /**
   * A placed slot is named after the run that put it there rather than after
   * its step type, which is the distinction SlotCard.tsx exists to carry: two
   * oxide runs place the same step type and only the timetable tells them
   * apart. The e-beam run's own label happens to be its step type's today,
   * which is a fact about that one row of SLOT_TIMETABLES and not about this
   * read, so the key is asserted rather than the string.
   */
  it("names a placed slot after the timetable that placed it", () => {
    const designer = insertPerson("designer_placed");
    const chipId = mixedChip(designer, "칩 배치");
    const slot = insertEbeamWindow(designer.userId, "2026-11-24", "ebeam_window");
    bookCommission(commissionIdOf(chipId), slot, designer.userId);

    expect(mod.listChips(designer)[0].steps[2].standing).toEqual({
      runBy: "lab",
      slot: { at: "booked", labDate: "2026-11-24", slotLabelKey: "betaSlotsStepEbeamLitho" },
    });
  });

  /**
   * A self-run chip has no commission at all, so nothing on it can be run by
   * the lab. This is the row the listing must render exactly as it did before
   * unit 93, and the loose exposure in the middle is why `슬롯 미지정` is not
   * simply "this step type has a window". An e-beam window takes a commission,
   * so there is nothing here for the designer to book and a warning would be
   * about an impossibility.
   */
  it("says designer and no slot for every step of a chip run end to end", () => {
    const designer = insertPerson("designer_own");
    selfRunChip(designer, "칩 직접", ["resist_coating", "ebeam_litho", "etch"]);

    const steps = mod.listChips(designer)[0].steps;

    expect(steps.map((step) => step.standing)).toEqual([
      DESIGNER_NO_SLOT,
      DESIGNER_NO_SLOT,
      DESIGNER_NO_SLOT,
    ]);
  });
});

/**
 * THE BOOKED NOTE IS ONE FACT AND HAS TO READ AS ONE, WHICH IS D338.
 *
 * `.spine-peek` draws this beside the step's own name with a `·` between them,
 * so a break in the middle of the note reads as the end of a fact and the start
 * of another. It was composed with plain spaces, and at its longest the lab can
 * produce `2026-12-16 LP Oxide 500nm 증착 슬롯 예약됨`: seven break
 * opportunities in one fact.
 *
 * ASSERTED ON THE BYTES, BECAUSE THE BYTES ARE THE BEHAVIOUR HERE. There is no
 * breaking without them, and the band this lands in is drawn only while a dot
 * is pointed at or focused, so the resting page cannot be read for it. The
 * figures in `slotNote`'s own docblock are what say why the joins are bound and
 * the machine's name is not.
 *
 * THE MACHINE'S OWN NAME STAYS BREAKABLE and that is the half worth pinning,
 * because `unbroken` on the whole note is the trap: it would make the longest
 * composition one token against a 236px record at 320.
 */
describe("the note a booked step's spine band draws", () => {
  const NBSP = String.fromCharCode(0xa0);

  it("binds the date, the machine and the verdict, and leaves the machine's name breakable", () => {
    const note = slotNote(
      { at: "booked", labDate: "2026-12-16", slotLabelKey: "betaSlotsTimetableCvdOxideLp" },
      (key: DictKey) => translate(key, "ko"),
    );

    expect(note?.text).toBe(`2026-12-16${NBSP}LP Oxide 500nm 증착${NBSP}슬롯${NBSP}예약됨`);
    // Three plain spaces left in the whole note and all three inside the
    // machine's name, which is the half that has to stay breakable.
    expect(note?.text.split(" ").length, "the machine's name keeps its own spaces").toBe(4);
    expect(note?.text.split(NBSP).length, "the three parts are bound").toBe(4);
  });

  /** A booked step is settled, so the warning hue stays for the gap that is actually open. */
  it("does not warn", () => {
    const note = slotNote(
      { at: "booked", labDate: "2026-12-16", slotLabelKey: "betaSlotsStepDicing" },
      (key: DictKey) => translate(key, "ko"),
    );

    expect(note?.warn).toBe(false);
  });
});

/**
 * THE THREE READINGS, PINNED APART, WHICH IS WHAT D247 ASKED FOR PAST THE READ
 * ITSELF. The withdrawn note has a neighbour on each side it could collapse
 * into, and each collapse is a sentence the owner ruled out by name: reusing
 * `슬롯 미지정` tells a designer to go and book something they have already
 * booked, and keeping `슬롯 예약됨` is the defect. Both would still typecheck and
 * both would still render, so the thing that fails on them is this file.
 *
 * ON THE PHRASES AND NOT ON THE KEYS, because what must differ is what a
 * designer reads. Two keys holding one string is the same defect to them.
 */
describe("the three things the spine can say about a slot", () => {
  const NBSP = String.fromCharCode(0xa0);
  const ko = (key: DictKey) => translate(key, "ko");
  const WITHDRAWN = {
    at: "withdrawn",
    labDate: "2026-12-16",
    slotLabelKey: "betaSlotsTimetableCvdOxideLp",
  } as const;

  it("says something different for each of them", () => {
    const texts = [
      slotNote({ at: "unbooked" }, ko)?.text,
      slotNote({ ...WITHDRAWN, at: "booked" }, ko)?.text,
      slotNote(WITHDRAWN, ko)?.text,
    ];

    expect(new Set(texts).size, "three states, three phrases").toBe(3);
    expect(slotNote({ at: "none" }, ko)).toBeNull();
  });

  /**
   * The date is the designer's handle on which window the lab took back, so it
   * is the one piece of the booked sentence that must survive into the withdrawn
   * one. The machine's name comes with it for the reason the booked note gives:
   * both oxide runs place a `cvd` slot, so the date alone does not say which run
   * it was.
   */
  it("keeps the day and the window's name on the withdrawn one", () => {
    const note = slotNote(WITHDRAWN, ko);

    expect(note?.text).toContain("2026-12-16");
    expect(note?.text).toContain("LP Oxide 500nm 증착");
    expect(note?.text).not.toContain(translate("betaChipsSlotBooked", "ko"));
    expect(note?.text).not.toBe(translate("betaChipsUnslotted", "ko"));
  });

  /**
   * A withdrawn booking is a gap, so it takes the hue, and that is the half of
   * `SlotNote.warn` that moved. The booked reading beside it did not, which is
   * what keeps the hue worth anything.
   */
  it("warns on the withdrawn one and not on the booked one", () => {
    expect(slotNote(WITHDRAWN, ko)?.warn).toBe(true);
    expect(slotNote({ ...WITHDRAWN, at: "booked" }, ko)?.warn).toBe(false);
    expect(slotNote({ at: "unbooked" }, ko)?.warn).toBe(true);
  });

  /**
   * The joins either side of the verdict are bound on both readings, which is
   * D338's rule and is what stops a `·` band reading one fact as two. The
   * verdict's own words are breakable here and are not on the booked note,
   * which `slotNote`'s docblock argues from the placeholder key's length rather
   * than from the shape.
   */
  it("binds the withdrawn note's date and machine to the verdict", () => {
    const note = slotNote(WITHDRAWN, ko);

    expect(note?.text.split(NBSP)[0]).toBe("2026-12-16");
    expect(note?.text.split(NBSP)[1]).toBe("LP Oxide 500nm 증착");
  });
});
