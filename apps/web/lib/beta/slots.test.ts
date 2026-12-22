import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ExposureKind } from "./exposure-alignment";
import { requirementSet } from "./slot-requirements";
import type { RationedDay } from "./slot-schedule";
import { BEAM_CURRENTS_NA, SLOT_STEP_TYPES, STEP_TYPE_RULES, type SlotStepType } from "./slot-step-types";
import type { ActiveCaller } from "./session";
import type { Slot, SlotDraft } from "./slots";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The slots module against a real migrated database, so the registry below and
 * the CHECK constraints in 0006_slots.sql are exercised against each other
 * rather than against a hand-written schema that could drift from both.
 */

type Modules = {
  listOpenSlots: typeof import("./slots").listOpenSlots;
  listClosedSlotsFor: typeof import("./slots").listClosedSlotsFor;
  openSlot: typeof import("./slots").openSlot;
  editSlot: typeof import("./slots").editSlot;
  closeSlot: typeof import("./slots").closeSlot;
  runSlotCommand: typeof import("./slots").runSlotCommand;
  slotCommandSchema: typeof import("./slots").slotCommandSchema;
};

let fixture: MigratedDb;
let mod: Modules;

function insertPerson(username: string, isSlotOperator: boolean): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  if (isSlotOperator) {
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(id, id);
  }
  return {
    userId: id,
    username,
    displayName: `이름 ${username}`,
    displayNameEn: `Person ${username}`,
    status: "active",
    office: "none",
    isSlotOperator,
  } as unknown as ActiveCaller;
}

/** The lab day every fixture here is written for, and the allowance an e-beam day gives. */
const DAY = "2026-11-24";
const RATIONED = { duration_minutes: 240, on_date: DAY };
const UNRATIONED = { duration_minutes: null, on_date: DAY };

/**
 * A row inserted through SQL, rationed or not according to its step type.
 *
 * Schedule-aware on purpose, so a test that loops over the three step types
 * gives the e-beam an allowance and the other two none without saying so at
 * every call site. 0043's pairing refuses the mismatch, which is what several of
 * these tests are checking, so a helper that wrote an allowance for all three
 * would make every loop fail for the same reason.
 */
function insertSlotRow(openedBy: number, overrides: Record<string, unknown> = {}): number {
  const stepType = (overrides.step_type as SlotStepType | undefined) ?? "ebeam_litho";
  const row = {
    opened_by: openedBy,
    step_type: stepType,
    ...(STEP_TYPE_RULES[stepType].schedule === "rationed" ? RATIONED : UNRATIONED),
    beam_current_na: STEP_TYPE_RULES[stepType].beamCurrent === "required" ? 5 : null,
    // Nobody's answer by default, which is every e-beam row opened before 0025
    // and is the state that rations no seats.
    ebeam_loading_count: null,
    operator_memo: null,
    requirement_set: STEP_TYPE_RULES[stepType].requirementSets[0] ?? null,
    closed_at: null,
    ...overrides,
  };
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date,
                            beam_current_na, ebeam_loading_count, operator_memo,
                            requirement_set, closed_at)
         VALUES (@opened_by, @step_type, @duration_minutes, @on_date,
                 @beam_current_na, @ebeam_loading_count, @operator_memo,
                 @requirement_set, @closed_at)`,
      )
      .run(row).lastInsertRowid,
  );
}

const RATIONED_DRAFT: RationedDay = {
  kind: "rationed",
  onDate: DAY,
  durationMinutes: 240,
};

/** A valid e-beam draft, already in stored UTC, which openSlot and editSlot both take. */
function draftOf(overrides: Partial<SlotDraft> = {}): SlotDraft {
  return {
    stepType: "ebeam_litho",
    schedule: RATIONED_DRAFT,
    beamCurrentNa: 5,
    ebeamLoadingCount: null,
    operatorMemo: null,
    requirementSet: "kanc_ebeam_v1",
    inChargeUserId: null,
    ...overrides,
  };
}

/** The same draft with one of the window's own numbers changed, which is most of what these tests vary. */
function rationedDraft(window: Partial<Omit<RationedDay, "kind">>, overrides: Partial<SlotDraft> = {}): SlotDraft {
  return draftOf({ ...overrides, schedule: { ...RATIONED_DRAFT, ...window } });
}

/** A date-only draft, for the two step types that take one. */
function dateDraft(overrides: Partial<SlotDraft> = {}): SlotDraft {
  return {
    stepType: "cvd",
    schedule: { kind: "unrationed", onDate: "2026-11-24" },
    beamCurrentNa: null,
    ebeamLoadingCount: null,
    operatorMemo: null,
    requirementSet: null,
    inChargeUserId: null,
    ...overrides,
  };
}

/** A slot's rationed day, or a failure that names the slot, so an assertion about minutes reads as one line. */
function rationedOf(slot: Slot): RationedDay {
  if (slot.schedule.kind !== "rationed") throw new Error(`slot ${slot.id} rations nothing`);
  return slot.schedule;
}

/**
 * The same draft as it arrives on the wire.
 *
 * It used to differ from the stored form, because the operator typed a wall
 * clock and the column held UTC. Both sides carry the lab's calendar date now,
 * so this is the stored draft with the command's own fields on it.
 */
function wireDraft() {
  return {
    type: "open",
    stepType: "ebeam_litho",
    schedule: { kind: "rationed", onDate: DAY, durationMinutes: 240 },
    beamCurrentNa: 5,
    operatorMemo: "",
    requirementSet: "kanc_ebeam_v1",
    // Both stated, because the edit arm insists on each. The open arm defaults
    // them and the test below that parses an open body without them is the one
    // that holds that difference.
    inChargeUserId: null,
    ebeamLoadingCount: null,
  };
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

function tableNames(): string[] {
  return (
    fixture.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

/**
 * The clock, held at 09:00 in the lab on the day this file's fixtures are
 * written for.
 *
 * WITHOUT IT THIS FILE WAS GREEN BY LUCK, AND UNIT 148 IS WHY THAT IS PAST
 * TENSE. The dates in `RATIONED` and `UNRATIONED` are absolute and were the near
 * future when they were written, and `listOpenSlots` used to drop a slot once
 * its 가용시간 had elapsed from a start instant. The 240-minute window at
 * 2026-11-24 05:00 UTC therefore stopped being an offer at 18:00 in the lab on
 * that day, and seven of these tests assert it is one. Measured by moving this
 * freeze rather than by waiting: at 09:00 in the lab all 68 passed, and the same
 * tree at 18:30 failed seven, across four describes.
 *
 * The cut is now the slot's own day, so a fixture dated 2026-11-24 is an offer
 * at every hour of 2026-11-24 and at none of the 25th. The freeze stays for two
 * reasons that outlive the defect it was bought for. It pins which lab day
 * `labToday()` answers, so the fixtures' absolute dates keep meaning "today"
 * however long this file lives. And it is what lets the sweep below move the
 * clock deliberately across a whole lab day and read a different answer at each
 * reading, which is the only way to show that the cut holds all day rather than
 * at whatever hour the machine happens to be at.
 *
 * slot-placement.test.ts froze its own clock for the same reason and its comment
 * carries what that cost. What it could not freeze was SQLite's, which
 * STILL_A_RUN used to ask for the time; there is one clock now and it comes from
 * the caller, so a freeze here reaches the whole cut.
 *
 * The tests that assert the cut itself set the time explicitly rather than
 * reading this one, because the hour under test is the subject there.
 *
 * Only `Date` is faked, as there, because faking the timers would stop anything
 * in the write path that waits and nothing here needs a timer to move.
 */
function freezeToMorning(): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T00:00:00.000Z"));
}

beforeEach(async () => {
  freezeToMorning();
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const slots = await import("./slots");
  mod = {
    listOpenSlots: slots.listOpenSlots,
    listClosedSlotsFor: slots.listClosedSlotsFor,
    openSlot: slots.openSlot,
    editSlot: slots.editSlot,
    closeSlot: slots.closeSlot,
    runSlotCommand: slots.runSlotCommand,
    slotCommandSchema: slots.slotCommandSchema,
  };
});

afterEach(() => {
  fixture.close();
  vi.useRealTimers();
});

/**
 * The registry is a second statement of the same rules the migration's CHECKs
 * carry. Two statements of one rule drift, and the drift would be invisible:
 * the form would offer a beam-current field the database then refuses. So the
 * registry is checked against the database rather than against itself.
 */
describe("the step-type registry against the schema that enforces it", () => {
  it("covers exactly the step types the column allows", () => {
    insertSlotRow(insertPerson("op_one", true).userId);
    const checked = (
      fixture.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'slots'").get() as { sql: string }
    ).sql;

    for (const stepType of SLOT_STEP_TYPES) expect(checked).toContain(`'${stepType}'`);
    expect(Object.keys(STEP_TYPE_RULES).sort()).toEqual([...SLOT_STEP_TYPES].sort());
  });

  it("agrees with the database about which step types fix a beam current", () => {
    const operator = insertPerson("op_one", true);

    for (const stepType of SLOT_STEP_TYPES) {
      const rule = STEP_TYPE_RULES[stepType];
      const withCurrent = () => insertSlotRow(operator.userId, { step_type: stepType, beam_current_na: 5 });
      const withoutCurrent = () =>
        insertSlotRow(operator.userId, { step_type: stepType, beam_current_na: null });

      if (rule.beamCurrent === "required") {
        expect(withCurrent).not.toThrow();
        expect(withoutCurrent).toThrow(/CHECK constraint failed/);
      } else {
        expect(withoutCurrent).not.toThrow();
        expect(withCurrent).toThrow(/CHECK constraint failed/);
      }
    }
  });

  /**
   * THE SCHEMA MIRROR THAT MATTERS MOST, which is the rule unit 13 added on the
   * axis unit 148 moved it to, checked the way the beam current already was.
   *
   * The registry says which step types ration their day; 0043's pairing says it
   * in SQL; and a step type whose row disagrees is refused. A drift here is the
   * worst kind this table has, because it is invisible: the form would offer a
   * 가용시간 box for a column that refuses the value, or withhold one the column
   * demands, and nothing would fail until an operator pressed save.
   */
  it("agrees with the database about which step types ration their day", () => {
    const operator = insertPerson("op_one", true);

    for (const stepType of SLOT_STEP_TYPES) {
      const asWindow = () => insertSlotRow(operator.userId, { step_type: stepType, ...RATIONED });
      const asDate = () => insertSlotRow(operator.userId, { step_type: stepType, ...UNRATIONED });

      if (STEP_TYPE_RULES[stepType].schedule === "rationed") {
        expect(asWindow).not.toThrow();
        expect(asDate).toThrow(/CHECK constraint failed/);
      } else {
        expect(asDate).not.toThrow();
        expect(asWindow).toThrow(/CHECK constraint failed/);
      }
    }
  });

  /**
   * The six settings the owner named, against the column that stores them. The
   * set is closed now, so a current the registry does not list has no business
   * reaching the column and a current the column refuses has no business being
   * in the registry.
   */
  it("agrees with the database about which beam currents exist", () => {
    const operator = insertPerson("op_one", true);

    for (const na of BEAM_CURRENTS_NA) {
      expect(() => insertSlotRow(operator.userId, { beam_current_na: na })).not.toThrow();
    }
    for (const na of [0.1, 0.4, 3, 15, 25]) {
      expect(() => insertSlotRow(operator.userId, { beam_current_na: na })).toThrow(
        /CHECK constraint failed: beam_current_na/,
      );
    }
  });

  it("agrees with the database about which requirement sets each step type may carry", () => {
    const operator = insertPerson("op_one", true);

    for (const stepType of SLOT_STEP_TYPES) {
      const rule = STEP_TYPE_RULES[stepType];
      for (const name of rule.requirementSets) {
        expect(() =>
          insertSlotRow(operator.userId, { step_type: stepType, requirement_set: name }),
        ).not.toThrow();
        expect(requirementSet(name).name).toBe(name);
      }
      if (rule.requirementSets.length === 0) {
        expect(() =>
          insertSlotRow(operator.userId, { step_type: stepType, requirement_set: "kanc_ebeam_v1" }),
        ).toThrow(/CHECK constraint failed/);
      }
    }
  });
});

describe("the open-slot listing a designer reads", () => {
  it("gives a designer every open slot, soonest first, whoever opened it", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    insertSlotRow(operator.userId, { on_date: "2026-11-26" });
    insertSlotRow(operator.userId, { on_date: "2026-11-24" });

    expect(mod.listOpenSlots(designer).map((slot) => slot.schedule.onDate)).toEqual([
      "2026-11-24",
      "2026-11-26",
    ]);
  });

  /**
   * TWO SLOTS ON ONE DAY COME BACK IN A STABLE ORDER, which is the question the
   * hour used to answer and nothing else did.
   *
   * `soonestFirst` sorts on the day and breaks the tie on the slot's own id, so
   * the order is the order the lab opened them in. It is asserted here rather
   * than left to whatever the query returns, because the comparator is the only
   * thing deciding it and SQLite's row order is not a promise.
   */
  it("keeps two slots of one day in the order they were opened", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    const first = insertSlotRow(operator.userId, { operator_memo: "opened first" });
    const second = insertSlotRow(operator.userId, { operator_memo: "opened second" });

    expect(first).toBeLessThan(second);
    expect(mod.listOpenSlots(designer).map((slot) => slot.operatorMemo)).toEqual([
      "opened first",
      "opened second",
    ]);
  });

  /**
   * ONE KEY ACROSS EVERY STEP TYPE, which is what the two members sharing
   * `onDate` bought.
   *
   * This case used to argue that a date slot sorts to the start of its lab day
   * so that it comes before a window running at 14:00 on the same day, and that
   * a naive `ORDER BY` over the two columns would be wrong rather than merely
   * arbitrary: the window's stored `2026-11-24 05:00:00` sorts before the text
   * `2026-11-25`. Both members hold a `YYYY-MM-DD` now, so there is one key, it
   * compares chronologically as text, and the lab's offset is nowhere in the
   * comparison.
   *
   * What the case still has to show is that nothing about a slot's step type
   * reaches the order. The e-beam and the dicing slot share the 24th and come
   * back in the order they were opened; the CVD slot on the 25th comes last
   * whichever process it is.
   */
  it("orders every step type on the lab's day alone", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    insertSlotRow(operator.userId, { on_date: "2026-11-24" });
    insertSlotRow(operator.userId, { step_type: "cvd", ...UNRATIONED, on_date: "2026-11-25" });
    insertSlotRow(operator.userId, { step_type: "dicing", ...UNRATIONED, on_date: "2026-11-24" });

    expect(
      mod.listOpenSlots(designer).map((slot) => [slot.stepType, slot.schedule.onDate]),
    ).toEqual([
      ["ebeam_litho", "2026-11-24"],
      ["dicing", "2026-11-24"],
      ["cvd", "2026-11-25"],
    ]);
  });

  it("reads back everything the designer has to see before booking", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    insertSlotRow(operator.userId, { operator_memo: "5 nA, focus on the Au grid before each field" });

    const [slot] = mod.listOpenSlots(designer);
    expect({
      stepType: slot.stepType,
      schedule: slot.schedule,
      beamCurrentNa: slot.beamCurrentNa,
      operatorMemo: slot.operatorMemo,
      requirementSet: slot.requirementSet,
      openedByMe: slot.openedByMe,
      openedByNames: slot.openedByNames,
      closedAt: slot.closedAt,
    }).toEqual({
      stepType: "ebeam_litho",
      schedule: {
        kind: "rationed",
        onDate: "2026-11-24",
        durationMinutes: 240,
      },
      beamCurrentNa: 5,
      operatorMemo: "5 nA, focus on the Au grid before each field",
      requirementSet: "kanc_ebeam_v1",
      openedByMe: false,
      openedByNames: { displayName: "이름 op_one", displayNameEn: "Person op_one" },
      closedAt: null,
    });
  });

  /** The other shape read back, which carries a day and no window at all. */
  it("reads a date slot back as a date and nothing else", () => {
    const operator = insertPerson("op_one", true);
    insertSlotRow(operator.userId, { step_type: "cvd", ...UNRATIONED });

    const [slot] = mod.listOpenSlots(operator);
    expect(slot.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-24" });
    expect(slot.beamCurrentNa).toBeNull();
    expect(slot.requirementSet).toBeNull();
  });

  it("tells the opener which slots are theirs, which is what earns the controls", () => {
    const first = insertPerson("op_one", true);
    const second = insertPerson("op_two", true);
    insertSlotRow(first.userId);
    insertSlotRow(second.userId, { on_date: "2026-11-26" });

    expect(mod.listOpenSlots(first).map((slot) => slot.openedByMe)).toEqual([true, false]);
    expect(mod.listOpenSlots(second).map((slot) => slot.openedByMe)).toEqual([false, true]);
  });

  it("leaves a closed slot out, because a closed slot is not an offer", () => {
    const operator = insertPerson("op_one", true);
    insertSlotRow(operator.userId, { closed_at: "2026-11-20 01:00:00" });

    expect(mod.listOpenSlots(insertPerson("designer_one", false))).toEqual([]);
  });

  /**
   * THE DEFECT UNIT 148 EXISTS FOR, AS A SWEEP OVER A WHOLE LAB DAY.
   *
   * Measured in production on 2026-11-24: an e-beam slot the lab had opened for
   * that day held `starts_at` 01:00Z, which is 10:00 in the lab, and 30 minutes
   * of 가용시간. `STILL_A_RUN` compared the day against
   * `datetime(starts_at, '+30 minutes')`, so at 10:30 in the lab the slot left
   * the designers' listing and stayed out for the rest of a day the lab was
   * running. Nothing on the card said why, because the hour had already been
   * hidden from it.
   *
   * THE SWEEP IS THE TEST AND A SINGLE HOUR WOULD NOT BE. The old cut passed at
   * 09:00 and failed at 10:31, so an assertion at one frozen hour is an
   * assertion that happens to be on the right side of a boundary. This walks
   * every half hour the lab's own day has, from midnight to half past eleven at
   * night, and the slot has to be there at all of them. Against the old code
   * this fails at 23 of the 48 readings; it is red on the behaviour rather than
   * on the shape of the query.
   *
   * It is also what pins the 가용시간 as NOT being a clock span. 30 minutes is
   * deliberately the smallest allowance the column admits, so if anything ever
   * starts treating the figure as a length on the clock again, this is the case
   * that notices first.
   */
  it("keeps an e-beam day in the listing at every half hour of that day", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    insertSlotRow(operator.userId, {
      on_date: "2026-11-24",
      duration_minutes: 30,
      operator_memo: "the lab is running today",
    });

    // 2026-11-23T15:00Z is midnight on the 24th in the lab, and 48 half hours
    // later is half past eleven that night.
    const labMidnight = Date.parse("2026-11-23T15:00:00.000Z");
    for (let halfHour = 0; halfHour < 48; halfHour += 1) {
      const at = new Date(labMidnight + halfHour * 30 * 60_000);
      vi.setSystemTime(at);
      expect(
        mod.listOpenSlots(designer).map((slot) => slot.operatorMemo),
        at.toISOString(),
      ).toEqual(["the lab is running today"]);
    }
  });

  /**
   * And the far side of the same boundary, which is what says the sweep above
   * is measuring a cut rather than measuring nothing.
   *
   * A slot is an offer for the whole of its day and not a minute longer. The
   * instant the lab's calendar turns over, it is a record.
   */
  it("drops that same day the moment the lab's calendar turns over", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    insertSlotRow(operator.userId, { on_date: "2026-11-24", duration_minutes: 30 });

    // One half hour past the last reading of the sweep above.
    vi.setSystemTime(new Date("2026-11-24T14:30:00.000Z"));
    expect(mod.listOpenSlots(designer)).toHaveLength(1);
    vi.setSystemTime(new Date("2026-11-24T15:00:00.000Z"));
    expect(mod.listOpenSlots(designer)).toEqual([]);
  });

  /**
   * The cut reads the clock the caller handed over and never SQLite's, which is
   * the property unit 144 paid for and this unit kept while deleting half of it.
   *
   * The window arm used to ask SQLite for `datetime('now')`, so one read took
   * the time from the database and the date from JavaScript and nothing could
   * move the two together. There is one clock now, which is `labToday()` bound
   * as a parameter, so the thing worth pinning is that it is bound at all: a
   * later `WHERE on_date >= date('now', '+9 hours')` would pass every other case
   * in this file and fail this one.
   *
   * Six years back is what makes it observable rather than merely plausible.
   * Against the machine's real clock this day is long gone and the listing drops
   * it; against the frozen one it is tomorrow. There is no instant at which both
   * readings agree, so the assertion cannot pass by luck at any hour of any day.
   */
  it("judges a day against the clock its caller handed over, not the machine's", () => {
    const operator = insertPerson("op_one", true);
    vi.setSystemTime(new Date("2020-01-01T00:00:00.000Z"));
    insertSlotRow(operator.userId, { on_date: "2020-01-02", operator_memo: "still ahead" });

    expect(mod.listOpenSlots(insertPerson("designer_one", false)).map((s) => s.operatorMemo)).toEqual([
      "still ahead",
    ]);
  });

  /**
   * ONE CUT FOR BOTH MEMBERS NOW, so this runs over all three step types rather
   * than asserting the e-beam and the oxide runs separately.
   *
   * That is the whole of what the unit changed about this question. The two arms
   * always agreed about the only thing the lab decides, which is the day, and
   * one of them was additionally cutting the day short against an hour nobody
   * had chosen.
   */
  it("drops a slot whose day has gone and keeps today's and tomorrow's, whichever process it is", () => {
    const operator = insertPerson("op_one", true);
    const labDay = (offsetDays: number) =>
      new Date(Date.now() + offsetDays * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 10);

    for (const stepType of SLOT_STEP_TYPES) {
      for (const [offset, memo] of [
        [-1, "gone"],
        [0, "today"],
        [1, "tomorrow"],
      ] as const) {
        insertSlotRow(operator.userId, {
          step_type: stepType,
          on_date: labDay(offset),
          operator_memo: `${stepType} ${memo}`,
        });
      }
    }

    const listed = mod.listOpenSlots(insertPerson("designer_one", false)).map((s) => s.operatorMemo);
    for (const stepType of SLOT_STEP_TYPES) {
      expect(listed, stepType).toContain(`${stepType} today`);
      expect(listed, stepType).toContain(`${stepType} tomorrow`);
      expect(listed, stepType).not.toContain(`${stepType} gone`);
    }
  });

  it("names a CVD slot's missing current as absent rather than as unset", () => {
    const operator = insertPerson("op_one", true);
    insertSlotRow(operator.userId, { step_type: "cvd", ...UNRATIONED });

    const [slot] = mod.listOpenSlots(operator);
    expect(slot.beamCurrentNa).toBeNull();
    expect(STEP_TYPE_RULES[slot.stepType].beamCurrent).toBe("none");
  });
});

describe("the closed-slot listing", () => {
  it("shows an operator their own closed slots and nobody else's", () => {
    const first = insertPerson("op_one", true);
    const second = insertPerson("op_two", true);
    insertSlotRow(first.userId, { closed_at: "2026-11-20 01:00:00" });
    insertSlotRow(second.userId, {
      on_date: "2026-11-26",
      ends_at: "2026-11-26 09:00:00",
      closed_at: "2026-11-21 01:00:00",
    });

    expect(mod.listClosedSlotsFor(first).map((slot) => slot.openedBy)).toEqual([first.userId]);
    expect(mod.listClosedSlotsFor(second).map((slot) => slot.openedBy)).toEqual([second.userId]);
    expect(mod.listClosedSlotsFor(insertPerson("designer_one", false))).toEqual([]);
  });
});

/**
 * 0002 keeps a users row alive through its own deletion so every table that
 * attributes work stays joinable. A slot is such a table, and the listing joins
 * users with no status filter for exactly this case.
 */
describe("a slot whose operator the lab retired", () => {
  it("still renders, with the retired person's name on it", () => {
    const operator = insertPerson("op_one", true);
    insertSlotRow(operator.userId);
    const designer = insertPerson("designer_one", false);

    fixture.db.prepare("DELETE FROM slot_operator_grants WHERE user_id = ?").run(operator.userId);
    fixture.db
      .prepare(
        `UPDATE users SET status = 'deleted', username = NULL, password_hash = NULL,
                          deleted_at = datetime('now') WHERE id = ?`,
      )
      .run(operator.userId);

    const [slot] = mod.listOpenSlots(designer);
    expect(slot.openedByNames?.displayName).toBe("이름 op_one");
  });
});


describe("opening a slot", () => {
  it("records the operator's draft and hands the slot straight back", () => {
    const operator = insertPerson("op_one", true);

    const slot = mod.openSlot(operator as never, {
      stepType: "ebeam_litho",
      schedule: { kind: "rationed", onDate: "2026-11-24", durationMinutes: 240 },
      beamCurrentNa: 5,
      ebeamLoadingCount: 2,
      operatorMemo: "5 nA, focus on the Au grid before each field",
      requirementSet: "kanc_ebeam_v1",
      inChargeUserId: null,
    });

    expect(slot.openedBy).toBe(operator.userId);
    expect(slot.openedByMe).toBe(true);
    expect(slot.closedAt).toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(1);
  });

  /** The other shape, which the owner asked for and which carries a day and nothing else. */
  it("opens a CVD slot that is a date with no window at all", () => {
    const operator = insertPerson("op_one", true);
    const slot = mod.openSlot(operator as never, dateDraft({ operatorMemo: "SiN, 300 nm" }));

    expect(slot.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-24" });
    expect(slot.beamCurrentNa).toBeNull();
    expect(
      countOf(
        `SELECT COUNT(*) AS n FROM slots
          WHERE duration_minutes IS NULL
            AND on_date = '2026-11-24'`,
      ),
    ).toBe(1);
  });

  /**
   * The shape the step type does not take, refused before the pairing CHECK has
   * to. Both directions, because both are states a caller that is not the form
   * could send and neither is a state the column can hold.
   */
  it("refuses an e-beam slot carrying a date and a CVD slot carrying a window", () => {
    const operator = insertPerson("op_one", true);

    expect(() =>
      mod.openSlot(operator as never, draftOf({ schedule: { kind: "unrationed", onDate: "2026-11-24" } })),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(() =>
      mod.openSlot(operator as never, dateDraft({ schedule: RATIONED_DRAFT })),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(0);
  });

  it("refuses an e-beam slot with no current and a CVD slot with one, before the CHECK has to", () => {
    const operator = insertPerson("op_one", true);

    expect(() => mod.openSlot(operator as never, draftOf({ beamCurrentNa: null }))).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(() => mod.openSlot(operator as never, dateDraft({ beamCurrentNa: 5 }))).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(0);
  });

  it("refuses a requirement set the step type does not carry", () => {
    const operator = insertPerson("op_one", true);

    expect(() =>
      mod.openSlot(operator as never, dateDraft({ stepType: "dicing", requirementSet: "kanc_ebeam_v1" })),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
  });

  it("keeps an empty memo as NULL rather than as a blank string", () => {
    const operator = insertPerson("op_one", true);
    const slot = mod.openSlot(operator as never, draftOf({ operatorMemo: null }));

    expect(slot.operatorMemo).toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE operator_memo IS NULL")).toBe(1);
  });
});

describe("the command schema at the boundary", () => {
  /**
   * NOTHING ON THIS PATH IS CONVERTED ANY MORE, which is what unit 148 took out
   * of this layer.
   *
   * This case was `turns the operator's wall clock into the UTC the column
   * stores`, and it parsed `2026-11-24T14:00` into `2026-11-24 05:00:00`. That
   * conversion was the reason `labLocalSchema` existed and the reason the form
   * posted a different shape from the one the column held. The wire now carries
   * the lab's calendar date and so does the column, so what the boundary does to
   * a schedule is check it.
   */
  it("takes a rationed day through as the day and the allowance it states", () => {
    const parsed = mod.slotCommandSchema.parse({
      type: "open",
      stepType: "ebeam_litho",
      schedule: { kind: "rationed", onDate: "2026-11-24", durationMinutes: 240 },
      beamCurrentNa: 5,
      operatorMemo: "  5 nA  ",
      requirementSet: "kanc_ebeam_v1",
    });

    expect(parsed).toEqual({
      type: "open",
      stepType: "ebeam_litho",
      schedule: {
        kind: "rationed",
        onDate: "2026-11-24",
        durationMinutes: 240,
      },
      beamCurrentNa: 5,
      operatorMemo: "5 nA",
      requirementSet: "kanc_ebeam_v1",
      // Neither is in the body above. Opening without naming a 담당자 is a slot
      // with nobody on it, which is what every slot stored before 0024 says too,
      // and opening without a 로딩 횟수 is one nobody has decided, which is what
      // every e-beam slot stored before 0025 says.
      inChargeUserId: null,
      ebeamLoadingCount: null,
    });
  });

  /** The other member, which has always needed no conversion and is now the only shape there is. */
  it("takes an unrationed day through unchanged", () => {
    const parsed = mod.slotCommandSchema.parse({
      type: "open",
      stepType: "cvd",
      schedule: { kind: "unrationed", onDate: "2026-11-24" },
      beamCurrentNa: null,
      operatorMemo: null,
      requirementSet: null,
    });

    expect(parsed).toMatchObject({ schedule: { kind: "unrationed", onDate: "2026-11-24" } });
  });

  it("reads a blank memo as nothing said", () => {
    const parsed = mod.slotCommandSchema.parse({ ...wireDraft(), operatorMemo: "   " });
    expect(parsed).toMatchObject({ operatorMemo: null });
  });

  /**
   * BOTH MEMBERS GO THROUGH ONE DATE RULE, which is `labDateSchema`, and this is
   * the case that says an e-beam day is held to it too.
   *
   * It used to be two rules and two cases. An e-beam draft carried a
   * `datetime-local` and was refused by `labLocalToStoredUtc` for anything that
   * was not a real local date and time; a CVD draft carried a date and was
   * refused by `labDateOf`. The second of those is the only one left, and the
   * round trip inside it is what catches a day the calendar does not have:
   * `Date.UTC` rolls 2026-02-31 into March without complaining, and a slot
   * silently moved to another day is worse than a refused form.
   */
  it("refuses a day the calendar does not have, on the rationed member too", () => {
    const withDay = (onDate: string) => ({
      ...wireDraft(),
      schedule: { ...wireDraft().schedule, onDate },
    });
    expect(mod.slotCommandSchema.safeParse(withDay("tuesday")).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(withDay("2026-02-31")).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(withDay("2026-11-24T14:00")).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(withDay("2026-11-24")).success).toBe(true);
  });

  /**
   * THE HALF-HOUR RULE AT THE BOUNDARY, which is where it is actually enforced.
   * The form's `step` attribute keeps a browser from offering these and 0043's
   * CHECK refuses them at the column, but this is the layer that answers a
   * request, so these are the cases that prove the rule holds for a caller that
   * is not the form.
   *
   * ONE VALUE RATHER THAN TWO. `시작: 시간을 30분단위로 가자` applied to a start
   * instant as well until unit 148, and that half of the rule went with the
   * column. 가용시간 is what the owner asked to be adjustable in half hours and
   * it is what is left.
   */
  it("refuses an allowance that is not a whole number of half hours", () => {
    const withSchedule = (patch: Record<string, unknown>) => ({
      ...wireDraft(),
      schedule: { ...wireDraft().schedule, ...patch },
    });
    expect(mod.slotCommandSchema.safeParse(withSchedule({ durationMinutes: 45 })).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(withSchedule({ durationMinutes: 0 })).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(withSchedule({ durationMinutes: 30 })).success).toBe(true);
    expect(mod.slotCommandSchema.safeParse(withSchedule({ durationMinutes: 240 })).success).toBe(true);
  });

  /** The closed set, refused at the boundary as well as at the column. */
  it("refuses a beam current outside the six the column runs at", () => {
    expect(mod.slotCommandSchema.safeParse({ ...wireDraft(), beamCurrentNa: 3 }).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse({ ...wireDraft(), beamCurrentNa: 0.1 }).success).toBe(false);
    for (const na of BEAM_CURRENTS_NA) {
      expect(mod.slotCommandSchema.safeParse({ ...wireDraft(), beamCurrentNa: na }).success).toBe(true);
    }
  });

  it("refuses a date the calendar does not have", () => {
    const dated = (onDate: string) => ({
      ...wireDraft(),
      stepType: "cvd",
      beamCurrentNa: null,
      requirementSet: null,
      schedule: { kind: "unrationed", onDate },
    });
    expect(mod.slotCommandSchema.safeParse(dated("2026-02-31")).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse(dated("2026-11-24")).success).toBe(true);
  });

  it("refuses a step type and a requirement set it has never heard of", () => {
    expect(mod.slotCommandSchema.safeParse({ ...wireDraft(), stepType: "anneal" }).success).toBe(false);
    expect(mod.slotCommandSchema.safeParse({ ...wireDraft(), requirementSet: "kanc_ebeam_v2" }).success).toBe(false);
  });

  it("takes a close with nothing but the slot it closes", () => {
    expect(mod.slotCommandSchema.parse({ type: "close", slotId: 3 })).toEqual({ type: "close", slotId: 3 });
    expect(mod.slotCommandSchema.safeParse({ type: "close", slotId: 0 }).success).toBe(false);
  });
});

describe("editing a slot", () => {
  it("replaces every field the operator restated", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());

    const edited = mod.editSlot(operator as never, opened.id, {
      ...rationedDraft({ durationMinutes: 90 }),
      beamCurrentNa: 2,
      operatorMemo: "2 nA after the reload",
    });

    expect(edited.id).toBe(opened.id);
    expect(edited.beamCurrentNa).toBe(2);
    expect(rationedOf(edited).durationMinutes).toBe(90);
    expect(edited.operatorMemo).toBe("2 nA after the reload");
  });

  /** Moving a date slot's day, which is the other shape's version of moving a window. */
  it("moves a date slot to another day", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, dateDraft());

    const edited = mod.editSlot(
      operator as never,
      opened.id,
      dateDraft({ schedule: { kind: "unrationed", onDate: "2026-11-27" } }),
    );
    expect(edited.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-27" });
  });

  it("cannot reach a state opening could not", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());

    expect(() =>
      mod.editSlot(operator as never, opened.id, draftOf({ beamCurrentNa: null })),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(() =>
      mod.editSlot(operator as never, opened.id, draftOf({ schedule: { kind: "unrationed", onDate: "2026-11-24" } })),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
  });

  it("answers not_found for another operator's slot, so it cannot be used to find one", () => {
    const first = insertPerson("op_one", true);
    const second = insertPerson("op_two", true);
    const opened = mod.openSlot(first as never, draftOf());

    expect(() => mod.editSlot(second as never, opened.id, rationedDraft({ durationMinutes: 30 }))).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(() => mod.editSlot(second as never, 9999 as never, draftOf())).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE duration_minutes = 30")).toBe(0);
  });
});

describe("closing a slot", () => {
  it("stamps closed_at and keeps the row, because bookings will point at it", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());

    const closed = mod.closeSlot(operator as never, opened.id);

    expect(closed.id).toBe(opened.id);
    expect(closed.closedAt).not.toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE id = ?", opened.id)).toBe(1);
  });

  it("takes the slot out of the designers' listing and into the opener's own record", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    const opened = mod.openSlot(operator as never, draftOf());
    mod.closeSlot(operator as never, opened.id);

    expect(mod.listOpenSlots(designer)).toEqual([]);
    expect(mod.listClosedSlotsFor(operator).map((slot) => slot.id)).toEqual([opened.id]);
  });

  it("refuses a second close rather than moving the moment the lab stopped taking work", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());
    const closedAt = mod.closeSlot(operator as never, opened.id).closedAt;

    expect(() => mod.closeSlot(operator as never, opened.id)).toThrow(
      expect.objectContaining({ code: "illegal_transition" }),
    );
    expect(mod.listClosedSlotsFor(operator)[0].closedAt).toBe(closedAt);
  });

  it("refuses to edit a closed slot", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());
    mod.closeSlot(operator as never, opened.id);

    expect(() => mod.editSlot(operator as never, opened.id, rationedDraft({ durationMinutes: 30 }))).toThrow(
      expect.objectContaining({ code: "illegal_transition" }),
    );
  });

  it("lets the opener close after their grant is revoked, because the promise is still theirs", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());
    fixture.db.prepare("DELETE FROM slot_operator_grants WHERE user_id = ?").run(operator.userId);
    const withoutGrant = { ...operator, isSlotOperator: false } as unknown as typeof operator;

    // Through runSlotCommand, which is what the route calls. Calling closeSlot
    // directly would not notice a dispatcher that narrows to the grant first.
    expect(
      mod.runSlotCommand(withoutGrant, { type: "close", slotId: opened.id } as never).closedAt,
    ).not.toBeNull();
    // Restating what the lab will run still needs the grant, so the same caller
    // is refused there. That asymmetry is the whole point of the split.
    expect(() =>
      mod.runSlotCommand(withoutGrant, { ...draftOf(), type: "edit", slotId: opened.id } as never),
    ).toThrow(expect.objectContaining({ code: "forbidden" }));
  });

  it("lets the admin close anybody's, because a suspended or retired opener holds no session", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());
    const admin = { ...insertPerson("the_admin", false), office: "admin" } as unknown as typeof operator;

    expect(mod.closeSlot(admin, opened.id).closedAt).not.toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(1);
  });

  it("offers each control to exactly the readers the route would accept", () => {
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf());
    const stranger = insertPerson("op_two", true);
    const admin = { ...insertPerson("the_admin", false), office: "admin" } as unknown as typeof operator;
    const seenBy = (caller: typeof operator) =>
      mod.listOpenSlots(caller).map((slot) => [slot.canEdit, slot.canClose])[0];

    const openerWithoutGrant = { ...operator, isSlotOperator: false } as unknown as typeof operator;

    expect(seenBy(operator)).toEqual([true, true]);
    expect(seenBy(stranger)).toEqual([false, false]);
    expect(seenBy(admin)).toEqual([false, true]);
    // The case the grant half of canEdit exists for: still their window to
    // withdraw, no longer theirs to restate.
    expect(seenBy(openerWithoutGrant)).toEqual([false, true]);
    expect(opened.id).toBeDefined();
  });

  it("answers not_found when the slot is not the closer's", () => {
    const first = insertPerson("op_one", true);
    const second = insertPerson("op_two", true);
    const opened = mod.openSlot(first as never, draftOf());

    expect(() => mod.closeSlot(second as never, opened.id)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE closed_at IS NOT NULL")).toBe(0);
  });
});

describe("the command dispatcher", () => {
  it("runs each shape the schema admits, and the switch covers them all", () => {
    const operator = insertPerson("op_one", true);

    const opened = mod.runSlotCommand(operator as never, mod.slotCommandSchema.parse(wireDraft()));
    const edited = mod.runSlotCommand(
      operator as never,
      mod.slotCommandSchema.parse({
        ...wireDraft(),
        type: "edit",
        slotId: opened.id,
        schedule: { ...wireDraft().schedule, durationMinutes: 60 },
      }),
    );
    const closed = mod.runSlotCommand(
      operator as never,
      mod.slotCommandSchema.parse({ type: "close", slotId: opened.id }),
    );

    expect(rationedOf(edited).durationMinutes).toBe(60);
    expect(closed.closedAt).not.toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(1);
  });
});

/**
 * Retirement clears the account and keeps the person, and a slot attributes work
 * to the person. U1 shipped a foreign key regression of this exact kind, so the
 * whole operation is run here rather than reasoned about.
 */
describe("retiring the operator who opened a slot", () => {
  it("leaves the slot standing and the retirement unblocked", async () => {
    const admin = insertPerson("site_admin_one", false);
    fixture.db.prepare("INSERT INTO site_admin (id, user_id) VALUES (1, ?)").run(admin.userId);
    const operator = insertPerson("op_one", true);
    const opened = mod.openSlot(operator as never, draftOf({ operatorMemo: "5 nA" }));

    const removal = await import("./account-removal");
    expect(() =>
      removal.retireAccount(
        { ...admin, office: "admin" } as never,
        operator.userId as never,
        "active",
        "Delete Person op_one.",
      ),
    ).not.toThrow();

    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE id = ?", opened.id)).toBe(1);
    expect(countOf("SELECT COUNT(*) AS n FROM slot_operator_grants WHERE user_id = ?", operator.userId)).toBe(0);
    expect(
      fixture.db.prepare("SELECT status, username FROM users WHERE id = ?").get(operator.userId),
    ).toEqual({ status: "deleted", username: null });

    const [slot] = mod.listOpenSlots(insertPerson("designer_one", false));
    expect(slot.openedByNames?.displayName).toBe("이름 op_one");
    expect(slot.operatorMemo).toBe("5 nA");
  });
});

/**
 * The answer to the tripwire this file used to carry, which failed the day a
 * bookings table landed so that the unit adding one had to decide what closing
 * means for the bookings already in the window.
 *
 * THE DECISION: closing keeps them, editing may not contradict them.
 *
 * Closing withdraws the offer of a window and leaves the promises made inside
 * it standing. That is why the opener may close a slot without holding the
 * grant, as readSlotToClose explains: the grant gates committing equipment, not
 * giving it back, and refusing to close while bookings exist would mean a slot
 * with one booking could never be withdrawn at all. The ordinary reason a slot
 * closes is that it ran, and cancelling its bookings then would erase the
 * record of what was exposed.
 *
 * Editing restates what the lab will run, so it gets the opposite answer. The
 * window's length a booking was measured against and the step type it matched
 * may not move out from under it. Where the window sits may, because moving it
 * is the operator saying the session shifted, which is a true thing that
 * happens.
 */
describe("closing and editing a slot that has bookings", () => {
  function bookInto(slotId: number, stepId: number, userId: number, minutes: number): void {
    fixture.db
      .prepare(
        `INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes)
         VALUES (?, ?, ?, ?)`,
      )
      .run(stepId, slotId, userId, minutes);
  }

  function chipWithStep(ownerId: number, stepType = "ebeam_litho"): number {
    const chipId = Number(
      fixture.db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, '칩')").run(ownerId)
        .lastInsertRowid,
    );
    return Number(
      fixture.db
        .prepare(
          `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
           VALUES (?, 1, ?, '{}')`,
        )
        .run(chipId, stepType).lastInsertRowid,
    );
  }

  it("has a bookings table now, which is what this file used to watch for", () => {
    expect(tableNames()).toContain("bookings");
  });

  it("closes a slot that has bookings, and keeps every one of them", () => {
    const operator = insertPerson("op_close", true);
    const slotId = insertSlotRow(operator.userId);
    bookInto(slotId, chipWithStep(operator.userId), operator.userId, 30);

    const closed = mod.closeSlot(operator, slotId as never);
    expect(closed.closedAt).not.toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?", slotId)).toBe(1);
  });

  it("refuses an edit that cuts the window below what is already booked", () => {
    const operator = insertPerson("op_cut", true);
    const slotId = insertSlotRow(operator.userId);
    bookInto(slotId, chipWithStep(operator.userId), operator.userId, 100);

    expect(() =>
      mod.editSlot(operator as never, slotId as never, rationedDraft({ durationMinutes: 60 })),
    ).toThrow(/slot_edit_breaks_bookings/);
    expect(
      (fixture.db.prepare("SELECT duration_minutes AS n FROM slots WHERE id = ?").get(slotId) as {
        n: number;
      }).n,
    ).toBe(240);
  });

  /**
   * The boundary, and the reason the booked figure here is 90 rather than the
   * 100 the case above uses: an edit states a length, a length is a multiple of
   * thirty, and "exactly what is booked" is only reachable when the booking
   * lands on the same grid.
   */
  it("allows an edit that cuts the window to exactly what is booked", () => {
    const operator = insertPerson("op_exact", true);
    const slotId = insertSlotRow(operator.userId);
    bookInto(slotId, chipWithStep(operator.userId), operator.userId, 90);

    const edited = mod.editSlot(operator as never, slotId as never, rationedDraft({ durationMinutes: 90 }));
    expect(rationedOf(edited).durationMinutes).toBe(90);
  });

  it("refuses an edit that moves the step type away from the booked steps", () => {
    const operator = insertPerson("op_type", true);
    const slotId = insertSlotRow(operator.userId);
    bookInto(slotId, chipWithStep(operator.userId), operator.userId, 30);

    expect(() => mod.editSlot(operator as never, slotId as never, dateDraft())).toThrow(
      /slot_edit_breaks_bookings/,
    );
  });

  /**
   * The edit guard asked about the other shape. A date slot's bookings hold no
   * minutes, so there is no figure for an edit to cut below and moving the day
   * is the operator saying the run shifted, exactly as moving a window is.
   */
  it("lets the operator move a booked date slot, and keeps the bookings in it", () => {
    const operator = insertPerson("op_date_move", true);
    const slotId = insertSlotRow(operator.userId, { step_type: "cvd", ...UNRATIONED });
    fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, NULL)")
      .run(chipWithStep(operator.userId, "cvd"), slotId, operator.userId);

    const edited = mod.editSlot(
      operator as never,
      slotId as never,
      dateDraft({ schedule: { kind: "unrationed", onDate: "2026-11-27" } }),
    );
    expect(edited.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-27" });
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?", slotId)).toBe(1);
  });

  it("lets the operator move a booked e-beam day, because a shifted run is a real thing", () => {
    const operator = insertPerson("op_move", true);
    const slotId = insertSlotRow(operator.userId);
    bookInto(slotId, chipWithStep(operator.userId), operator.userId, 30);

    const edited = mod.editSlot(
      operator as never,
      slotId as never,
      rationedDraft({ onDate: "2026-11-25" }),
    );
    expect(edited.schedule.onDate).toBe("2026-11-25");
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?", slotId)).toBe(1);
  });

  it("leaves an unbooked slot free to be edited any way the operator likes", () => {
    const operator = insertPerson("op_free", true);
    const slotId = insertSlotRow(operator.userId);

    const edited = mod.editSlot(operator as never, slotId as never, dateDraft({ stepType: "dicing" }));
    expect(edited.stepType).toBe("dicing");
    expect(edited.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-24" });
  });

  /**
   * THE THIRD FACT A BOOKING WAS ACCEPTED AGAINST, which the loading count
   * became when a window started rationing seats. `정렬 노광 칩은 1로딩당 2개,
   * 일반 노광 칩은 1로딩당 4개.` An operator who lowers the count under what the
   * window already holds has promised chips a holder with that many seats cannot
   * take, and nobody is told: the only sign is the operator's own holdings block
   * reading more than the window has.
   */
  describe("the loading count a booking was accepted against", () => {
    /** One commission of this kind booked into the slot, which is what the seat guard counts. */
    function commissionInto(slotId: number, userId: number, exposureKind: ExposureKind): void {
      const chipId = Number(
        fixture.db
          .prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, '칩')")
          .run(userId).lastInsertRowid,
      );
      const commissionId = Number(
        fixture.db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId).lastInsertRowid,
      );
      // The kind is the exposure member's own parameter, which is what the seat
      // guard reads off the commission a booking names.
      fixture.db
        .prepare(
          `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, commission_id)
           VALUES (?, 1, 'ebeam_litho', ?, ?)`,
        )
        .run(chipId, JSON.stringify({ alignment: exposureKind }), commissionId);
      fixture.db
        .prepare(
          `INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes)
           VALUES (?, ?, ?, 30)`,
        )
        .run(commissionId, slotId, userId);
    }

    /** A window stating this many loadings and already holding these kinds. */
    function holdingWindow(userId: number, loadings: number, held: readonly ExposureKind[]): number {
      const slotId = insertSlotRow(userId, { ebeam_loading_count: loadings });
      for (const kind of held) commissionInto(slotId, userId, kind);
      return slotId;
    }

    function loadingCountOf(slotId: number): number | null {
      return (
        fixture.db.prepare("SELECT ebeam_loading_count AS n FROM slots WHERE id = ?").get(slotId) as {
          n: number | null;
        }
      ).n;
    }

    it("refuses an edit that lowers the count under the aligned chips already in it", () => {
      const operator = insertPerson("op_seats_down", true);
      const slotId = holdingWindow(operator.userId, 2, ["aligned", "aligned", "aligned"]);

      expect(() =>
        mod.editSlot(operator as never, slotId as never, rationedDraft({}, { ebeamLoadingCount: 1 })),
      ).toThrow(/slot_edit_breaks_bookings/);
      expect(loadingCountOf(slotId)).toBe(2);
    });

    /**
     * The window's own total, which the per-kind ceilings do not cover: two
     * aligned and three plain fit one loading's two aligned seats and its four
     * plain ones taken a kind at a time, and five chips into four seats is still
     * unseatable.
     */
    it("refuses an edit the kinds each fit but the window as a whole does not", () => {
      const operator = insertPerson("op_seats_total", true);
      const slotId = holdingWindow(operator.userId, 2, [
        "aligned",
        "aligned",
        "plain",
        "plain",
        "plain",
      ]);

      expect(() =>
        mod.editSlot(operator as never, slotId as never, rationedDraft({}, { ebeamLoadingCount: 1 })),
      ).toThrow(/slot_edit_breaks_bookings/);
      expect(loadingCountOf(slotId)).toBe(2);
    });

    it("allows an edit that raises the count, which breaks no promise", () => {
      const operator = insertPerson("op_seats_up", true);
      const slotId = holdingWindow(operator.userId, 2, ["aligned", "aligned", "aligned"]);

      mod.editSlot(operator as never, slotId as never, rationedDraft({}, { ebeamLoadingCount: 3 }));
      expect(loadingCountOf(slotId)).toBe(3);
    });

    /**
     * CLEARING THE BOX IS ALLOWED, DELIBERATELY. A slot that states no loading
     * count rations no seats, which is the reading that column has everywhere
     * else in this unit, so there is no ceiling left for the bookings to be over.
     */
    it("allows the operator to clear the count altogether", () => {
      const operator = insertPerson("op_seats_clear", true);
      const slotId = holdingWindow(operator.userId, 2, ["aligned", "aligned", "aligned"]);

      mod.editSlot(operator as never, slotId as never, rationedDraft({}, { ebeamLoadingCount: null }));
      expect(loadingCountOf(slotId)).toBeNull();
    });

    /**
     * THE CASE A CARELESS GUARD BREAKS. Every seat in this window is taken, so a
     * guard asking "is there room for another" rather than "can it seat what it
     * holds" would refuse an edit that changes the count not at all.
     */
    it("allows an edit that leaves the count alone on a window with every seat taken", () => {
      const operator = insertPerson("op_seats_full", true);
      const slotId = holdingWindow(operator.userId, 1, ["aligned", "aligned", "plain", "plain"]);

      const edited = mod.editSlot(
        operator as never,
        slotId as never,
        rationedDraft({}, { ebeamLoadingCount: 1, operatorMemo: "5 nA" }),
      );
      expect(edited.operatorMemo).toBe("5 nA");
      expect(loadingCountOf(slotId)).toBe(1);
    });
  });
});

/**
 * `사용자들이 쉽게 연락할 수 있도록 각 슬롯 상세 정보에는 담당자의 메일을 명시하여
 * 주기.` The 담당자 is a second person on a slot that already names one, so what
 * these cases hold is the line between the two: the opener is a fact about the
 * past and cannot move, the 담당자 is who is standing at the machine and has to.
 */
describe("the 담당자 a slot names", () => {
  function nameFor(stepType: SlotStepType, userId: number) {
    fixture.db
      .prepare("INSERT INTO equipment_owners (step_type, user_id, named_by) VALUES (?, ?, ?)")
      .run(stepType, userId, userId);
  }

  it("reads back with the name and the address a designer writes to", () => {
    const operator = insertPerson("op_one", true);
    const owner = insertPerson("owner_one", false);
    nameFor("cvd", owner.userId);

    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: owner.userId }));

    expect(slot.owner).toEqual({
      userId: owner.userId,
      displayName: "이름 owner_one",
      displayNameEn: "Person owner_one",
      email: "owner_one@lab.example",
      retired: false,
    });
    expect(slot.openedBy).toBe(operator.userId);
  });

  it("is null on a slot nobody has been named on, which is a state and not a gap", () => {
    const operator = insertPerson("op_one", true);

    const slot = mod.openSlot(operator as never, dateDraft());

    expect(slot.owner).toBeNull();
    expect(slot.openedBy).toBe(operator.userId);
  });

  it("moves when the operator edits the slot, which is what covering for somebody is", () => {
    const operator = insertPerson("op_one", true);
    const first = insertPerson("owner_one", false);
    const standIn = insertPerson("owner_two", false);
    nameFor("cvd", first.userId);
    nameFor("ebeam_litho", standIn.userId);
    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: first.userId }));

    const edited = mod.editSlot(operator as never, slot.id, dateDraft({ inChargeUserId: standIn.userId }));

    expect(edited.owner?.userId).toBe(standIn.userId);
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE in_charge_user_id = ?", first.userId)).toBe(0);
  });

  it("can be taken off again, back to nobody named", () => {
    const operator = insertPerson("op_one", true);
    const owner = insertPerson("owner_one", false);
    nameFor("cvd", owner.userId);
    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: owner.userId }));

    expect(mod.editSlot(operator as never, slot.id, dateDraft({ inChargeUserId: null })).owner).toBeNull();
  });

  /**
   * 0002's rule, on the join this unit added. The name stays because the slot
   * says who ran it; `retired` is what tells the card to stop offering an
   * address that reaches nobody.
   */
  it("keeps a retired person's name on the slot and says that they have left", () => {
    const operator = insertPerson("op_one", true);
    const owner = insertPerson("owner_one", false);
    nameFor("cvd", owner.userId);
    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: owner.userId }));

    fixture.db.prepare("DELETE FROM equipment_owners WHERE user_id = ?").run(owner.userId);
    fixture.db
      .prepare(
        `UPDATE users SET username = NULL, password_hash = NULL, status = 'deleted',
                          deleted_at = datetime('now') WHERE id = ?`,
      )
      .run(owner.userId);

    const [read] = mod.listOpenSlots(operator);
    expect(read.id).toBe(slot.id);
    expect(read.owner).toEqual({
      userId: owner.userId,
      displayName: "이름 owner_one",
      displayNameEn: "Person owner_one",
      email: "owner_one@lab.example",
      retired: true,
    });
  });

  /**
   * The half of the wire shape the open arm's default does not hold. An edit
   * that leaves the field out would clear a name nobody touched, and silently,
   * so the edit arm insists on it where the open arm fills it in.
   */
  /**
   * Two fields take this shape now, and for one reason: an open that says
   * nothing about either and an open that says nobody are the same answer, while
   * an edit that leaves either out would clear a value the operator never
   * touched.
   */
  it("takes an open body with no 담당자 or 로딩 횟수 and refuses an edit body with none", () => {
    const wire = {
      stepType: "cvd",
      schedule: { kind: "unrationed", onDate: "2026-11-24" },
      beamCurrentNa: null,
      operatorMemo: null,
      requirementSet: null,
    };

    expect(mod.slotCommandSchema.parse({ type: "open", ...wire })).toMatchObject({
      inChargeUserId: null,
      ebeamLoadingCount: null,
    });
    expect(() => mod.slotCommandSchema.parse({ type: "edit", slotId: 1, ...wire })).toThrow();
    expect(() =>
      mod.slotCommandSchema.parse({ type: "edit", slotId: 1, ...wire, inChargeUserId: null }),
    ).toThrow();
    expect(() =>
      mod.slotCommandSchema.parse({ type: "edit", slotId: 1, ...wire, ebeamLoadingCount: null }),
    ).toThrow();
    expect(
      mod.slotCommandSchema.parse({
        type: "edit",
        slotId: 1,
        ...wire,
        inChargeUserId: null,
        ebeamLoadingCount: null,
      }),
    ).toMatchObject({ inChargeUserId: null, ebeamLoadingCount: null });
  });

  it("refuses somebody the lab has not named for any machine", () => {
    const operator = insertPerson("op_one", true);
    const stranger = insertPerson("designer_one", false);

    expect(() => mod.openSlot(operator as never, dateDraft({ inChargeUserId: stranger.userId }))).toThrow(
      /invalid_input/,
    );
    expect(countOf("SELECT COUNT(*) AS n FROM slots")).toBe(0);
  });

  /**
   * The case that decides whether this is safe to edit. The admin can take
   * somebody's machine off them while an operator has the slot's form open, and
   * an edit about the window's length must not be refused, or quietly cleared,
   * over a name the operator never touched.
   */
  it("keeps a name the roster has since dropped, as long as the edit does not change it", () => {
    const operator = insertPerson("op_one", true);
    const owner = insertPerson("owner_one", false);
    nameFor("cvd", owner.userId);
    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: owner.userId }));
    fixture.db.prepare("DELETE FROM equipment_owners WHERE user_id = ?").run(owner.userId);

    const edited = mod.editSlot(
      operator as never,
      slot.id,
      dateDraft({ inChargeUserId: owner.userId, schedule: { kind: "unrationed", onDate: "2026-11-27" } }),
    );

    expect(edited.owner?.userId).toBe(owner.userId);
    expect(edited.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-27" });
  });

  it("still refuses a different name the roster does not have", () => {
    const operator = insertPerson("op_one", true);
    const owner = insertPerson("owner_one", false);
    const stranger = insertPerson("designer_one", false);
    nameFor("cvd", owner.userId);
    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: owner.userId }));

    expect(() =>
      mod.editSlot(operator as never, slot.id, dateDraft({ inChargeUserId: stranger.userId })),
    ).toThrow(/invalid_input/);
    expect(countOf("SELECT COUNT(*) AS n FROM slots WHERE in_charge_user_id = ?", owner.userId)).toBe(1);
  });

  /**
   * The roster is not a pool per machine, and this is the reason. Oxide
   * deposition holds one person, so `담당자가 부재한 경우엔 다른 담당자를 지정할
   * 수 있도록 함` would be impossible if the only people a CVD slot could name
   * were the people named for CVD.
   */
  it("takes somebody named for another machine, which is how an absence is covered", () => {
    const operator = insertPerson("op_one", true);
    const ebeamOwner = insertPerson("owner_two", false);
    nameFor("ebeam_litho", ebeamOwner.userId);

    const slot = mod.openSlot(operator as never, dateDraft({ inChargeUserId: ebeamOwner.userId }));

    expect(slot.owner?.userId).toBe(ebeamOwner.userId);
  });
});
