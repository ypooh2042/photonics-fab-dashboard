import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nameEquipmentOwner } from "./equipment-owners";
import type { UserId } from "./ids";
import type { ActiveCaller } from "./session";
import { placeTimetableSlots, placementHorizon, type PlacementRun } from "./slot-placement";
import { DEFAULT_SLOT_TIMETABLES } from "./slot-timetables";
import type { Slot } from "./slots";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The generator against a real migrated database, because the property the
 * whole unit rests on is enforced by an index rather than by this code: 0025's
 * unique index on (placed_by_timetable, placed_for_date) is what refuses a
 * second copy, and a hand-written schema or a stubbed connection would be
 * testing a different claim.
 *
 * `이번 주 금요일은 LP로 해서 배치 시작` was said on 2026-11-20, so that is the day
 * every run below starts from.
 *
 * THE CLOCK IS FROZEN TO THAT DAY, and that is not tidiness. Every run below
 * hands the placer `TODAY`, but the listing it then reads does not take a date:
 * `listOpenSlots` and `laterSlotsOf` in slots.ts call `labToday()`,
 * which defaults to `new Date()`.
 * So the file passed until 2026-11-20 ended and then failed eight ways, because
 * a slot the placer had laid on that date was now past and the listing dropped
 * it. Measured on an untouched tree the morning after: 10 placed slots where
 * the first assertion wants 12, and `no placed cvd_oxide_lp slot on 2026-11-20
 * in the listing` on six more.
 *
 * Only `Date` is faked. Faking the timers too would stop anything in the write
 * path that waits, and nothing here needs a timer to move.
 */

const TODAY = "2026-11-20";
/** Noon in Asia/Seoul on TODAY, which `freezeToToday` asserts resolves to it. */
const TODAY_AT_NOON = "2026-11-20T03:00:00.000Z";
const SHORT_HORIZON = "2026-12-31";

type Modules = {
  listOpenSlots: typeof import("./slots").listOpenSlots;
  listClosedSlotsFor: typeof import("./slots").listClosedSlotsFor;
  openSlot: typeof import("./slots").openSlot;
  editSlot: typeof import("./slots").editSlot;
  closeSlot: typeof import("./slots").closeSlot;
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

/** Every placed row as the database holds it, in a shape two runs can be compared in. */
function placedRows() {
  return fixture.db
    .prepare(
      `SELECT id, step_type, duration_minutes, on_date, beam_current_na,
              ebeam_loading_count, in_charge_user_id, opened_by,
              placed_by_timetable, placed_for_date, closed_at
         FROM slots
        WHERE placed_by_timetable IS NOT NULL
        ORDER BY placed_by_timetable, placed_for_date`,
    )
    .all();
}

function run(from = TODAY, through = SHORT_HORIZON): PlacementRun {
  return placeTimetableSlots(fixture.db, from, through);
}

function outcomes(result: PlacementRun) {
  return {
    placed: result.records.filter((record) => record.outcome === "placed").length,
    already: result.records.filter((record) => record.outcome === "already").length,
  };
}

function datesOf(result: PlacementRun, timetable: string): string[] {
  return result.records.filter((record) => record.timetable === timetable).map((record) => record.onDate);
}

function slotOn(caller: ActiveCaller, timetable: string, onDate: string): Slot {
  const slots = mod.listOpenSlots(caller);
  const found = slots.find((slot) => slot.placedBy === timetable && scheduleDate(slot) === onDate);
  if (!found) throw new Error(`no placed ${timetable} slot on ${onDate} in the listing`);
  return found;
}

/**
 * The lab day a slot is on, which is one field on either member since unit 148.
 *
 * It was a branch, and the rationed arm sliced ten characters off a stored UTC
 * instant to get there. That slice was wrong for any slot opened after three in
 * the afternoon UTC, which is the lab's own evening, and this helper is where a
 * placement test would have inherited the mistake.
 */
function scheduleDate(slot: Slot): string {
  return slot.schedule.onDate;
}

/** A draft that restates a placed unrationed slot, changing only what the test is about. */
function restate(slot: Slot, changes: { onDate?: string; inChargeUserId?: UserId | null }) {
  if (slot.schedule.kind !== "unrationed") throw new Error(`slot ${slot.id} rations minutes`);
  return {
    stepType: slot.stepType,
    schedule: { kind: "unrationed" as const, onDate: changes.onDate ?? slot.schedule.onDate },
    beamCurrentNa: slot.beamCurrentNa,
    ebeamLoadingCount: slot.ebeamLoadingCount,
    operatorMemo: slot.operatorMemo,
    requirementSet: slot.requirementSet,
    inChargeUserId: changes.inChargeUserId === undefined ? (slot.owner?.userId ?? null) : changes.inChargeUserId,
  };
}

/**
 * The freeze, asserted rather than assumed: a wrong instant would move the lab
 * date by a day and every literal below with it, and the assertion says so here
 * instead of as eight failures further down.
 */
async function freezeToToday(): Promise<void> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(TODAY_AT_NOON));
  const { labToday } = await import("./lab-time");
  expect(labToday()).toBe(TODAY);
}

beforeEach(async () => {
  await freezeToToday();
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
  };
});

afterEach(() => {
  fixture.close();
  vi.useRealTimers();
});

describe("laying the standing runs down", () => {
  it("puts the oxide runs on alternating Fridays, starting with LP today", () => {
    const result = run();

    expect(datesOf(result, "cvd_oxide_lp")).toEqual(["2026-11-20", "2026-12-04", "2026-12-18"]);
    expect(datesOf(result, "cvd_oxide_pe")).toEqual(["2026-11-27", "2026-12-11", "2026-12-25"]);
    expect(datesOf(result, "chip_dicing")).toEqual(["2026-11-20", "2026-12-04", "2026-12-18"]);
    expect(datesOf(result, "ebeam_window")).toEqual(["2026-11-24", "2026-12-08", "2026-12-22"]);
  });

  it("gives a placed e-beam day the allowance, the current and the loading count the owner agreed", () => {
    run();
    const window = fixture.db
      .prepare(
        `SELECT duration_minutes, on_date, beam_current_na, ebeam_loading_count, requirement_set
           FROM slots WHERE placed_by_timetable = 'ebeam_window' AND placed_for_date = '2026-11-24'`,
      )
      .get();

    expect(window).toEqual({
      duration_minutes: 30,
      // The occurrence's own day, with no conversion between the two columns.
      // It was NULL here until unit 148, because an e-beam slot's day lived
      // inside a stored instant, which is the whole of what that unit changed.
      on_date: "2026-11-24",
      beam_current_na: 20,
      ebeam_loading_count: 1,
      requirement_set: "kanc_ebeam_v1",
    });
  });

  it("gives a placed oxide run a bare date and no allowance at all", () => {
    run();
    expect(
      fixture.db
        .prepare(
          `SELECT on_date, duration_minutes, beam_current_na, ebeam_loading_count, requirement_set
             FROM slots WHERE placed_by_timetable = 'cvd_oxide_lp' AND placed_for_date = '2026-11-20'`,
        )
        .get(),
    ).toEqual({
      on_date: "2026-11-20",
      duration_minutes: null,
      beam_current_na: null,
      ebeam_loading_count: null,
      requirement_set: null,
    });
  });

  /**
   * THE PROPERTY, HELD OVER THE REGISTRY RATHER THAN OVER THE FOUR RUNS WE HAVE.
   * A fifth run added to the table is covered by this without the test being
   * touched, which is the point: the row states the set and the placer's job is
   * to put it on every slot that row lays.
   *
   * It is `DISTINCT` over the whole run rather than one row, so a placer that
   * wrote the set on the first occurrence and dropped it on the rest fails here.
   */
  it("gives every placed slot the requirement set its own timetable names", () => {
    run();
    for (const timetable of Object.values(DEFAULT_SLOT_TIMETABLES)) {
      expect(
        fixture.db
          .prepare("SELECT DISTINCT requirement_set FROM slots WHERE placed_by_timetable = ?")
          .all(timetable.key),
      ).toEqual([{ requirement_set: timetable.requirementSet }]);
    }
  });

  it("records no opener, because nobody opened it", () => {
    run();
    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slots WHERE placed_by_timetable IS NOT NULL AND opened_by IS NOT NULL")
        .get(),
    ).toEqual({ n: 0 });
  });

  /**
   * THE PLACED SLOT HAS TO REACH THE DESIGNERS' LISTING, which is the one thing
   * every other test here would pass without. slots.ts joined users on opened_by
   * with an inner join, and a placed slot has no opener, so before 0025 widened
   * that join every placed row was invisible on the page while the table held it
   * and every CHECK was satisfied.
   */
  it("shows every placed slot to a designer who opened nothing", () => {
    run();
    const designer = insertPerson("designer_one", false);

    const placed = mod.listOpenSlots(designer).filter((slot) => slot.placedBy !== null);
    expect(placed).toHaveLength(placedRows().length);
    expect(placed.every((slot) => slot.openedBy === null)).toBe(true);
    expect(placed.every((slot) => slot.openedByNames === null)).toBe(true);
  });

  it("hands the placed slots back soonest first, across both shapes", () => {
    const designer = insertPerson("designer_one", false);
    run();

    const dates = mod.listOpenSlots(designer).map(scheduleDate);
    expect(dates).toEqual([...dates].sort());
  });
});

/**
 * UNIT 150. `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` The dates come
 * out of slot_timetable_schedules now, so this is the assertion that an edit
 * the lab makes on the form reaches the calendar, and that an edit it has not
 * made moves nothing.
 */
describe("following the schedule the lab has stored", () => {
  function reschedule(key: string, columns: Record<string, string | number | null>) {
    const sets = Object.keys(columns)
      .map((column) => `${column} = ?`)
      .join(", ");
    fixture.db
      .prepare(`UPDATE slot_timetable_schedules SET ${sets} WHERE timetable_key = ?`)
      .run(...Object.values(columns), key);
  }

  it("places the weekday the lab moved the run to", () => {
    // 2026-11-19 is the Thursday before the owner's Friday.
    reschedule("chip_dicing", { anchor_date: "2026-11-19" });

    expect(datesOf(run(), "chip_dicing")).toEqual(["2026-12-03", "2026-12-17", "2026-12-31"]);
    expect(datesOf(run(), "cvd_oxide_lp")).toEqual(["2026-11-20", "2026-12-04", "2026-12-18"]);
  });

  it("places every week once the lab takes a run weekly", () => {
    reschedule("chip_dicing", { every_weeks: 1 });

    expect(datesOf(run(), "chip_dicing")).toEqual([
      "2026-11-20",
      "2026-11-27",
      "2026-12-04",
      "2026-12-11",
      "2026-12-18",
      "2026-12-25",
    ]);
  });

  /**
   * The placer reads the stored schedule and not the figures this build was
   * compiled with, which is what `resolveTimetables` exists for.
   *
   * It asked about an hour as well until unit 148, and the comment carried the
   * conversion: a 14:30 start in the lab was stored as 05:30 UTC the same day.
   * Both of those are gone, and the slot's day is now the occurrence's own.
   */
  it("opens the day with the allowance and the loading count the lab stored", () => {
    reschedule("ebeam_window", { duration_minutes: 90, ebeam_loading_count: 3 });
    run();

    expect(
      fixture.db
        .prepare(
          `SELECT on_date, duration_minutes, ebeam_loading_count
             FROM slots WHERE placed_by_timetable = 'ebeam_window' AND placed_for_date = '2026-11-24'`,
        )
        .get(),
    ).toEqual({ on_date: "2026-11-24", duration_minutes: 90, ebeam_loading_count: 3 });
  });

  /**
   * THE DECISION THIS UNIT TURNS ON. A placed slot can carry a reservation, so
   * an edited schedule changes what the placer offers next and leaves
   * every row already on the calendar exactly where it was. The slot on the old
   * Friday becomes an orphan the operator closes or defers, and the placer never
   * offers that date again because the schedule no longer names it.
   */
  it("leaves a slot it already placed where it is when the run moves", () => {
    run();
    const before = fixture.db
      .prepare(
        `SELECT id, on_date, closed_at FROM slots
          WHERE placed_by_timetable = 'chip_dicing' AND placed_for_date = '2026-11-20'`,
      )
      .get();
    expect(before).toMatchObject({ on_date: "2026-11-20", closed_at: null });

    reschedule("chip_dicing", { anchor_date: "2026-11-19" });
    run();

    expect(
      fixture.db
        .prepare(
          `SELECT id, on_date, closed_at FROM slots
            WHERE placed_by_timetable = 'chip_dicing' AND placed_for_date = '2026-11-20'`,
        )
        .get(),
    ).toEqual(before);
  });
});

/**
 * `장비 담당자` on a placed slot, which the owner asked to be filled in without
 * anybody choosing: `자동으로 담당자는 Oxide 증착 담당자를 지정하면 됨.`
 */
/**
 * 그 정기 run 배치를 공정마다 할지 말지 정할 수 있도록 해줘. The statement is the
 * one place both the button and the shell command pass, so a stop is held here.
 */
describe("a run the lab has stopped", () => {
  const OTHERS = ["cvd_oxide_lp", "cvd_oxide_pe", "chip_dicing"] as const;

  function setPlacing(key: string, placing: boolean) {
    fixture.db
      .prepare("UPDATE slot_timetable_schedules SET placement_enabled = ? WHERE timetable_key = ?")
      .run(placing ? 1 : 0, key);
  }

  function placedDates(key: string): string[] {
    return (
      fixture.db
        .prepare("SELECT placed_for_date AS d FROM slots WHERE placed_by_timetable = ? ORDER BY d")
        .all(key) as { d: string }[]
    ).map((row) => row.d);
  }

  it("is left out by name while the other three land on the dates they always had", async () => {
    const untouched = await createMigratedDb();
    const usual = placeTimetableSlots(untouched.db, TODAY, SHORT_HORIZON);
    untouched.close();

    setPlacing("ebeam_window", false);
    const result = run();

    expect(result.halted).toEqual(["ebeam_window"]);
    expect(placedDates("ebeam_window")).toEqual([]);
    expect(datesOf(result, "ebeam_window")).toEqual([]);
    for (const key of OTHERS) {
      expect(placedDates(key), key).toEqual(datesOf(usual, key));
      expect(placedDates(key).length, key).toBeGreaterThan(0);
    }
  });

  it("names nobody when nothing is stopped", () => {
    expect(run().halted).toEqual([]);
  });

  it("leaves what it had already laid exactly as it was, open and closed alike", () => {
    run();
    fixture.db
      .prepare(
        `UPDATE slots SET closed_at = '2026-11-20 03:00:00'
          WHERE id = (SELECT MIN(id) FROM slots WHERE placed_by_timetable = 'ebeam_window')`,
      )
      .run();
    const before = placedRows();
    setPlacing("ebeam_window", false);
    run();
    expect(placedRows()).toEqual(before);
  });

  it("goes back to the same days once it is started again", async () => {
    const untouched = await createMigratedDb();
    const usual = datesOf(placeTimetableSlots(untouched.db, TODAY, SHORT_HORIZON), "ebeam_window");
    untouched.close();

    setPlacing("ebeam_window", false);
    run();
    setPlacing("ebeam_window", true);
    const result = run();
    expect(result.halted).toEqual([]);
    expect(placedDates("ebeam_window")).toEqual(usual);
    expect(usual.length).toBeGreaterThan(0);
  });

  /**
   * A placement that is waiting for the write lock while the admin moves a stopped
   * run and starts it again. Every state the lab was ever in is either stopped or
   * on the new days, so a slot on an old day is one nobody allowed, and it stays.
   *
   * The edits go through a second connection at the moment the placer asks for the
   * lock, which is where another process's commits land when it has had to wait.
   */
  it("reads the run, its switch and its 담당자 of one moment when it had to wait for the lock", () => {
    const admin = insertPerson("admin_one", false);
    const saw = insertPerson("dicing_owner", false);
    setPlacing("chip_dicing", false);

    const other = new Database(fixture.dbPath);
    const begin = fixture.db.transaction.bind(fixture.db);
    const waiting = vi.spyOn(fixture.db, "transaction").mockImplementation(((body: () => unknown) => ({
      immediate: () => {
        other
          .prepare(
            `UPDATE slot_timetable_schedules SET anchor_date = '2026-11-19', every_weeks = 1
              WHERE timetable_key = 'chip_dicing'`,
          )
          .run();
        nameEquipmentOwner(other, "dicing", saw.userId, admin.userId);
        other
          .prepare("UPDATE slot_timetable_schedules SET placement_enabled = 1 WHERE timetable_key = 'chip_dicing'")
          .run();
        return begin(body).immediate();
      },
    })) as unknown as typeof fixture.db.transaction);
    try {
      run(TODAY, "2026-12-05");
    } finally {
      waiting.mockRestore();
      other.close();
    }

    expect(placedDates("chip_dicing")).toEqual(["2026-11-26", "2026-12-03"]);
    expect(
      fixture.db
        .prepare("SELECT DISTINCT in_charge_user_id AS id FROM slots WHERE placed_by_timetable = 'chip_dicing'")
        .all(),
    ).toEqual([{ id: saw.userId }]);
  });

  it("places all four on a database from before the switch", async () => {
    const partial = await createDbAtVersion(76);
    try {
      const result = placeTimetableSlots(partial.db, TODAY, SHORT_HORIZON);
      expect(result.halted).toEqual([]);
      for (const key of [...OTHERS, "ebeam_window"]) {
        expect(datesOf(result, key).length, key).toBeGreaterThan(0);
      }
    } finally {
      partial.close();
    }
  });
});

describe("who a placed slot names", () => {
  it("names the one person the lab holds for that machine", () => {
    const admin = insertPerson("admin_one", false);
    const oxide = insertPerson("oxide_one", false);
    const saw = insertPerson("saw_one", false);
    nameEquipmentOwner(fixture.db, "cvd", oxide.userId, admin.userId);
    nameEquipmentOwner(fixture.db, "dicing", saw.userId, admin.userId);

    const result = run();

    for (const record of result.records) {
      const expected =
        DEFAULT_SLOT_TIMETABLES[record.timetable].stepType === "cvd"
          ? oxide.userId
          : DEFAULT_SLOT_TIMETABLES[record.timetable].stepType === "dicing"
            ? saw.userId
            : null;
      expect(record.inChargeUserId).toBe(expected);
    }
  });

  it("names the same person on both oxide runs, because LP and PE are one machine", () => {
    const admin = insertPerson("admin_one", false);
    const oxide = insertPerson("oxide_one", false);
    nameEquipmentOwner(fixture.db, "cvd", oxide.userId, admin.userId);
    run();

    const named = fixture.db
      .prepare(
        `SELECT DISTINCT in_charge_user_id FROM slots
          WHERE placed_by_timetable IN ('cvd_oxide_lp', 'cvd_oxide_pe')`,
      )
      .all();
    expect(named).toEqual([{ in_charge_user_id: oxide.userId }]);
  });

  /**
   * THE ONE THE LIVE DATABASE WAS WRONG ABOUT. Every e-beam window the timetable
   * had placed carried nobody, because the placer declined to name anybody for a
   * machine the lab is *allowed* to name several people for, while the roster
   * held exactly one. A placed window with nobody named is a window whose
   * 공정 flow the equipment's own owner cannot read, which is what the per-row
   * read proof keys on, so this is checked through the real placement rather
   * than at the rule.
   */
  it("names the e-beam's one 담당자 on every window it places", () => {
    const admin = insertPerson("admin_one", false);
    const beam = insertPerson("eb_one", false);
    nameEquipmentOwner(fixture.db, "ebeam_litho", beam.userId, admin.userId);

    const result = run();

    expect(datesOf(result, "ebeam_window").length).toBeGreaterThan(0);
    for (const record of result.records) {
      if (record.timetable === "ebeam_window") expect(record.inChargeUserId).toBe(beam.userId);
    }
    expect(
      fixture.db
        .prepare(
          `SELECT count(*) n FROM slots
            WHERE placed_by_timetable = 'ebeam_window' AND in_charge_user_id IS NULL`,
        )
        .get(),
    ).toEqual({ n: 0 });
  });

  /**
   * `이빔 공정의 경우는 여러 명 지정이 가능.` A machine two people are named for
   * has no one answer, so a placed window names nobody and the card says so.
   * Picking the first of two would be the generator choosing on the lab's
   * behalf. This is the rule the case above does not relax: the admin naming a
   * second e-beam 담당자 puts the windows back to nobody with no code change.
   */
  it("names nobody on the e-beam once two people are named for it", () => {
    const admin = insertPerson("admin_one", false);
    const first = insertPerson("eb_one", false);
    const second = insertPerson("eb_two", false);
    nameEquipmentOwner(fixture.db, "ebeam_litho", first.userId, admin.userId);
    nameEquipmentOwner(fixture.db, "ebeam_litho", second.userId, admin.userId);

    const result = run();
    expect(datesOf(result, "ebeam_window").length).toBeGreaterThan(0);
    for (const record of result.records) {
      if (record.timetable === "ebeam_window") expect(record.inChargeUserId).toBeNull();
    }
  });

  /**
   * Nobody may be named yet, and that has to be legal: the command is runnable
   * on a database where the admin has named nobody at all, and the slot it
   * places then says `아직 지정되지 않았습니다` rather than naming whoever ran it.
   */
  it("names nobody when the lab has named nobody, rather than falling back", () => {
    const result = run();
    expect(result.records.every((record) => record.inChargeUserId === null)).toBe(true);
    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slots WHERE placed_by_timetable IS NOT NULL AND in_charge_user_id IS NOT NULL")
        .get(),
    ).toEqual({ n: 0 });
  });

  it("leaves an already placed slot's 담당자 alone when the roster changes under it", () => {
    run();
    const admin = insertPerson("admin_one", false);
    const oxide = insertPerson("oxide_one", false);
    nameEquipmentOwner(fixture.db, "cvd", oxide.userId, admin.userId);

    const second = run();

    expect(outcomes(second).placed).toBe(0);
    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slots WHERE placed_by_timetable IS NOT NULL AND in_charge_user_id IS NOT NULL")
        .get(),
    ).toEqual({ n: 0 });
  });
});

/**
 * THE PROPERTY THE UNIT LIVES OR DIES ON.
 */
describe("running it again", () => {
  it("leaves exactly the same rows, down to the ids", () => {
    const first = run();
    const after = placedRows();

    const second = run();

    expect(placedRows()).toEqual(after);
    expect(outcomes(first)).toEqual({ placed: 12, already: 0 });
    expect(outcomes(second)).toEqual({ placed: 0, already: 12 });
    expect(second.records.map((record) => record.onDate)).toEqual(
      first.records.map((record) => record.onDate),
    );
  });

  it("stays put over a third and fourth run", () => {
    run();
    const after = placedRows();
    run();
    run();
    expect(placedRows()).toEqual(after);
  });

  it("adds only what the longer horizon reaches", () => {
    run(TODAY, "2026-11-30");
    const short = placedRows().length;

    const longer = run(TODAY, "2026-12-31");

    expect(outcomes(longer).already).toBe(short);
    expect(placedRows().length).toBeGreaterThan(short);
  });

  /**
   * `부득이한 사유로 슬롯을 닫아야 하는 경우도 있으므로 기본적으로 다 배치를 해 두되,
   * 슬롯 닫기 기능은 일단 놔두기.`
   *
   * THE SHARPEST TRAP IN THE UNIT. If a run recreated what somebody closed,
   * closing would mean nothing: the slot would be back on the calendar the next
   * time anybody ran the command. A close keeps the row, so the row keeps its
   * occurrence, and the index refuses the replacement.
   */
  it("never brings back a slot somebody closed", () => {
    const operator = insertPerson("op_one", true);
    run();
    const friday = slotOn(operator, "cvd_oxide_lp", "2026-11-20");
    const closed = mod.closeSlot(operator, friday.id);
    expect(closed.closedAt).not.toBeNull();

    const second = run();

    expect(outcomes(second).placed).toBe(0);
    expect(
      fixture.db
        .prepare(
          `SELECT id, closed_at FROM slots
            WHERE placed_by_timetable = 'cvd_oxide_lp' AND placed_for_date = '2026-11-20'`,
        )
        .all(),
    ).toEqual([{ id: friday.id, closed_at: closed.closedAt }]);
    expect(mod.listOpenSlots(operator).some((slot) => slot.id === friday.id)).toBe(false);
  });

  it("shows an operator the placed slot they closed, so closing leaves a trace", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    run();
    const friday = slotOn(operator, "chip_dicing", "2026-11-20");
    mod.closeSlot(operator, friday.id);

    expect(mod.listClosedSlotsFor(operator).map((slot) => slot.id)).toEqual([friday.id]);
    expect(mod.listClosedSlotsFor(designer)).toEqual([]);
  });

  /**
   * `WHERE the window sits is deliberately not guarded`, as slots.ts puts it, so
   * an operator may move a placed Friday. The identity stays on the Friday, which
   * is why the next run reads the occurrence as placed rather than as missing.
   * Keyed on on_date instead, this is the test that would have failed: the moved
   * slot would have been joined by a fresh one on its original date.
   */
  it("does not place a second copy after somebody moved the first", () => {
    const operator = insertPerson("op_one", true);
    run();
    const friday = slotOn(operator, "cvd_oxide_lp", "2026-11-20");

    const moved = mod.editSlot(operator as never, friday.id, restate(friday, { onDate: "2026-11-21" }));
    expect(moved.schedule).toEqual({ kind: "unrationed", onDate: "2026-11-21" });

    const second = run();

    expect(outcomes(second).placed).toBe(0);
    expect(
      fixture.db
        .prepare(
          `SELECT on_date, placed_for_date FROM slots WHERE placed_by_timetable = 'cvd_oxide_lp'
            ORDER BY placed_for_date`,
        )
        .all()[0],
    ).toEqual({ on_date: "2026-11-21", placed_for_date: "2026-11-20" });
  });
});

/**
 * `그럼에도 불구하고 타 공정 관리자가 특별히 슬롯을 열어줄 수도 있으므로, CVD 슬롯은
 * 다른 관리자들도 계속 열 수 있도록 함.`
 */
describe("a slot a person opened by hand", () => {
  function handOpenCvd(operator: ActiveCaller, onDate: string) {
    return mod.openSlot(operator as never, {
      stepType: "cvd",
      schedule: { kind: "unrationed", onDate },
      beamCurrentNa: null,
      ebeamLoadingCount: null,
      operatorMemo: null,
      requirementSet: null,
      inChargeUserId: null,
    });
  }

  it("is not adopted, not counted, and does not stop the placed one", () => {
    const operator = insertPerson("op_one", true);
    const byHand = handOpenCvd(operator, "2026-11-20");

    const result = run();

    expect(byHand.placedBy).toBeNull();
    expect(datesOf(result, "cvd_oxide_lp")).toContain("2026-11-20");
    expect(outcomes(result).already).toBe(0);
    expect(
      fixture.db
        .prepare("SELECT placed_by_timetable FROM slots WHERE id = ?")
        .get(byHand.id),
    ).toEqual({ placed_by_timetable: null });
    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slots WHERE step_type = 'cvd' AND on_date = '2026-11-20'")
        .get(),
    ).toEqual({ n: 2 });
  });

  it("is still openable on a Friday a run already covers, as many times as asked", () => {
    const operator = insertPerson("op_one", true);
    run();

    handOpenCvd(operator, "2026-11-20");
    handOpenCvd(operator, "2026-11-20");

    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slots WHERE step_type = 'cvd' AND on_date = '2026-11-20'")
        .get(),
    ).toEqual({ n: 3 });
  });

  it("keeps its own opener-only edit rule", () => {
    const owner = insertPerson("op_one", true);
    const other = insertPerson("op_two", true);
    const byHand = handOpenCvd(owner, "2026-11-20");

    expect(mod.listOpenSlots(other).find((slot) => slot.id === byHand.id)?.canEdit).toBe(false);
    expect(() => mod.editSlot(other as never, byHand.id, restate(byHand, {}))).toThrow();
  });
});

/**
 * `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해, 담당자가 부재한
 * 경우엔 다른 담당자를 지정할 수 있도록 함.`
 */
describe("a 공정 관리자 working on a placed slot", () => {
  it("may swap the 담당자 on one they did not open", () => {
    const admin = insertPerson("admin_one", false);
    const oxide = insertPerson("oxide_one", false);
    const cover = insertPerson("saw_one", false);
    nameEquipmentOwner(fixture.db, "cvd", oxide.userId, admin.userId);
    nameEquipmentOwner(fixture.db, "dicing", cover.userId, admin.userId);
    const operator = insertPerson("op_one", true);
    run();

    const friday = slotOn(operator, "cvd_oxide_lp", "2026-11-20");
    expect(friday.owner?.userId).toBe(oxide.userId);
    expect(friday.canEdit).toBe(true);

    const swapped = mod.editSlot(operator as never, friday.id, restate(friday, { inChargeUserId: cover.userId }));

    expect(swapped.owner?.userId).toBe(cover.userId);
    expect(swapped.owner?.email).toBe("saw_one@lab.example");
  });

  it("may close one, and a designer may not", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    run();

    const friday = slotOn(operator, "chip_dicing", "2026-11-20");
    expect(friday.canClose).toBe(true);
    expect(mod.listOpenSlots(designer).find((slot) => slot.id === friday.id)?.canClose).toBe(false);
    expect(() => mod.closeSlot(designer, friday.id)).toThrow();
    expect(mod.closeSlot(operator, friday.id).closedAt).not.toBeNull();
  });

  it("is offered no controls at all on a placed slot without the grant", () => {
    const designer = insertPerson("designer_one", false);
    run();
    for (const slot of mod.listOpenSlots(designer)) {
      expect(slot.canEdit).toBe(false);
      expect(slot.canClose).toBe(false);
    }
  });

  it("cannot edit a placed slot after it is closed", () => {
    const operator = insertPerson("op_one", true);
    run();
    const friday = slotOn(operator, "chip_dicing", "2026-11-20");
    mod.closeSlot(operator, friday.id);

    expect(() => mod.editSlot(operator as never, friday.id, restate(friday, {}))).toThrow();
  });
});

/**
 * The schema half of the same rules, asserted against the CHECKs rather than
 * against the module, because these are what hold when a future route forgets.
 */
describe("what the slots table refuses outright", () => {
  it("refuses a hand-opened slot that claims a timetable", () => {
    const operator = insertPerson("op_one", true);
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES (?, 'cvd', '2026-11-20', 'cvd_oxide_lp', '2026-11-20')`,
        )
        .run(operator.userId),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a placed slot that also names an opener", () => {
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES (NULL, 'cvd', '2026-11-20', NULL, NULL)`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a timetable key with half an identity, which is what the index rests on", () => {
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('cvd', '2026-11-20', 'cvd_oxide_lp', NULL)`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a timetable placing for the wrong machine", () => {
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('dicing', '2026-11-20', 'cvd_oxide_lp', '2026-11-20')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a timetable it has never heard of", () => {
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('cvd', '2026-11-20', 'cvd_oxide_hp', '2026-11-20')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a second placed slot for one occurrence, whatever else differs", () => {
    run("2026-11-20", "2026-11-20");
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('cvd', '2027-05-05', 'cvd_oxide_lp', '2026-11-20')`,
        )
        .run(),
    ).toThrow(/UNIQUE constraint failed/);
  });

  it("refuses a loading count on a machine that loads nothing, and a zero on one that does", () => {
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, ebeam_loading_count, placed_by_timetable, placed_for_date)
           VALUES ('cvd', '2026-11-20', 2, 'cvd_oxide_lp', '2026-11-20')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);

    const operator = insertPerson("op_one", true);
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na, ebeam_loading_count)
           VALUES (?, 'ebeam_litho', '2026-11-24', 30, 20, 0)`,
        )
        .run(operator.userId),
    ).toThrow(/CHECK constraint failed/);
  });

  it("still carries 20 nA, which every placed e-beam window asks for", () => {
    const sql = (
      fixture.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'slots'").get() as { sql: string }
    ).sql;
    expect(sql).toContain("beam_current_na IN (0.5, 1, 2, 5, 10, 20)");
  });
});

/**
 * 0025 is a twelve-step rebuild of a table that already holds rows, so the one
 * question createMigratedDb cannot ask is whether those rows survive it. 0043 is
 * another rebuild of the same table, so this case now covers both.
 */
describe("migrating a database that already has slots", () => {
  it("carries every existing slot across, and adds the three columns as nothing said", async () => {
    const partial = await createDbAtVersion(24);
    try {
      const operator = Number(
        partial.db
          .prepare(
            `INSERT INTO users (username, display_name, email, password_hash, status)
             VALUES ('op_one', '이름 op_one', 'op_one@lab.example', 'not-a-real-hash', 'active')`,
          )
          .run().lastInsertRowid,
      );
      // Version 24's own columns, where an e-beam slot was a start instant and
      // `on_date` was NULL on it. 05:00 UTC is 14:00 the same day in the lab.
      partial.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, beam_current_na,
                              operator_memo, requirement_set)
           VALUES (?, 'ebeam_litho', '2026-11-24 05:00:00', 240, 5, '5 nA', 'kanc_ebeam_v1')`,
        )
        .run(operator);
      partial.db
        .prepare("INSERT INTO slots (opened_by, step_type, on_date, closed_at) VALUES (?, 'cvd', '2026-11-20', '2026-11-19 01:00:00')")
        .run(operator);
      /**
       * Named columns rather than `SELECT *`, because one of them does not
       * survive the migrations under test.
       *
       * `starts_at` is in the v24 row and is gone by the top of the stack, so a
       * star snapshot compared against the rebuilt table would be comparing a
       * column that cannot be there. `on_date` is left out for the opposite
       * reason: it is NULL on the e-beam row here and holds that row's day
       * afterwards, which is the conversion this describe is now also about and
       * is asserted on its own below.
       */
      const before = partial.db
        .prepare(
          `SELECT id, opened_by, step_type, duration_minutes, beam_current_na,
                  operator_memo, requirement_set, closed_at, created_at
             FROM slots ORDER BY id`,
        )
        .all();

      await partial.applyRest();

      const after = partial.db
        .prepare(
          `SELECT id, opened_by, step_type, duration_minutes, on_date, beam_current_na,
                  operator_memo, requirement_set, closed_at, created_at, in_charge_user_id,
                  ebeam_loading_count, placed_by_timetable, placed_for_date
             FROM slots ORDER BY id`,
        )
        .all() as Record<string, unknown>[];

      expect(after).toHaveLength(2);
      for (const [index, row] of after.entries()) {
        expect(row).toMatchObject(before[index] as Record<string, unknown>);
        expect(row.ebeam_loading_count).toBeNull();
        expect(row.placed_by_timetable).toBeNull();
        expect(row.placed_for_date).toBeNull();
      }

      // 0043's conversion on the one row that had an instant, and a copy of the
      // one that already had a day.
      expect(after.map((row) => row.on_date)).toEqual(["2026-11-24", "2026-11-20"]);

      // And the rebuilt table is the one the generator can write to, with every
      // index back. A rebuild that dropped 0024's partial index would pass every
      // assertion above it.
      const indexes = (
        partial.db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'slots'")
          .all() as { name: string }[]
      ).map((row) => row.name);
      expect(indexes).toEqual(
        expect.arrayContaining([
          "idx_slots_open",
          "idx_slots_opened_by",
          "idx_slots_in_charge",
          "idx_slots_placed",
        ]),
      );

      const run = placeTimetableSlots(partial.db, TODAY, "2026-11-20");
      expect(run.records.map((record) => record.outcome)).toEqual(["placed", "placed"]);
    } finally {
      partial.close();
    }
  });
});

describe("the horizon the command uses", () => {
  it("reaches twelve weeks past the day it is given", () => {
    expect(placementHorizon(TODAY)).toBe("2027-02-12");
  });
});

/**
 * WHOSE COMMITMENTS MAY BE MOVED TO A LATER SLOT. A placed slot is any grant
 * holder's to speak for; a hand-opened one is its opener's and its 담당자's.
 */
describe("the grant to move a slot's commitments", () => {
  it("is offered on a placed slot to a grant holder and to nobody else", () => {
    const operator = insertPerson("op_one", true);
    const designer = insertPerson("designer_one", false);
    run();

    expect(slotOn(operator, "ebeam_window", "2026-11-24").canDefer).toBe(true);
    expect(slotOn(designer, "ebeam_window", "2026-11-24").canDefer).toBe(false);
  });

  it("is offered on every placed run, and on a hand-opened slot to its opener alone", () => {
    const operator = insertPerson("op_one", true);
    const other = insertPerson("op_two", true);
    run();
    const byHand = mod.openSlot(operator as never, {
      stepType: "cvd",
      schedule: { kind: "unrationed", onDate: "2026-11-20" },
      beamCurrentNa: null,
      ebeamLoadingCount: null,
      operatorMemo: null,
      requirementSet: null,
      inChargeUserId: null,
    });

    expect(byHand.canDefer).toBe(true);
    expect(mod.listOpenSlots(operator).every((slot) => slot.canDefer)).toBe(true);
    for (const slot of mod.listOpenSlots(other)) {
      expect(slot.canDefer).toBe(slot.placedBy !== null);
    }
  });

  /**
   * THE ONE WAY THIS DIFFERS FROM canEdit AND canClose. `장비에 문제가 생겼을
   * 경우` the operator closes the broken window and then moves the work out of
   * it, in that order, so a closed placed slot still offers the control where
   * the other two have withdrawn.
   */
  it("survives the slot being closed, which the other two do not", () => {
    const operator = insertPerson("op_one", true);
    run();
    const tuesday = slotOn(operator, "ebeam_window", "2026-11-24");
    mod.closeSlot(operator, tuesday.id);

    const closed = mod.listClosedSlotsFor(operator).find((slot) => slot.id === tuesday.id);
    expect(closed?.closedAt).not.toBeNull();
    expect(closed?.canDefer).toBe(true);
    expect(closed?.canEdit).toBe(false);
    expect(closed?.canClose).toBe(false);
  });
});

/**
 * THE TWO WAYS OF RUNNING THE PLACER REACH ONE STATEMENT, walked rather than
 * trusted.
 *
 * Until the button there was one caller, scripts/place-slots.ts, and the header
 * of this module's own file says the exception it carries is bought with a
 * constraint: one statement, every value out of the registry and the schedule
 * rows, nothing taken from a caller. A second caller is where that stops being
 * free. Two paths laying slots by two statements would be two sets of rules
 * about what a placed slot is, and the one that drifted would be the one nobody
 * reads, because the shell command is typed a few times a year.
 *
 * SO IT IS A TEST AND NOT A CONVENTION. `npm run test:web` is a gate; a comment
 * asking the next person to reuse this function is a thing somebody hopes for.
 */
describe("who lays the lab's placed slots", () => {
  const WEB_ROOT = path.resolve(import.meta.dirname, "../..");
  const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
  const PLACER = path.join(WEB_ROOT, "lib/beta/slot-placement.ts");

  const FROM_CLAUSE = /\b(?:import|export)\b([\s\S]*?)\bfrom\s*["']([^"']+)["']/g;

  function resolveSpecifier(from: string, specifier: string): string | null {
    const base = specifier.startsWith("@/")
      ? path.join(WEB_ROOT, specifier.slice(2))
      : specifier.startsWith(".")
        ? path.resolve(path.dirname(from), specifier)
        : null;
    if (base === null) return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) {
      try {
        if (statSync(candidate).isFile()) return candidate;
      } catch {
        continue;
      }
    }
    return null;
  }

  /**
   * Every file this entry reaches for a value, which is the set that actually
   * runs. A type-only clause is erased, exactly as client-bundle-purity.test.ts
   * argues, and a module reached only as a type is a module nothing calls.
   */
  function reachedFrom(entry: string): Set<string> {
    const seen = new Set([entry]);
    const queue = [entry];
    while (queue.length > 0) {
      const file = queue.shift() as string;
      for (const [, clause, specifier] of readFileSync(file, "utf8").matchAll(FROM_CLAUSE)) {
        if (/^\s*type\b/.test(clause)) continue;
        const resolved = resolveSpecifier(file, specifier);
        if (resolved === null || seen.has(resolved)) continue;
        seen.add(resolved);
        queue.push(resolved);
      }
    }
    return seen;
  }

  const CLI = path.join(REPO_ROOT, "scripts/place-slots.ts");
  const ROUTE = path.join(WEB_ROOT, "app/api/beta/slot-placement/route.ts");

  it("has both ways in, and they are the only two", () => {
    expect(statSync(CLI).isFile()).toBe(true);
    expect(statSync(ROUTE).isFile()).toBe(true);
  });

  it("reaches this one module from the shell command and from the button's route alike", () => {
    expect([...reachedFrom(CLI)], "the CLI").toContain(PLACER);
    expect([...reachedFrom(ROUTE)], "the route").toContain(PLACER);
  });

  /**
   * The walker itself, checked against a path that is really absent: slots.ts is
   * the operator's own form and does not reach this module, which is the whole
   * point of this module existing apart from it. Without this, a regex that
   * quietly matched nothing would make the test above pass by reaching
   * everything.
   */
  it("would not claim a module reaches the placer when it does not", () => {
    expect([...reachedFrom(path.join(WEB_ROOT, "lib/beta/slots.ts"))]).not.toContain(PLACER);
  });

  it("calls this one function from both, rather than each writing its own run", () => {
    for (const entry of [CLI, ROUTE]) {
      const reached = [...reachedFrom(entry)].filter((file) => file !== PLACER);
      const callers = reached.filter((file) => readFileSync(file, "utf8").includes("placeTimetableSlots("));
      expect(callers.length, path.relative(REPO_ROOT, entry)).toBeGreaterThan(0);
    }
  });

  /**
   * THE STATEMENT ITSELF, counted. A second caller that grew its own insert
   * would pass every test above and still be a second set of rules about what a
   * placed slot is. slots.ts is the operator's own form and is the other half of
   * the pair this module's header names.
   */
  it("issues the only INSERT against slots besides the operator's own form", () => {
    const sources = [
      ...filesUnder(path.join(WEB_ROOT, "lib")),
      ...filesUnder(path.join(WEB_ROOT, "app")),
      ...filesUnder(path.join(REPO_ROOT, "scripts")),
    ];
    const writers = sources
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => /INSERT\s+INTO\s+slots\b/i.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(WEB_ROOT, file))
      .sort();
    expect(writers).toEqual(["lib/beta/slot-placement.ts", "lib/beta/slots.ts"]);
  });

  function filesUnder(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "node_modules" ? [] : filesUnder(full);
      return entry.isFile() && /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
    });
  }
});
