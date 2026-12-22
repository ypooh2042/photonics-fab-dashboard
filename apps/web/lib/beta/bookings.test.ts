import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { translate, type DictKey } from "@/lib/i18n";
import type { ExposureKind } from "./exposure-alignment";
import type { LayoutLayer } from "./layout-analysis";
import type { FitCheck } from "./slot-fit";
import { addDaysToLabDate, labToday } from "./lab-time";
import type { ActiveCaller } from "./session";
import type { BookingBlockKind, BookingPreflight, SlotContents } from "./bookings";
import { unbroken } from "./fact-run";
import { chosenSlotLabel } from "./slot-pick-naming";
import { formatBeamCurrent, SLOT_STEP_TYPES, STEP_TYPE_RULES } from "./slot-step-types";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The booking boundary against a real migrated database, so 0009's UNIQUE and
 * its foreign keys are exercised by the same code the route runs rather than by
 * a hand-written schema that could drift from both.
 *
 * Every geometry figure here is built in this file, in micrometres, which is
 * the unit the analyzer answers and the layouts table stores. Nothing comes
 * from the lab's own uploads: this repository is public and a fixture is a
 * published number.
 */

type Modules = {
  preflightBooking: typeof import("./bookings").preflightBooking;
  bookSubject: typeof import("./bookings").bookSubject;
  cancelBooking: typeof import("./bookings").cancelBooking;
  bookingsOfChip: typeof import("./bookings").bookingsOfChip;
  bookingsForEditor: typeof import("./bookings").bookingsForEditor;
  bookedWindowOf: typeof import("./bookings").bookedWindowOf;
  slotContentsFor: typeof import("./bookings").slotContentsFor;
  heldFlowFor: typeof import("./bookings").heldFlowFor;
  runsSlotHoldingLayoutFile: typeof import("./bookings").runsSlotHoldingLayoutFile;
  deferSlotBookings: typeof import("./bookings").deferSlotBookings;
  deferChoicesOf: typeof import("./bookings").deferChoicesOf;
  deleteCommission: typeof import("./flows").deleteCommission;
  addCommission: typeof import("./flows").addCommission;
  remainingMinutes: typeof import("./bookings").remainingMinutes;
  isClear: typeof import("./bookings").isClear;
  SLOT_STEP_FLOW_TYPE: typeof import("./bookings").SLOT_STEP_FLOW_TYPE;
  bookingCommandSchema: typeof import("./bookings").bookingCommandSchema;
  runBookingCommand: typeof import("./bookings").runBookingCommand;
  setStep: typeof import("./flows").setStep;
  deleteStep: typeof import("./flows").deleteStep;
  readBookableSlot: typeof import("./slots").readBookableSlot;
  listOpenSlots: typeof import("./slots").listOpenSlots;
  windowsOnDays: typeof import("./slots").windowsOnDays;
  runSlotCommand: typeof import("./slots").runSlotCommand;
  slotCommandSchema: typeof import("./slots").slotCommandSchema;
  addCatalogOption: typeof import("./step-catalog").addCatalogOption;
  newCatalogOptionSchema: typeof import("./step-catalog").newCatalogOptionSchema;
};

let fixture: MigratedDb;
let mod: Modules;

/** A dose and a current that together price the fixtures below into a handful of minutes. */
const DOSE = 300;

/**
 * An exposure step's parameters for the one-dose case, which is what almost
 * every scene here is: 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고,
 * and most of these tests are about something other than how many.
 *
 * The layers are the group's own, and absent they are every layer the slot
 * allows, which is what a step nobody has narrowed means. The scenes that are
 * about two doses write the list out in full.
 */
function oneDose(doseUcCm2: number, layers?: readonly { layer: number; datatype: number }[]) {
  return { exposures: [layers === undefined ? { doseUcCm2 } : { doseUcCm2, layers }] };
}
const CURRENT_NA = 5;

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
    isSlotOperator: true,
  } as unknown as ActiveCaller;
}

/**
 * An e-beam day, which is the member that rations minutes and so the one most
 * of this file is about.
 *
 * THE DAY IS A STAND-IN AND NOTHING HERE COMPARES IT TO NOW. Every path these
 * cases take is handed the slot's id, so the date is a value the row needs and
 * not a fact under test, and a literal keeps a failure reproducible years from
 * now. A case that needs its slot to be *ahead of the lab* is a different case
 * and must take the date off the clock, the way the deferral block's DAYS does
 * and for the reason written there.
 */
function insertSlot(openedBy: number, overrides: Record<string, unknown> = {}): number {
  const row = {
    opened_by: openedBy,
    step_type: "ebeam_litho",
    duration_minutes: 240,
    on_date: "2026-12-01",
    beam_current_na: CURRENT_NA,
    // Nobody's answer by default, which is every e-beam row opened before 0025
    // and is the state that rations no seats. The cases about the seat rule name
    // a count, and every case that is about something else exercises the null.
    ebeam_loading_count: null,
    requirement_set: "kanc_ebeam_v1",
    closed_at: null,
    ...overrides,
  };
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date,
                            beam_current_na, ebeam_loading_count, requirement_set, closed_at)
         VALUES (@opened_by, @step_type, @duration_minutes, @on_date,
                 @beam_current_na, @ebeam_loading_count, @requirement_set, @closed_at)`,
      )
      .run(row).lastInsertRowid,
  );
}

/**
 * An unrationed day, which is the other member unit 13 made and the one this
 * file could not previously book into at all.
 *
 * No allowance, no current and no requirement set, which is every one of the
 * pairings answered at once. The step type defaults to CVD because the owner
 * named CVD and dicing together and they differ in nothing this file tests
 * except the flow step they take.
 */
function insertDateSlot(openedBy: number, overrides: Record<string, unknown> = {}): number {
  return insertSlot(openedBy, {
    step_type: "cvd",
    duration_minutes: null,
    on_date: "2026-12-01",
    beam_current_na: null,
    requirement_set: null,
    ...overrides,
  });
}

/** A preflight's reservation, or null where there is none because the hold is a place in a date slot's run. */
function reservationOf(preflight: BookingPreflight) {
  return preflight.hold?.kind === "minutes" ? preflight.hold.reservation : null;
}

/** What the window had left when the verdict was taken, or null for a slot that rations none. */
function remainingOf(preflight: BookingPreflight): number | null {
  return preflight.hold?.kind === "minutes" ? preflight.hold.remainingMinutes : null;
}

/**
 * A window's remaining minutes, read fresh.
 *
 * It narrows the schedule before asking, because that is the one question
 * slot-schedule.ts made impossible to ask of a date slot. The throw is the
 * test's own, not the module's: a test that reached it would be asking the
 * wrong slot rather than finding a bug.
 */
function remainingMinutesOf(caller: ActiveCaller, slotId: number): number {
  const slot = mod.readBookableSlot(fixture.db, caller, slotId as never);
  if (slot.schedule.kind !== "rationed") throw new Error(`slot ${slotId} rations no minutes`);
  return mod.remainingMinutes(fixture.db, slot.id, slot.schedule);
}

/** A booking's reserved minutes, asserted present, which every booking into a window has. */
function minutesOf(booking: { readonly reservedMinutes: number | null }): number {
  if (booking.reservedMinutes === null) throw new Error("this booking reserves no minutes");
  return booking.reservedMinutes;
}

/** A layer with a box centred on the origin unless moved, sized in micrometres. */
function layer({
  layer: index,
  datatype = 0,
  widthUm,
  heightUm = widthUm,
  cxUm = 0,
  areaUm2 = 1_000_000,
}: {
  layer: number;
  datatype?: number;
  widthUm: number;
  heightUm?: number;
  cxUm?: number;
  areaUm2?: number;
}): LayoutLayer {
  return {
    layer: index,
    datatype,
    area_um2: areaUm2,
    bbox: {
      xmin: cxUm - widthUm / 2,
      xmax: cxUm + widthUm / 2,
      ymin: -heightUm / 2,
      ymax: heightUm / 2,
    },
  };
}

/** A layout that satisfies kanc_ebeam_v1: a 15 mm pattern on the origin and marks on layer 99 outside it. */
function goodLayers(areaUm2 = 1_000_000): LayoutLayer[] {
  return [
    layer({ layer: 1, widthUm: 15_000, areaUm2 }),
    layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
  ];
}

function insertLayout(ownerId: number, layers: readonly LayoutLayer[]): number {
  const fileId = Number(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, ?, 1, 'not-a-real-digest', 'gds')`,
      )
      .run(ownerId, `l${Math.random().toString(36).slice(2)}.gds`).lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
         VALUES (?, 'fixture.gds', ?, -11000, -11000, 11000, 11000, ?)`,
      )
      .run(ownerId, JSON.stringify(layers), fileId).lastInsertRowid,
  );
}

/**
 * Commissioned by default, because an e-beam slot takes a commission and
 * nothing else from 0010 onwards, so that is what almost every scene below
 * needs. A self-run chip is asked for explicitly, which is also how the tests
 * that prove the refusal read.
 */
/** A chip with its prep step at position 1, which says how thick the substrate is. */
function insertChip(
  ownerId: number,
  layoutId: number | null,
  ebeamMode = "commissioned",
  substrateThicknessUm: number | null = 525,
): number {
  const chipId = Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode) VALUES (?, '칩 하나', ?, ?)")
      .run(ownerId, layoutId, ebeamMode).lastInsertRowid,
  );
  insertStep(chipId, 0, "chip_prep", substrateThicknessUm === null ? {} : { substrateThicknessUm });
  return chipId;
}

/** One step at this place after the chip's prep step. */
function insertStep(
  chipId: number,
  position: number,
  stepType = "ebeam_litho",
  params: Record<string, unknown> = oneDose(DOSE),
  commissionId: number | null = null,
): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(chipId, commissionId, position + 1, stepType, JSON.stringify(params)).lastInsertRowid,
  );
}

/** Two of the four marks, which is what an aligned exposure needs and any two will do. */
const TWO_MARKS = { P: { xUm: -2000, yUm: 1500 }, R: { xUm: 2000, yUm: -1500 } };

/**
 * One commission: the row and its three members, written the way addCommission
 * writes them. Only the exposure carries a dose, because only the exposure's
 * dose prices the body, which several tests below are about.
 *
 * The kind is written where it lives, on the exposure member's own parameters.
 */
function insertCommission(
  chipId: number,
  firstPosition = 1,
  exposureParams: Record<string, unknown> = oneDose(DOSE),
  /** 일반 노광 by default, which is the kind that reaches every seat, so a scene about something else is never refused one. */
  exposureKind: ExposureKind = "plain",
) {
  const commissionId = Number(
    fixture.db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId).lastInsertRowid,
  );

  const aligned =
    exposureKind === "aligned" ? { ...exposureParams, alignment: "aligned", alignMarks: TWO_MARKS } : exposureParams;
  const coatingId = insertStep(chipId, firstPosition, "resist_coating", {}, commissionId);
  const exposureId = insertStep(chipId, firstPosition + 1, "ebeam_litho", aligned, commissionId);
  const etchId = insertStep(chipId, firstPosition + 2, "etch", {}, commissionId);
  return {
    commissionId,
    coatingId,
    exposureId,
    etchId,
    subject: { kind: "commission" as const, commissionId },
  };
}

/** One standalone step, as the subject the booking boundary takes. */
function stepSubject(stepId: number) {
  return { kind: "step" as const, stepId };
}

/**
 * The ordinary case: a designer, a correct layout, a commissioned chip, one
 * commission whose exposure carries a dose, and an open e-beam slot.
 */
function scene(overrides: { slot?: Record<string, unknown>; layers?: LayoutLayer[] } = {}) {
  const designer = insertPerson("designer");
  const layoutId = insertLayout(designer.userId, overrides.layers ?? goodLayers());
  const chipId = insertChip(designer.userId, layoutId);
  const body = insertCommission(chipId);
  const slotId = insertSlot(designer.userId, overrides.slot ?? {});
  return { designer, layoutId, chipId, slotId, ...body };
}

function kinds(preflight: BookingPreflight): BookingBlockKind[] {
  return preflight.blocks.map((block) => block.kind);
}

function blockOf<K extends BookingBlockKind>(preflight: BookingPreflight, kind: K) {
  const found = preflight.blocks.find((block) => block.kind === kind);
  if (!found) throw new Error(`no ${kind} block, got ${kinds(preflight).join(", ") || "none"}`);
  return found as Extract<BookingPreflight["blocks"][number], { kind: K }>;
}

/**
 * The rules a verdict warns about, which is where an unmet layout rule goes now
 * that it no longer refuses.
 *
 * Reads the warning rather than filtering `checks`, deliberately: the policy
 * that an unmet rule is a warning lives in layoutWarnings, and a test that
 * filtered the verdicts itself would pass whether or not the surface applied
 * it.
 */
function unmetOf(preflight: BookingPreflight): readonly FitCheck[] {
  return preflight.warnings.find((warning) => warning.kind === "requirements_unmet")?.failed ?? [];
}

function unmetRules(preflight: BookingPreflight): readonly string[] {
  return unmetOf(preflight).map((check) => check.rule);
}

/** What a page showing this row says it was shown when it asks for the row's delete. */
function seenIn(table: "flow_steps" | "commissions", id: number): never {
  const stepType = table === "flow_steps" ? "step_type" : "NULL";
  return fixture.db
    .prepare(`SELECT chip_id AS chipId, ${stepType} AS stepType, created_at AS createdAt FROM ${table} WHERE id = ?`)
    .get(id) as never;
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const bookings = await import("./bookings");
  const flows = await import("./flows");
  const slots = await import("./slots");
  const catalog = await import("./step-catalog");
  mod = {
    preflightBooking: bookings.preflightBooking,
    bookSubject: bookings.bookSubject,
    cancelBooking: bookings.cancelBooking,
    bookingsOfChip: bookings.bookingsOfChip,
    bookingsForEditor: bookings.bookingsForEditor,
    bookedWindowOf: bookings.bookedWindowOf,
    slotContentsFor: bookings.slotContentsFor,
    heldFlowFor: bookings.heldFlowFor,
    runsSlotHoldingLayoutFile: bookings.runsSlotHoldingLayoutFile,
    deferSlotBookings: bookings.deferSlotBookings,
    deferChoicesOf: bookings.deferChoicesOf,
    deleteCommission: flows.deleteCommission,
    addCommission: flows.addCommission,
    remainingMinutes: bookings.remainingMinutes,
    isClear: bookings.isClear,
    SLOT_STEP_FLOW_TYPE: bookings.SLOT_STEP_FLOW_TYPE,
    bookingCommandSchema: bookings.bookingCommandSchema,
    runBookingCommand: bookings.runBookingCommand,
    setStep: flows.setStep,
    deleteStep: flows.deleteStep,
    readBookableSlot: slots.readBookableSlot,
    listOpenSlots: slots.listOpenSlots,
    windowsOnDays: slots.windowsOnDays,
    runSlotCommand: slots.runSlotCommand,
    slotCommandSchema: slots.slotCommandSchema,
    addCatalogOption: catalog.addCatalogOption,
    newCatalogOptionSchema: catalog.newCatalogOptionSchema,
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the preflight on a pairing that works", () => {
  it("clears, prices the step and reports what is left", () => {
    const { designer, subject, slotId } = scene();
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);

    expect(mod.isClear(preflight)).toBe(true);
    expect(remainingOf(preflight)).toBe(240);
    expect(reservationOf(preflight)?.reservedMinutes).toBeGreaterThan(0);
    expect(preflight.checks.every((check) => check.satisfied)).toBe(true);
  });

  it("prices from the measured area, so a bigger measured area costs more minutes", () => {
    const small = scene({ layers: goodLayers(500_000) });
    const cheap = mod.preflightBooking(small.designer, small.subject as never, small.slotId as never);

    const big = insertLayout(small.designer.userId, goodLayers(5_000_000));
    const bigChip = insertChip(small.designer.userId, big);
    const bigBody = insertCommission(bigChip);
    const dear = mod.preflightBooking(small.designer, bigBody.subject as never, small.slotId as never);

    expect(reservationOf(dear)!.patternAreaUm2).toBe(5_000_000);
    expect(reservationOf(dear)!.reservedMinutes).toBeGreaterThan(reservationOf(cheap)!.reservedMinutes);
  });

  it("leaves the marker layer out of the area it prices", () => {
    const { designer, subject, slotId } = scene({ layers: goodLayers(1_000_000) });
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);
    expect(reservationOf(preflight)!.patternAreaUm2).toBe(1_000_000);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(1);
  });
});

describe("the step type a slot takes", () => {
  it("names a flow step type for every slot step type", () => {
    expect(mod.SLOT_STEP_FLOW_TYPE).toEqual({
      ebeam_litho: "ebeam_litho",
      cvd: "cvd",
      dicing: "dicing",
    });
  });

  /**
   * Measured against a window that takes a standalone step, because an e-beam
   * window now refuses a loose step before it ever looks at the type: that
   * refusal is commission_required and the test below it.
   */
  it("refuses a step whose type the slot does not run, and names both", () => {
    const { designer, chipId } = scene();
    const cvd = insertStep(chipId, 4, "cvd", { thicknessNm: 300 });
    const diceSlot = insertDateSlot(designer.userId, { step_type: "dicing" });
    const preflight = mod.preflightBooking(designer, stepSubject(cvd) as never, diceSlot as never);

    expect(kinds(preflight)).toEqual(["step_type_mismatch"]);
    expect(blockOf(preflight, "step_type_mismatch")).toMatchObject({
      slotTakes: "dicing",
      stepIs: "cvd",
    });
  });

  /**
   * THE RULE THIS UNIT IS FOR, at the boundary. An electron-beam window takes a
   * commission and a loose exposure cannot go into one however exactly its type
   * matches, which is what makes a self-run chip's e-beam unbookable without
   * any rule about self-run chips existing.
   */
  it("refuses a standalone step into an e-beam window, whatever its type is", () => {
    const { designer, chipId, slotId } = scene();
    const loose = insertStep(chipId, 4, "ebeam_litho", oneDose(DOSE));
    const preflight = mod.preflightBooking(designer, stepSubject(loose) as never, slotId as never);

    expect(kinds(preflight)).toEqual(["commission_required"]);
    expect(reservationOf(preflight)).toBeNull();
  });

  /**
   * The defect the owner reported, proved at the module boundary. Before 0010
   * this chip would have been read as commissioned work purely because a GDS
   * was attached to it.
   */
  it("offers a self-run chip no e-beam window, however good its layout is", () => {
    const designer = insertPerson("self_runner");
    const layoutId = insertLayout(designer.userId, goodLayers());
    const chipId = insertChip(designer.userId, layoutId, "self_run");
    const exposure = insertStep(chipId, 1, "ebeam_litho", oneDose(DOSE));
    const slotId = insertSlot(designer.userId);

    expect(kinds(mod.preflightBooking(designer, stepSubject(exposure) as never, slotId as never))).toEqual([
      "commission_required",
    ]);
    // And no commission can be added to it either, so there is nothing on this
    // chip an e-beam window will take.
    expect(() => mod.addCommission(designer, chipId as never, 1)).toThrow(
      /chip_not_commissioned/,
    );
  });

  it("says nothing about requirements or capacity once the types do not match", () => {
    const { designer, chipId, slotId } = scene();
    const dicing = insertStep(chipId, 4, "dicing", {});
    const preflight = mod.preflightBooking(designer, stepSubject(dicing) as never, slotId as never);

    expect(preflight.checks).toEqual([]);
    expect(reservationOf(preflight)).toBeNull();
  });

  /**
   * WHAT UNIT 13 CHANGED HERE, and it is the owner's whole point about these
   * two processes. This case read `not_priced` until 0013: a CVD window was a
   * window with no cost model, so the gate refused it and there was no way for
   * anybody to commission a deposition at all. A CVD slot is a date now. It
   * rations nothing, so there is nothing to price, and the verdict clears with
   * a place in that day's run.
   */
  it("takes a CVD step into a CVD date, with nothing priced and nothing reserved", () => {
    const designer = insertPerson("cvd_designer");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()));
    const stepId = insertStep(chipId, 1, "cvd", { thicknessNm: 300 });
    const slotId = insertDateSlot(designer.userId);

    const preflight = mod.preflightBooking(designer, stepSubject(stepId) as never, slotId as never);
    expect(kinds(preflight)).toEqual([]);
    expect(preflight.hold).toEqual({ kind: "place" });
    expect(reservationOf(preflight)).toBeNull();

    const booking = mod.bookSubject(designer, stepSubject(stepId) as never, slotId as never);
    expect(booking.reservedMinutes).toBeNull();
  });

  /** The same for a dicing step, because the owner named the two together. */
  it("takes a dicing step into a dicing date", () => {
    const designer = insertPerson("dicing_designer");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()));
    const stepId = insertStep(chipId, 1, "dicing", {});
    const slotId = insertDateSlot(designer.userId, { step_type: "dicing" });

    expect(kinds(mod.preflightBooking(designer, stepSubject(stepId) as never, slotId as never))).toEqual([]);
    expect(
      mod.bookSubject(designer, stepSubject(stepId) as never, slotId as never).reservedMinutes,
    ).toBeNull();
  });

  /**
   * THE THING THE OWNER ASKED FOR IN SO MANY WORDS. `슬롯이 열리기만 하면
   * 자유롭게 다들 의뢰하는 형식.` Nothing counts what is in a date slot, so a
   * second designer is not refused for being second and a tenth is not either.
   * A capacity check surviving anywhere on this path would show up here.
   */
  it("takes a second and a third commission into one date, because nothing is counting", () => {
    const slotOwner = insertPerson("date_slot_owner");
    const slotId = insertDateSlot(slotOwner.userId);

    for (const name of ["first_asker", "second_asker", "third_asker"]) {
      const designer = insertPerson(name);
      const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()));
      const stepId = insertStep(chipId, 1, "cvd", { thicknessNm: 300 });

      const preflight = mod.preflightBooking(designer, stepSubject(stepId) as never, slotId as never);
      expect(kinds(preflight)).toEqual([]);
      expect(mod.bookSubject(designer, stepSubject(stepId) as never, slotId as never).slotId).toBe(slotId);
    }
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?", slotId)).toBe(3);
  });

  /**
   * A date slot takes a chip with no layout, which is a consequence rather than
   * a rule. A requirement set is what makes a layout necessary and 0013 ties
   * every set to the e-beam, and there is nothing to measure for a slot that
   * rations no minutes.
   */
  it("takes a chip with no layout at all into a date slot", () => {
    const designer = insertPerson("no_gds");
    const chipId = insertChip(designer.userId, null);
    const stepId = insertStep(chipId, 1, "cvd", {});
    const slotId = insertDateSlot(designer.userId);

    expect(kinds(mod.preflightBooking(designer, stepSubject(stepId) as never, slotId as never))).toEqual([]);
  });

  /**
   * The totality this file pins in place of the pricing record 0013 deleted.
   * Every window-shaped step type the registry admits has to produce a
   * reservation, because a window rations minutes and a booking into one has to
   * be measurable. A window step type added with no cost model fails here.
   */
  it("prices every window-shaped step type the registry admits", () => {
    const { designer, subject, slotId } = scene();
    const windows = SLOT_STEP_TYPES.filter((stepType) => STEP_TYPE_RULES[stepType].schedule === "rationed");

    expect(windows).toEqual(["ebeam_litho"]);
    expect(reservationOf(mod.preflightBooking(designer, subject as never, slotId as never))).not.toBeNull();
  });
});

describe("a step with no dose", () => {
  /**
   * The decision this unit had to make. There is nothing to compare against the
   * slot's remaining minutes without an estimate, and defaulting the dose to
   * zero leaves the fixed overhead alone, which reserves a couple of minutes
   * for an exposure that takes tens. So the preflight says the dose is missing
   * and names the step to go and fill in.
   */
  it("is refused, and the step to go and fill in is named", () => {
    const { designer, chipId, slotId } = scene();
    // A second body on the same chip, which two lithography levels is, so the
    // position the refusal names is the exposure member's and not the body's.
    const noDose = insertCommission(chipId, 4, { beamCurrentNa: 2 });
    const preflight = mod.preflightBooking(designer, noDose.subject as never, slotId as never);

    expect(kinds(preflight)).toEqual(["dose_missing"]);
    expect(blockOf(preflight, "dose_missing").position).toBe(6);
    expect(reservationOf(preflight)).toBeNull();
  });

  it("still reports every requirement verdict, so a designer reads both problems at once", () => {
    const designer = insertPerson("both_wrong");
    const layoutId = insertLayout(designer.userId, [layer({ layer: 1, widthUm: 20_000 })]);
    const chipId = insertChip(designer.userId, layoutId);
    const body = insertCommission(chipId, 1, {}, "aligned");
    const slotId = insertSlot(designer.userId);

    const preflight = mod.preflightBooking(designer, body.subject as never, slotId as never);
    // The missing dose still refuses, and the broken rules warn beside it. Two
    // answers about one pairing, which is what stage two and three were
    // separated for; the designer reads both rather than fixing one and
    // discovering the other.
    expect(kinds(preflight)).toEqual(["dose_missing"]);
    expect(unmetRules(preflight)).toEqual(["marker_layer", "pattern_extent"]);
    expect(preflight.checks).toHaveLength(3);
  });

  it("treats a dose of zero as no dose, because zero prices the write time away", () => {
    const { designer, chipId, slotId } = scene();
    const zero = insertCommission(chipId, 4, oneDose(0));
    expect(kinds(mod.preflightBooking(designer, zero.subject as never, slotId as never))).toEqual([
      "dose_missing",
    ]);
  });

  /**
   * The refusal clears when the dose appears, and the dose is written here
   * rather than through setStep because a condition is the only writer of a
   * member's parameters from unit 11 onwards. What a designer actually does is
   * pick a condition that carries one, which the describe below drives end to
   * end; this is the pricing stage on its own.
   */
  it("prices the body once the exposure carries a dose", () => {
    const { designer, chipId, slotId } = scene();
    const body = insertCommission(chipId, 4, {});
    expect(kinds(mod.preflightBooking(designer, body.subject as never, slotId as never))).toEqual([
      "dose_missing",
    ]);

    fixture.db
      .prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?")
      .run(JSON.stringify(oneDose(DOSE)), body.exposureId);

    expect(mod.isClear(mod.preflightBooking(designer, body.subject as never, slotId as never))).toBe(true);
  });
});

/**
 * What 0029 left behind at this boundary. The library of published conditions
 * is gone and `preset_missing` with it, so a body is no longer refused for
 * naming no condition; it is refused when its exposure carries no dose, by the
 * block that was unreachable while a condition guaranteed one.
 */
describe("a commission nobody has typed a dose on", () => {
  it("is refused by the dose block, with the member to go and fill in named", () => {
    const { designer, chipId, slotId } = scene();
    const bare = insertCommission(chipId, 4, {});

    const preflight = mod.preflightBooking(designer, bare.subject as never, slotId as never);

    expect(kinds(preflight)).toEqual(["dose_missing"]);
    expect(blockOf(preflight, "dose_missing").position).toBe(6);
    expect(reservationOf(preflight)).toBeNull();
    expect(() => mod.bookSubject(designer, bare.subject as never, slotId as never)).toThrow(
      /booking_refused/,
    );
  });

  it("clears and books once the dose is typed on the member itself", () => {
    const { designer, chipId, slotId } = scene();
    const bare = insertCommission(chipId, 4, {});

    mod.setStep(designer, bare.exposureId as never, {
      plannedParams: oneDose(DOSE),
      plannedMaterials: {},
      note: null,
    });

    const preflight = mod.preflightBooking(designer, bare.subject as never, slotId as never);
    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)?.reservedMinutes).toBeGreaterThan(0);

    const booking = mod.bookSubject(designer, bare.subject as never, slotId as never);
    expect(
      countOf("SELECT COUNT(*) AS n FROM bookings WHERE id = ? AND commission_id = ?", [
        booking.id,
        bare.commissionId,
      ]),
    ).toBe(1);
  });

  /** A standalone step is untouched, and always was: this gate only ever asked about a body. */
  it("says nothing about a loose step on a date slot", () => {
    const { designer, chipId } = scene();
    const dicing = insertStep(chipId, 4, "dicing", {});
    const diceSlot = insertDateSlot(designer.userId, { step_type: "dicing" });

    expect(kinds(mod.preflightBooking(designer, stepSubject(dicing) as never, diceSlot as never))).toEqual([]);
  });
});

/**
 * WHAT THESE FOUR USED TO ASSERT. Every one of them was a refusal, and the
 * verdict carried the broken rule inside a `requirements_failed` block that made
 * `isClear` false and the write answer 409. The owner said that cost too much
 * freedom for a rule an operator can work around, so each is now a warning
 * beside a verdict that still clears. The numbers are the same numbers: it is
 * the consequence that moved, not the measurement.
 */
describe("the slot's requirements, checked here and nowhere else", () => {
  it("warns about a pattern wider than the square and shows the rule beside both numbers", () => {
    const { designer, subject, slotId } = scene({
      layers: [layer({ layer: 1, widthUm: 16_400 }), layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 })],
    });
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);

    const failed = unmetOf(preflight);
    expect(failed.map((check) => check.rule)).toEqual(["pattern_extent"]);
    expect(failed[0]).toMatchObject({ required: 15, measured: 16.4, unit: "mm" });
    expect(kinds(preflight)).toEqual([]);
    expect(mod.isClear(preflight)).toBe(true);
  });

  it("warns about a pattern off the origin", () => {
    const { designer, subject, slotId } = scene({
      layers: [
        layer({ layer: 1, widthUm: 10_000, cxUm: 2_000 }),
        layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
      ],
    });
    const failed = unmetOf(mod.preflightBooking(designer, subject as never, slotId as never));
    expect(failed.map((check) => check.rule)).toEqual(["pattern_centre"]);
    expect(failed[0].measured).toBe(2);
  });

  /**
   * 정렬 노광인데 99번 레이어에 정렬 마크가 없습니다, asked of the aligned
   * exposure read off the booked body's own e-beam member. A plain exposure
   * finds no pattern already written and is asked nothing about layer 99.
   */
  it("warns an aligned exposure about a layout with no marks on layer 99, and a plain one about nothing", () => {
    const { designer, chipId, subject, slotId } = scene({ layers: [layer({ layer: 1, widthUm: 15_000 })] });
    const aligned = insertCommission(chipId, 4, oneDose(DOSE), "aligned");

    expect(unmetRules(mod.preflightBooking(designer, aligned.subject as never, slotId as never))).toEqual([
      "marker_layer",
    ]);
    const plain = mod.preflightBooking(designer, subject as never, slotId as never);
    expect(unmetRules(plain)).toEqual([]);
    expect(plain.checks.map((check) => check.rule)).toEqual(["pattern_extent", "pattern_centre"]);
  });

  /**
   * Marks are made and placed differently by different people, so where they
   * sit is no rule of the slot's: marks inside the pattern square warn about
   * nothing.
   */
  it("asks nothing about where the marks sit", () => {
    const { designer, chipId, slotId } = scene({
      layers: [
        layer({ layer: 1, widthUm: 15_000 }),
        layer({ layer: 99, widthUm: 12_000, heightUm: 12_000, areaUm2: 400 }),
      ],
    });
    const aligned = insertCommission(chipId, 4, oneDose(DOSE), "aligned");
    expect(unmetOf(mod.preflightBooking(designer, aligned.subject as never, slotId as never))).toEqual([]);
  });

  /**
   * THE WHOLE POINT, AND THE ONE THING NO UNIT TEST ABOVE SAID. A broken rule
   * used to make the write throw; now the row lands. Read back from the table,
   * because `isClear` answering true is the gate's opinion and the row is what
   * the operator's window actually holds.
   */
  it("accepts the booking, and the row carries the minutes the broken rule was priced at", () => {
    const { designer, subject, slotId } = scene({
      layers: [layer({ layer: 1, widthUm: 16_400 }), layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 })],
    });
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);
    const priced = reservationOf(preflight)!.reservedMinutes;

    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    expect(
      countOf("SELECT COUNT(*) AS n FROM bookings WHERE id = ? AND reserved_minutes = ?", [
        booking.id,
        priced,
      ]),
    ).toBe(1);
  });

  /**
   * The line between the two populations, asserted rather than left to the
   * union. A window's minutes belong to everybody booked into it, so a
   * reservation past what is left still refuses, and it refuses even though the
   * layout rule beside it does not.
   */
  it("still refuses a pattern that overruns the window, warning about the rule as well", () => {
    // Wide enough to break the extent rule and large enough in area to overrun
    // the shortest window there is. The two are independent: the bbox decides
    // the rule and the measured area decides the minutes.
    const { designer, subject, slotId } = scene({
      slot: { duration_minutes: 30 },
      layers: [
        layer({ layer: 1, widthUm: 16_400, areaUm2: 20_000_000 }),
        layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
      ],
    });
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);

    expect(unmetRules(preflight)).toEqual(["pattern_extent"]);
    expect(kinds(preflight)).toEqual(["over_capacity"]);
    expect(mod.isClear(preflight)).toBe(false);
    expect(() => mod.bookSubject(designer, subject as never, slotId as never)).toThrow(
      /booking_refused/,
    );
  });

  it("warns about nothing when every rule passes", () => {
    const { designer, subject, slotId } = scene();
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);
    expect(preflight.warnings).toEqual([]);
    expect(preflight.checks.every((check) => check.satisfied)).toBe(true);
  });

  it("needs a layout at all when the slot states requirements", () => {
    const designer = insertPerson("no_layout");
    const chipId = insertChip(designer.userId, null);
    const body = insertCommission(chipId);
    const slotId = insertSlot(designer.userId);

    expect(kinds(mod.preflightBooking(designer, body.subject as never, slotId as never))).toContain(
      "layout_missing",
    );
  });

  /**
   * Found by reading the page rather than by any gate. Both the requirement
   * stage and the pricing stage wanted a layout and both said so, so a chip
   * with no GDS read the same sentence twice.
   */
  it("says a layout is missing once, however many stages wanted one", () => {
    const designer = insertPerson("said_twice");
    const chipId = insertChip(designer.userId, null);
    const body = insertCommission(chipId);

    const withRequirements = insertSlot(designer.userId);
    expect(kinds(mod.preflightBooking(designer, body.subject as never, withRequirements as never))).toEqual([
      "layout_missing",
    ]);

    // The other cause on its own: no requirement set, so nothing needs a layout
    // to measure against, and the estimate still does.
    const noRequirements = insertSlot(designer.userId, { requirement_set: null });
    expect(kinds(mod.preflightBooking(designer, body.subject as never, noRequirements as never))).toEqual([
      "layout_missing",
    ]);
  });

  /**
   * The program's premise, at the module level. A layout that satisfies no
   * slot is a perfectly good layout, and the rules bind only at this boundary.
   */
  it("leaves a flow nobody books entirely alone, however wrong its layout is", () => {
    const designer = insertPerson("self_runner");
    const broken = insertLayout(designer.userId, [layer({ layer: 1, widthUm: 40_000, cxUm: 9_000 })]);
    const chipId = insertChip(designer.userId, broken);
    const stepId = insertStep(chipId, 1, "ebeam_litho", {});

    // Every write a designer makes to their own flow still works, and nothing
    // in this module was consulted.
    const saved = mod.setStep(designer, stepId as never, {
      plannedParams: oneDose(42),
      plannedMaterials: {},
      note: "내 공정",
    });
    expect(saved.note).toBe("내 공정");
    expect(countOf("SELECT COUNT(*) AS n FROM bookings")).toBe(0);
  });
});

describe("the slot's remaining minutes", () => {
  it("is the window's length minus the sum of its bookings", () => {
    const { designer, chipId, slotId } = scene({ slot: { duration_minutes: 120 } });
    expect(remainingMinutesOf(designer, slotId)).toBe(120);

    const first = mod.bookSubject(designer, insertCommission(chipId, 4).subject as never, slotId as never);
    const second = mod.bookSubject(designer, insertCommission(chipId, 7).subject as never, slotId as never);
    expect(remainingMinutesOf(designer, slotId)).toBe(120 - minutesOf(first) - minutesOf(second));
  });

  it("refuses a booking that does not fit, with the two numbers a designer has to compare", () => {
    const { designer, subject, slotId } = scene({
      slot: { duration_minutes: 30 },
      layers: goodLayers(5_000_000),
    });
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);
    const block = blockOf(preflight, "over_capacity");

    expect(block.remainingMinutes).toBe(30);
    expect(block.reservedMinutes).toBeGreaterThan(30);
    expect(block.reservedMinutes).toBe(reservationOf(preflight)!.reservedMinutes);
    expect(() => mod.bookSubject(designer, subject as never, slotId as never)).toThrow(/booking_refused/);
  });

  it("fills up, so the booking after the last one that fits is refused", () => {
    const { designer, chipId, slotId } = scene({ slot: { duration_minutes: 30 }, layers: goodLayers(1_500_000) });
    const one = mod.bookSubject(designer, insertCommission(chipId, 4).subject as never, slotId as never);
    const left = remainingMinutesOf(designer, slotId);

    const next = insertCommission(chipId, 7);
    const preflight = mod.preflightBooking(designer, next.subject as never, slotId as never);
    expect(remainingOf(preflight)).toBe(left);
    expect(left).toBeLessThan(minutesOf(one));
    expect(kinds(preflight)).toEqual(["over_capacity"]);
  });

  it("gives the minutes back when the booking is cancelled", () => {
    const { designer, subject, slotId, chipId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    expect(remainingMinutesOf(designer, slotId)).toBe(240 - minutesOf(booking));

    mod.cancelBooking(designer, booking.id);
    expect(remainingMinutesOf(designer, slotId)).toBe(240);
    expect(mod.bookingsOfChip(chipId as never)).toHaveLength(0);
  });
});

describe("double booking", () => {
  it("refuses a second booking of one commission and says where the first one is", () => {
    const { designer, subject, slotId, commissionId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);

    const second = insertSlot(designer.userId, { on_date: "2026-12-02" });
    const preflight = mod.preflightBooking(designer, subject as never, second as never);
    expect(kinds(preflight)).toEqual(["already_booked"]);
    expect(blockOf(preflight, "already_booked").slotId).toBe(slotId);

    expect(() => mod.bookSubject(designer, subject as never, second as never)).toThrow(/booking_refused/);
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE commission_id = ?", commissionId)).toBe(1);
  });

  it("refuses the same step into the same slot twice", () => {
    const { designer, subject, slotId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);
    expect(() => mod.bookSubject(designer, subject as never, slotId as never)).toThrow(/booking_refused/);
  });
});

describe("a closed slot", () => {
  it("takes no new booking, and says it is closed rather than that it does not exist", () => {
    const { designer, subject, slotId } = scene({ slot: { closed_at: "2026-12-01 10:00:00" } });
    expect(kinds(mod.preflightBooking(designer, subject as never, slotId as never))).toEqual([
      "slot_closed",
    ]);
    expect(() => mod.bookSubject(designer, subject as never, slotId as never)).toThrow(/booking_refused/);
  });

  /** The decision, from the booking's end: closing withdraws the offer and leaves the promise. */
  it("keeps the booking that was made while it was open", () => {
    const { designer, subject, slotId, chipId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(slotId);

    expect(mod.bookingsOfChip(chipId as never).map((held) => held.id)).toEqual([booking.id]);
    expect(countOf("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?", slotId)).toBe(1);
  });

  it("still lets the designer cancel out of it", () => {
    const { designer, subject, slotId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(slotId);

    mod.cancelBooking(designer, booking.id);
    expect(countOf("SELECT COUNT(*) AS n FROM bookings")).toBe(0);
  });
});

/**
 * WHAT A BOOKING TAKES AWAY FROM THE DESIGNER, WHICH IS NO LONGER THE FORM.
 *
 * `의뢰 슬롯을 예약하면 왜 파라미터 수정을 못하게 하는지 모르겠음. 파라미터 수정은
 * 가능하게 해야함.` setStep refused every write to a booked step and to every
 * member of a booked body, and the reason was the reservation: the minutes were
 * priced from those exact values. These assert the replacement. The write lands,
 * the reservation does not move under it, and the re-priced estimate reaches
 * both the designer's panel and the operator who has to run the window.
 */
describe("a booked commission takes edits and reports what they cost", () => {
  /**
   * One booked body plus the operator who runs its window, because the warning
   * has two readers and the operator's is the one the refusal used to guarantee.
   *
   * 200_000 um² of pattern at DOSE in a 5 nA window, which prices at five
   * minutes of a 240 minute window, so there is room above it for an edit to
   * grow into without hitting over_capacity on the way.
   */
  function booked(exposureParams: Record<string, unknown> = oneDose(DOSE)) {
    const opener = insertPerson("hold_opener");
    const slotId = insertSlot(opener.userId);
    const designer = insertPerson("hold_designer");
    const layoutId = insertLayout(designer.userId, goodLayers(200_000));
    const chipId = insertChip(designer.userId, layoutId);
    const body = insertCommission(chipId, 1, exposureParams, "plain");
    const booking = mod.bookSubject(designer, body.subject as never, slotId as never);
    return { opener, designer, slotId, chipId, booking, ...body };
  }

  function heldWarningsOf(opener: ActiveCaller, bookingId: number) {
    return mod.heldFlowFor(opener, bookingId as never).warnings;
  }

  function paramsOf(stepId: number): Record<string, unknown> {
    const row = fixture.db
      .prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?")
      .get(stepId) as { p: string };
    return JSON.parse(row.p) as Record<string, unknown>;
  }

  it("stores a rewrite of the exposure the reservation was priced from", () => {
    const { designer, exposureId } = booked();

    mod.setStep(designer, exposureId as never, {
      plannedParams: { ...oneDose(DOSE), developS: 90 },
      plannedMaterials: {},
      note: "조건 수정",
    });

    expect(paramsOf(exposureId)).toEqual({ ...oneDose(DOSE), developS: 90 });
    expect(countOf("SELECT COUNT(*) AS n FROM flow_steps WHERE id = ? AND note = '조건 수정'", exposureId)).toBe(1);
  });

  /**
   * The reason 0010 moved the uniqueness off flow_step_id, read from the other
   * end. One booking covers three steps and only the exposure's dose set the
   * minutes, so the guard had to cover all three; now that the write lands, it
   * has to land on all three, because a coating whose save is refused while its
   * exposure's is accepted is the same form behaving two ways.
   */
  it("stores a rewrite of the coating and of the etch, which name no booking of their own", () => {
    const { designer, coatingId, etchId } = booked();

    for (const memberId of [coatingId, etchId]) {
      mod.setStep(designer, memberId as never, { plannedParams: {}, plannedMaterials: {}, note: "고침" });
    }
    expect(countOf("SELECT COUNT(*) AS n FROM flow_steps WHERE note = '고침'")).toBe(2);
  });

  /** Do not cry wolf. A develop time is not an input to the estimate, so nothing happened to anybody. */
  it("says nothing when the edit leaves the estimate inside the reservation", () => {
    const { designer, opener, booking, exposureId } = booked();

    mod.setStep(designer, exposureId as never, {
      plannedParams: { ...oneDose(DOSE), developS: 90 },
      plannedMaterials: {},
      note: null,
    });

    expect(heldWarningsOf(opener, booking.id)).toEqual([]);
  });

  /**
   * `예상 노광 시간 103분, 지금 조건으로는 N분` is a sentence somebody can act on and
   * `값이 바뀌었습니다` is not, so both figures travel.
   *
   * THE SECOND FIGURE IS THE GATE'S OWN, which is what this asserts rather than
   * merely that it grew. The expectation is a fresh preflight of a second body
   * carrying the new dose into the same window, so the warning and the gate are
   * one answer read twice. A literal here would have been this test's own
   * arithmetic agreeing with itself.
   */
  it("warns with both figures when the edit outgrows the reservation", () => {
    const { designer, opener, chipId, slotId, booking, exposureId } = booked();
    const hotter = oneDose(DOSE * 30);

    mod.setStep(designer, exposureId as never, {
      plannedParams: hotter,
      plannedMaterials: {},
      note: null,
    });

    const priced = reservationOf(
      mod.preflightBooking(designer, insertCommission(chipId, 4, hotter).subject as never, slotId as never),
    );
    expect(heldWarningsOf(opener, booking.id)).toEqual([
      {
        kind: "hold_outgrown",
        reservedMinutes: minutesOf(booking),
        estimatedMinutes: priced!.reservedMinutes,
        // Off the same price as the minutes beside it, for this test's own
        // reason: the dose is what moved the figure, and the warning saying a
        // different one from the gate would be the drift D130's follow-up row
        // asked the box to close.
        dosesUcCm2: priced!.dosesUcCm2,
      },
    ]);
    expect(priced!.dosesUcCm2).toEqual([DOSE * 30]);
    expect(priced!.reservedMinutes).toBeGreaterThan(minutesOf(booking));
  });

  /** Only the facility moves a reservation, so the row the window rations against is untouched. */
  it("leaves the reserved minutes exactly where the booking put them", () => {
    const { designer, slotId, booking, exposureId } = booked();

    mod.setStep(designer, exposureId as never, {
      plannedParams: oneDose(DOSE * 30),
      plannedMaterials: {},
      note: null,
    });

    expect(countOf("SELECT reserved_minutes AS n FROM bookings WHERE id = ?", booking.id)).toBe(
      minutesOf(booking),
    );
    expect(remainingMinutesOf(designer, slotId)).toBe(240 - minutesOf(booking));
  });

  it("drops the warning when the designer puts the dose back", () => {
    const { designer, opener, booking, exposureId } = booked();
    const write = (params: Record<string, unknown>) =>
      mod.setStep(designer, exposureId as never, {
        plannedParams: params,
        plannedMaterials: {},
        note: null,
      });

    write(oneDose(DOSE * 30));
    expect(heldWarningsOf(opener, booking.id).map((warning) => warning.kind)).toEqual([
      "hold_outgrown",
    ]);

    write(oneDose(DOSE));
    expect(heldWarningsOf(opener, booking.id)).toEqual([]);
  });

  /**
   * THE HOLE OPENING THE FORM MADE, SAID OUT LOUD. dose_missing and
   * no_exposed_layer refuse a booking because letting one through sends a job to
   * the machine with no instruction on it, and PLANNED_STEP_PARAMS relaxes
   * presence, so an emptied dose box now stores on a step a window is holding.
   * Nothing can refuse it after the fact, so the operator is told instead.
   */
  it("warns that nothing can be priced when the exposure stops naming a dose", () => {
    const { designer, opener, booking, exposureId } = booked();

    mod.setStep(designer, exposureId as never, {
      plannedParams: {},
      plannedMaterials: {},
      note: null,
    });

    expect(heldWarningsOf(opener, booking.id)).toEqual([
      { kind: "hold_unpriceable", reservedMinutes: minutesOf(booking) },
    ]);
  });

  /**
   * The same answer for the other way an exposure stops saying what it writes.
   *
   * THE FIELD BLOCKS AND NOT THE MARKERS, WHICH THIS CASE NAMED UNTIL THE OWNER
   * SPLIT THE TWO. `goodLayers` draws the marker layer and a dose naming it now
   * writes it, so that edit prices fine and warns about nothing. The field
   * blocks are the choice no exposure can resolve.
   */
  it("warns the same way when the chosen layers come to nothing the slot allows", () => {
    const { designer, opener, booking, exposureId } = booked();

    mod.setStep(designer, exposureId as never, {
      plannedParams: oneDose(DOSE, [{ layer: 100, datatype: 0 }]),
      plannedMaterials: {},
      note: null,
    });

    expect(heldWarningsOf(opener, booking.id)).toEqual([
      { kind: "hold_unpriceable", reservedMinutes: minutesOf(booking) },
    ]);
  });

  /**
   * THE TWO HALVES OF THE RULE ON ONE SUBJECT. The boxes are open and the step
   * cannot be taken away, and the second is not a leftover: deleteStep hands a
   * commitment back and there is no figure anybody could be shown afterwards,
   * because the work the reservation described would be gone.
   *
   * A loose CVD step in a date slot, because that is the only subject where
   * deleteStep reaches the booking guard at all: a commission's member answers
   * `commission_indivisible` first, which is 0010's rule about bodies and not
   * about bookings. The date slot reserves nothing, which is also why this
   * holding carries no hold warning however the step is rewritten.
   */
  it("still refuses a delete of a booked step while taking a rewrite of it", () => {
    const designer = insertPerson("loose_designer");
    const chipId = insertChip(designer.userId, null, "self_run");
    const stepId = insertStep(chipId, 1, "cvd", {});
    const dateSlot = insertDateSlot(designer.userId);
    const booking = mod.bookSubject(designer, stepSubject(stepId) as never, dateSlot as never);

    expect(() => mod.deleteStep(designer, stepId as never, seenIn("flow_steps", stepId))).toThrow(/step_booked/);

    mod.setStep(designer, stepId as never, {
      plannedParams: { thicknessNm: 120 },
      plannedMaterials: {},
      note: null,
    });
    expect(paramsOf(stepId)).toEqual({ thicknessNm: 120 });
    expect(mod.heldFlowFor(designer, booking.id as never).warnings).toEqual([]);
  });

  it("refuses a delete of the body, so minutes are never handed back without somebody saying so", () => {
    const { designer, subject, slotId, commissionId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);

    expect(() => mod.deleteCommission(designer, commissionId as never, seenIn("commissions", commissionId))).toThrow(/commission_booked/);
    expect(countOf("SELECT COUNT(*) AS n FROM flow_steps WHERE commission_id = ?", commissionId)).toBe(3);
  });

  /**
   * The sharper version of the rule above. A loading takes two aligned
   * exposures and four in all, so the two kinds do not cost the same seat, and
   * flipping the exposure member's answer under a standing booking would change
   * what that run holds with nobody told. Cancelling is how a designer takes a
   * commitment back.
   */
  it("refuses a change of the exposure kind while a window names the body", () => {
    const { designer, subject, slotId, exposureId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);

    expect(() =>
      mod.setStep(designer, exposureId as never, {
        plannedParams: { ...oneDose(DOSE), alignment: "aligned", alignMarks: TWO_MARKS },
        plannedMaterials: {},
        note: null,
      }),
    ).toThrow(/commission_booked/);
    expect(paramsOf(exposureId)).toEqual(oneDose(DOSE));
  });

  it("takes the change once the booking is cancelled", () => {
    const { designer, subject, slotId, exposureId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    mod.cancelBooking(designer, booking.id);

    const aligned = { ...oneDose(DOSE), alignment: "aligned", alignMarks: TWO_MARKS };
    mod.setStep(designer, exposureId as never, { plannedParams: aligned, plannedMaterials: {}, note: null });
    expect(paramsOf(exposureId)).toEqual(aligned);
  });

  /**
   * What a cancellation gives back is the whole member, numbers included. Until
   * 0029 it gave back only the note, because the published condition was the
   * only writer of the parameters; with the library withdrawn the member's own
   * boxes are the only writer, so the dose is a designer's again.
   */
  it("gives the whole member back the moment the booking is cancelled, dose included", () => {
    const { designer, subject, slotId, exposureId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    mod.cancelBooking(designer, booking.id);

    const saved = mod.setStep(designer, exposureId as never, {
      plannedParams: oneDose(DOSE * 2),
      plannedMaterials: {},
      note: "창 바꿔서 다시",
    });

    expect(saved.note).toBe("창 바꿔서 다시");
    expect(
      (fixture.db.prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?").get(exposureId) as {
        p: string;
      }).p,
    ).toBe(JSON.stringify(oneDose(DOSE * 2)));
  });

  it("leaves every step outside the body editable", () => {
    const { designer, chipId, subject, slotId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);
    const other = insertStep(chipId, 4, "cleaning", {});

    const stages = [{ cleaning_chemistry: { kind: "typed", text: "아세톤" }, durationMin: 1.5 }];
    const saved = mod.setStep(designer, other as never, {
      plannedParams: { stages },
      plannedMaterials: {},
      note: null,
    });
    expect(saved.plannedParams).toEqual({ stages });
  });
});

describe("the band in the editor", () => {
  it("is the presence of a row rather than anything stored on the step or the commission", () => {
    const { designer, chipId, subject, slotId, commissionId, exposureId } = scene();
    expect(mod.bookingsOfChip(chipId as never)).toHaveLength(0);

    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    expect(mod.bookingsForEditor(designer, chipId as never).commissions.get(commissionId as never)).toMatchObject({
      booking: { slotId, reservedMinutes: booking.reservedMinutes },
    });

    // Nothing on either table changed, which is what makes the band derived.
    for (const [table, id] of [
      ["flow_steps", exposureId],
      ["commissions", commissionId],
    ] as const) {
      const columns = fixture.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
      expect(Object.keys(columns)).not.toContain("booked");
      expect(Object.keys(columns)).not.toContain("slot_id");
      expect(Object.keys(columns)).not.toContain("guaranteed");
    }

    mod.cancelBooking(designer, booking.id);
    expect(mod.bookingsOfChip(chipId as never)).toHaveLength(0);
    expect(mod.bookingsForEditor(designer, chipId as never).commissions.size).toBe(0);
  });

  /** A commission's booking is keyed by the body and a standalone step's by the step, so the editor cannot attach one to the other. */
  it("keeps a commission's booking and a standalone step's booking in separate maps", () => {
    const { designer, chipId, subject, slotId, commissionId } = scene();
    mod.bookSubject(designer, subject as never, slotId as never);

    const dicing = insertStep(chipId, 4, "dicing", {});
    const diceSlot = insertDateSlot(designer.userId, { step_type: "dicing" });
    mod.bookSubject(designer, stepSubject(dicing) as never, diceSlot as never);

    const booked = mod.bookingsForEditor(designer, chipId as never);
    expect(booked.commissions.has(commissionId as never)).toBe(true);
    expect(booked.steps.has(dicing as never)).toBe(true);
    // One chip, two bookings, one in each map. The commission's holds minutes
    // and the dicing step's holds a place, which is what the maps are keyed by
    // subject rather than by slot for.
    expect(minutesOf(booked.commissions.get(commissionId as never)!.booking)).toBeGreaterThan(0);
    expect(booked.steps.get(dicing as never)!.booking.reservedMinutes).toBeNull();
  });
});

describe("somebody else's work", () => {
  it("answers not found for a commission on another designer's chip", () => {
    const { subject, slotId } = scene();
    const stranger = insertPerson("stranger");
    expect(() => mod.preflightBooking(stranger, subject as never, slotId as never)).toThrow(/not_found/);
  });

  it("answers not found for another designer's booking", () => {
    const { designer, subject, slotId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    const stranger = insertPerson("stranger_two");

    expect(() => mod.cancelBooking(stranger, booking.id)).toThrow(/not_found/);
    expect(countOf("SELECT COUNT(*) AS n FROM bookings")).toBe(1);
  });

  it("lets a designer book into a slot somebody else opened", () => {
    const operator = insertPerson("operator");
    const slotId = insertSlot(operator.userId);
    const designer = insertPerson("other_designer");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()));
    const body = insertCommission(chipId);

    const booking = mod.bookSubject(designer, body.subject as never, slotId as never);
    expect(booking.bookedBy).toBe(designer.userId);
  });
});

describe("the command boundary", () => {
  it("refuses a command with no subject", () => {
    expect(mod.bookingCommandSchema.safeParse({ type: "preflight", slotId: 1 }).success).toBe(false);
  });

  /** A subject names one kind and one id. Neither a bare step id nor both kinds at once is a shape this takes. */
  it("refuses a subject that is not one of the two kinds", () => {
    expect(mod.bookingCommandSchema.safeParse({ type: "book", stepId: 1, slotId: 1 }).success).toBe(false);
    expect(
      mod.bookingCommandSchema.safeParse({ type: "book", subject: { kind: "both", stepId: 1 }, slotId: 1 })
        .success,
    ).toBe(false);
  });

  it("refuses an id that is not a positive integer", () => {
    expect(
      mod.bookingCommandSchema.safeParse({ type: "book", subject: { kind: "step", stepId: 0 }, slotId: 1 })
        .success,
    ).toBe(false);
    expect(
      mod.bookingCommandSchema.safeParse({
        type: "book",
        subject: { kind: "commission", commissionId: 0 },
        slotId: 1,
      }).success,
    ).toBe(false);
    expect(
      mod.bookingCommandSchema.safeParse({ type: "cancel", bookingId: -2 }).success,
    ).toBe(false);
  });

  it("answers a book command with the booking and the verdict that now holds", () => {
    const { designer, subject, slotId } = scene();
    const result = mod.runBookingCommand(designer, {
      type: "book",
      subject: subject as never,
      slotId: slotId as never,
    });
    expect(result.booking).not.toBeNull();
    expect(result.booking?.subject).toEqual(subject);
    // The commission is booked now, so the fresh verdict says so rather than clearing.
    expect(kinds(result.preflight!)).toEqual(["already_booked"]);
  });

  it("books the minutes the page showed and no others, and still takes a page that says nothing", () => {
    const { designer, subject, slotId } = scene();
    const hold = mod.preflightBooking(designer, subject as never, slotId as never).hold;
    if (hold?.kind !== "minutes") throw new Error("expected a window that rations minutes");
    const shown = hold.reservation.reservedMinutes;
    const press = (shownMinutes?: number | null) =>
      mod.runBookingCommand(
        designer,
        mod.bookingCommandSchema.parse({ type: "book", subject, slotId, shownMinutes }),
      );

    for (const other of [shown - 1, null]) {
      expect(() => press(other)).toThrow(expect.objectContaining({ code: "booking_changed" }));
    }
    expect(countOf("SELECT COUNT(*) AS n FROM bookings")).toBe(0);

    const { booking } = press(shown);
    expect(booking?.reservedMinutes).toBe(shown);
    mod.cancelBooking(designer, booking!.id);
    expect(press().booking?.reservedMinutes).toBe(shown);
  });

  it("answers a cancel command by removing the row", () => {
    const { designer, subject, slotId } = scene();
    const booking = mod.bookSubject(designer, subject as never, slotId as never);
    mod.runBookingCommand(designer, { type: "cancel", bookingId: booking.id });
    expect(countOf("SELECT COUNT(*) AS n FROM bookings")).toBe(0);
  });
});

/**
 * THE SECOND THING AN E-BEAM WINDOW RATIONS. `정렬 노광 칩은 1로당 2개, 일반 노광
 * 칩은 1로딩당 2개까지 가능함. (정렬 노광 칩 2칸은 일반 노광 칩도 들어갈 수 있음.)`
 *
 * Through the real gate against a migrated database, like everything else here,
 * and every count read back off the rows rather than off the verdict that was
 * just taken.
 */
describe("the seats a window's loadings hold", () => {
  /**
   * One designer, one window, and a way to put another commission into it.
   *
   * The commissions share one chip and one layout, which is what keeps the
   * minutes identical across them: these cases are about seats, and a 240 minute
   * window holding exposures of a fifth of a square millimetre each has minutes
   * to spare for every one of them. The case that wants both ceilings at once
   * says so and shortens the window.
   */
  function seatScene(loadings: number | null, slot: Record<string, unknown> = {}) {
    const designer = insertPerson("designer");
    const layoutId = insertLayout(designer.userId, goodLayers(200_000));
    const chipId = insertChip(designer.userId, layoutId);
    const slotId = insertSlot(designer.userId, { ebeam_loading_count: loadings, ...slot });
    let made = 0;
    const commission = (exposureKind: ExposureKind) => {
      made += 1;
      return insertCommission(chipId, made * 3 - 2, oneDose(DOSE), exposureKind);
    };
    return { designer, chipId, slotId, commission };
  }

  /** Every commission in one slot, with the kind its exposure member asks for, in the order the lab was asked. */
  function heldIn(slotId: number) {
    return fixture.db
      .prepare(
        `SELECT b.commission_id,
                COALESCE(json_extract(e.planned_params, '$.alignment'), 'plain') AS exposure_kind
           FROM bookings b
           JOIN flow_steps e ON e.commission_id = b.commission_id AND e.step_type = 'ebeam_litho'
          WHERE b.slot_id = ? ORDER BY b.created_at, b.id`,
      )
      .all(slotId) as { commission_id: number; exposure_kind: string }[];
  }

  it("refuses a third aligned commission on the kind's own ceiling, with both numbers", () => {
    const { designer, slotId, commission } = seatScene(1);
    const first = commission("aligned");
    const second = commission("aligned");
    mod.bookSubject(designer, first.subject as never, slotId as never);
    mod.bookSubject(designer, second.subject as never, slotId as never);

    const third = commission("aligned");
    const preflight = mod.preflightBooking(designer, third.subject as never, slotId as never);

    expect(blockOf(preflight, "loading_full")).toEqual({
      kind: "loading_full",
      bound: "kind",
      exposureKind: "aligned",
      seats: 2,
      taken: 2,
    });
    expect(() => mod.bookSubject(designer, third.subject as never, slotId as never)).toThrow(
      /booking_refused/,
    );
    // Read off the rows rather than off the verdict, which is the only version
    // of this that says the write path refused as well as the gate did.
    expect(heldIn(slotId).map((row) => row.commission_id)).toEqual([
      first.commissionId,
      second.commissionId,
    ]);
  });

  /**
   * THE OWNER'S PARENTHESIS, AT THE BOUNDARY. The two aligned seats being gone
   * does not close the window: the other two take a plain exposure, and this is
   * the booking that proves they still do.
   */
  it("takes a plain commission as the third, in the window that refused the aligned one", () => {
    const { designer, slotId, commission } = seatScene(1);
    mod.bookSubject(designer, commission("aligned").subject as never, slotId as never);
    mod.bookSubject(designer, commission("aligned").subject as never, slotId as never);

    const plain = commission("plain");
    expect(mod.isClear(mod.preflightBooking(designer, plain.subject as never, slotId as never))).toBe(true);
    mod.bookSubject(designer, plain.subject as never, slotId as never);

    expect(heldIn(slotId).map((row) => row.exposure_kind)).toEqual(["aligned", "aligned", "plain"]);
  });

  it("refuses a fifth commission of either kind on the window's own total", () => {
    const { designer, slotId, commission } = seatScene(1);
    for (const kind of ["aligned", "plain", "aligned", "plain"] as const) {
      mod.bookSubject(designer, commission(kind).subject as never, slotId as never);
    }
    expect(heldIn(slotId)).toHaveLength(4);

    for (const fifth of ["aligned", "plain"] as const) {
      const preflight = mod.preflightBooking(designer, commission(fifth).subject as never, slotId as never);
      expect(blockOf(preflight, "loading_full")).toEqual({
        kind: "loading_full",
        bound: "every",
        exposureKind: fifth,
        seats: 4,
        taken: 4,
      });
    }
    expect(heldIn(slotId)).toHaveLength(4);
  });

  /**
   * A SLOT WITH NO LOADING COUNT RATIONS NO SEATS. Every e-beam window opened
   * before 0025 is in that state, so the rule has to be that nothing is refused
   * rather than that a 1 is assumed.
   */
  it("refuses nothing on seats in a window that states no loading count", () => {
    const { designer, slotId, commission } = seatScene(null);
    for (let n = 0; n < 5; n += 1) {
      const body = commission("aligned");
      expect(kinds(mod.preflightBooking(designer, body.subject as never, slotId as never))).toEqual([]);
      mod.bookSubject(designer, body.subject as never, slotId as never);
    }
    expect(heldIn(slotId)).toHaveLength(5);
    expect(fixture.db.prepare("SELECT ebeam_loading_count FROM slots WHERE id = ?").get(slotId)).toEqual({
      ebeam_loading_count: null,
    });
  });

  it("doubles both ceilings for two loadings", () => {
    const { designer, slotId, commission } = seatScene(2);
    for (let n = 0; n < 4; n += 1) {
      mod.bookSubject(designer, commission("aligned").subject as never, slotId as never);
    }

    const fifth = mod.preflightBooking(designer, commission("aligned").subject as never, slotId as never);
    expect(blockOf(fifth, "loading_full")).toMatchObject({ bound: "kind", seats: 4, taken: 4 });

    for (let n = 0; n < 4; n += 1) {
      mod.bookSubject(designer, commission("plain").subject as never, slotId as never);
    }
    expect(heldIn(slotId)).toHaveLength(8);

    const ninth = mod.preflightBooking(designer, commission("plain").subject as never, slotId as never);
    expect(blockOf(ninth, "loading_full")).toMatchObject({ bound: "every", seats: 8, taken: 8 });
  });

  /**
   * The two ceilings are independent, so a designer meets both at once rather
   * than fixing one and discovering the other. The window is short and the third
   * layout is large, so the minutes refuse it as well as the seats.
   */
  it("puts the minutes refusal and the seat refusal on one verdict", () => {
    const { designer, slotId, commission } = seatScene(1, { duration_minutes: 30 });
    mod.bookSubject(designer, commission("aligned").subject as never, slotId as never);
    mod.bookSubject(designer, commission("aligned").subject as never, slotId as never);
    const left = remainingMinutesOf(designer, slotId);

    const bigChip = insertChip(designer.userId, insertLayout(designer.userId, goodLayers(5_000_000)));
    const third = insertCommission(bigChip, 1, oneDose(DOSE), "aligned");
    const preflight = mod.preflightBooking(designer, third.subject as never, slotId as never);

    expect([...kinds(preflight)].sort()).toEqual(["loading_full", "over_capacity"]);
    expect(blockOf(preflight, "over_capacity").remainingMinutes).toBe(left);
    expect(blockOf(preflight, "over_capacity").reservedMinutes).toBeGreaterThan(left);
    expect(blockOf(preflight, "loading_full")).toMatchObject({ bound: "kind", seats: 2, taken: 2 });
  });

  /**
   * A standalone step asks for no kind of exposure and so wants no particular
   * seat. Unreachable in a window today, because an e-beam window refuses a
   * loose step with commission_required before the seat stage runs, and this is
   * the case that says so rather than leaving it to a comment.
   */
  it("refuses a loose exposure for not being a commission rather than for a seat", () => {
    const { designer, chipId, slotId } = seatScene(1);
    const loose = insertStep(chipId, 90, "ebeam_litho");
    expect(kinds(mod.preflightBooking(designer, stepSubject(loose) as never, slotId as never))).toEqual([
      "commission_required",
    ]);
  });
});

/**
 * 두께가 다른 칩은 같은 윈도우에 로딩이 안된다. 칩 고르면 자동으로 칩 두께
 * 입력되게 하고, 기타인 경우엔 직접 입력하게 해서 의뢰 가능 여부에 반영.
 */
describe("the substrate thickness a loading's windows hold", () => {
  function thicknessScene(loadings: number | null) {
    const designer = insertPerson("designer");
    const layoutId = insertLayout(designer.userId, goodLayers(200_000));
    const slotId = insertSlot(designer.userId, { ebeam_loading_count: loadings });
    const chipOf = (thicknessUm: number | null, kind: ExposureKind = "plain") => {
      const chipId = insertChip(designer.userId, layoutId, "commissioned", thicknessUm);
      return { chipId, ...insertCommission(chipId, 1, oneDose(DOSE), kind) };
    };
    const book = (body: { subject: unknown }) =>
      mod.bookSubject(designer, body.subject as never, slotId as never);
    const ask = (body: { subject: unknown }) =>
      mod.preflightBooking(designer, body.subject as never, slotId as never);
    return { designer, slotId, chipOf, book, ask };
  }

  /** The prep step's own save, which is what the detail pane sends. */
  function savePrep(designer: ActiveCaller, chipId: number, substrate: unknown, thicknessUm?: number) {
    const prepId = (
      fixture.db
        .prepare("SELECT id FROM flow_steps WHERE chip_id = ? AND step_type = 'chip_prep'")
        .get(chipId) as { id: number }
    ).id;
    mod.setStep(designer, prepId as never, {
      plannedParams: thicknessUm === undefined ? {} : { substrateThicknessUm: thicknessUm },
      plannedMaterials: { substrate },
      note: null,
    });
    return prepId;
  }

  function insertSubstrate(designer: ActiveCaller, subThicknessUm: number): unknown {
    const optionId = Number(
      fixture.db
        .prepare(
          `INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id)
           VALUES ('substrate', ?, ?, ?)`,
        )
        .run(`wafer ${subThicknessUm}`, JSON.stringify({ subThicknessUm }), designer.userId).lastInsertRowid,
    );
    return { kind: "listed", optionId };
  }

  const typed = { kind: "typed", text: "glass" };

  it("refuses the chip no window is left for, and takes one of the thickness already in", () => {
    const { chipOf, book, ask } = thicknessScene(1);
    for (const thicknessUm of [525, 525, 525]) book(chipOf(thicknessUm));

    const thick = chipOf(725);
    expect(blockOf(ask(thick), "thickness_apart")).toEqual({
      kind: "thickness_apart",
      thicknessUm: 725,
      seatedUm: [525],
    });
    expect(() => book(thick)).toThrow(/booking_refused/);
    expect(mod.isClear(ask(chipOf(540)))).toBe(true);
  });

  it("asks for the thickness where nobody has said it, and only where a loading is counted", () => {
    const counted = thicknessScene(1);
    expect(kinds(counted.ask(counted.chipOf(null)))).toEqual(["thickness_missing"]);
    const free = insertSlot(counted.designer.userId, { ebeam_loading_count: null, on_date: "2026-12-08" });
    const body = counted.chipOf(null);
    expect(kinds(mod.preflightBooking(counted.designer, body.subject as never, free as never))).toEqual([]);
  });

  it("reads a listed substrate's own figure over what the step was saved with", () => {
    const { designer, chipOf, book, ask } = thicknessScene(1);
    for (const thicknessUm of [525, 525, 525]) book(chipOf(thicknessUm));
    const chip = chipOf(525);
    savePrep(designer, chip.chipId, insertSubstrate(designer, 725), 525);
    expect(blockOf(ask(chip), "thickness_apart").thicknessUm).toBe(725);
  });

  it("keeps a booked chip's thickness, and lets its prep step go again once cancelled", () => {
    const { designer, chipOf, book } = thicknessScene(1);
    const chip = chipOf(525);
    const booking = book(chip);

    const prepId = savePrep(designer, chip.chipId, typed, 525);
    for (const thicknessUm of [530, 725]) {
      expect(() => savePrep(designer, chip.chipId, typed, thicknessUm)).toThrow(/commission_booked/);
    }
    expect(() => savePrep(designer, chip.chipId, typed)).toThrow(/commission_booked/);
    expect(() => savePrep(designer, chip.chipId, insertSubstrate(designer, 725))).toThrow(/commission_booked/);
    expect(() => mod.deleteStep(designer, prepId as never, seenIn("flow_steps", prepId))).toThrow(/commission_booked/);

    mod.cancelBooking(designer, booking.id);
    savePrep(designer, chip.chipId, typed, 725);
    mod.deleteStep(designer, prepId as never, seenIn("flow_steps", prepId));
  });
});

/**
 * WHAT A SLOT IS HOLDING, AS THE OPERATOR WHO RUNS IT READS IT.
 *
 * The chip's name and the requester's name are joined in bookings.ts rather than
 * read through flows.ts, because flows.ts's reads refuse somebody else's chip
 * and the operator is the reader who must see every designer's. These cases are
 * what say so: every one of them reads a slot holding work that is not the
 * caller's.
 */
describe("what a slot is holding", () => {
  function asOperator(caller: ActiveCaller) {
    return caller as never;
  }

  /**
   * The readable arm of one slot's contents, or a failure saying which arm came
   * back instead.
   */
  function readableIn(contents: ReadonlyMap<number, SlotContents>, slotId: number) {
    const found = contents.get(slotId as never);
    if (found?.tier !== "readable") throw new Error(`slot ${slotId} came back as ${found?.tier}`);
    return found;
  }

  /** One designer with their own chip and one commission of the kind asked for. */
  function designerWith(username: string, exposureKind: ExposureKind, areaUm2 = 200_000) {
    const designer = insertPerson(username);
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers(areaUm2)));
    return { designer, chipId, body: insertCommission(chipId, 1, oneDose(DOSE), exposureKind) };
  }

  /**
   * THE TWO TIERS, WHICH ARE THE THING THIS READ IS FOR.
   *
   * `일반 사용자들은 공정 슬롯에서 의뢰된 공정의 제목과 의뢰자명만 확인할 수 있도록
   * 함.` `공정 관리자들은 ... 단, 의뢰받은 공정만 해당함. 의뢰받지 않은 타 공정
   * 플로우는 볼 수 없음.`
   */
  describe("at the tier its reader is allowed", () => {
    /**
     * The 담당자 named on a slot, which insertSlot cannot set because its
     * statement predates the column.
     *
     * An UPDATE rather than going through editSlot, because this is a case about
     * a read: the write path's own rule, that the named person must be on the
     * machine's roster, is schema-slots.test.ts's and naming it here would make
     * every one of these cases depend on it.
     */
    function nameInCharge(slotId: number, userId: number): void {
      fixture.db.prepare("UPDATE slots SET in_charge_user_id = ? WHERE id = ?").run(userId, slotId);
    }

    /** One occurrence of the lab's standing e-beam run, which has no opener at all. */
    function placedWindow(): number {
      return Number(
        fixture.db
          .prepare(
            `INSERT INTO slots (step_type, duration_minutes, on_date, beam_current_na,
                                ebeam_loading_count, requirement_set,
                                placed_by_timetable, placed_for_date)
             VALUES ('ebeam_litho', 240, '2026-12-01', ?, 1, 'kanc_ebeam_v1',
                     'ebeam_window', '2026-12-01')`,
          )
          .run(CURRENT_NA).lastInsertRowid,
      );
    }

    /** One hand-opened slot holding one designer's commission, with a 담당자 named on it. */
    function scene() {
      const inCharge = insertPerson("manager_own");
      const otherManager = insertPerson("manager_other");
      const stranger = insertPerson("designer_b");
      const opener = insertPerson("op_opener");
      const slotId = insertSlot(opener.userId, { ebeam_loading_count: 1 });
      nameInCharge(slotId, inCharge.userId);
      const designer = designerWith("designer_a", "plain");
      const booking = mod.bookSubject(designer.designer, designer.body.subject as never, slotId as never);
      return { inCharge, otherManager, stranger, opener, slotId, designer, booking };
    }

    function contentsFor(caller: ActiveCaller, slotId: number) {
      const slot = mod.readBookableSlot(fixture.db, caller, slotId as never);
      return mod.slotContentsFor(caller, [slot]).get(slotId as never);
    }

    it("gives an ordinary member the title and the requester and no third field", () => {
      const { stranger, slotId } = scene();

      const contents = contentsFor(stranger, slotId);

      expect(contents).toEqual({
        tier: "listed",
        holdings: [
          {
            title: "칩 하나",
            requester: { displayName: "이름 designer_a", displayNameEn: "Person designer_a" },
          },
        ],
      });
    });

    it("puts no booking id, no minutes, no exposure kind and no census in a listed reader's value", () => {
      const { stranger, slotId } = scene();

      const contents = contentsFor(stranger, slotId);

      expect(contents?.tier).toBe("listed");
      expect(Object.keys(contents ?? {}).sort()).toEqual(["holdings", "tier"]);
      for (const holding of contents?.holdings ?? []) {
        expect(Object.keys(holding).sort()).toEqual(["requester", "title"]);
      }
    });

    it("gives the 담당자 of the slot the whole holding and the census", () => {
      const { inCharge, slotId, booking } = scene();

      const slot = mod.readBookableSlot(fixture.db, inCharge, slotId as never);
      const contents = readableIn(mod.slotContentsFor(inCharge, [slot]), slotId);

      expect(contents.holdings[0]?.title).toBe("칩 하나");
      expect(contents.holdings[0]?.bookingId).toBe(booking.id);
      expect(contents.seats).toEqual({
        loadings: 1,
        taken: { aligned: 0, plain: 1 },
        seated: [{ kind: "plain", thicknessUm: 525 }],
      });
    });

    /**
     * `담당자가 부재한 경우엔 다른 담당자를 지정할 수 있도록 함` is why the column
     * exists, and this is the state before anybody has been named: the operator
     * who opened the window is the person standing at it.
     */
    it("gives the opener the whole holding when nobody has been named on the slot", () => {
      const opener = insertPerson("op_opener");
      const slotId = insertSlot(opener.userId, { ebeam_loading_count: 1 });
      const designer = designerWith("designer_a", "plain");
      mod.bookSubject(designer.designer, designer.body.subject as never, slotId as never);

      expect(contentsFor(opener, slotId)?.tier).toBe("readable");
    });

    /**
     * THE CASE THE UNIT EXISTS FOR. A 공정 관리자 of another machine holds the
     * grant, so a rule written on the grant would hand them this, and the
     * owner's sentence refuses it in so many words.
     */
    it("gives a slot operator who runs neither this slot nor its machine only the listed tier", () => {
      const { otherManager, slotId } = scene();

      const contents = contentsFor({ ...otherManager, isSlotOperator: true }, slotId);

      expect(contents?.tier).toBe("listed");
    });

    /**
     * A timetable places a slot with no opener at all, so the 담당자 column is
     * the only thing that can answer for it. Written on opened_by alone the rule
     * would lock the named person out of every standing run of the lab.
     */
    it("gives the 담당자 of a timetable-placed slot the whole holding although it has no opener", () => {
      const inCharge = insertPerson("manager_own");
      const slotId = placedWindow();
      nameInCharge(slotId, inCharge.userId);
      const designer = designerWith("designer_a", "plain");
      mod.bookSubject(designer.designer, designer.body.subject as never, slotId as never);

      expect(contentsFor(inCharge, slotId)?.tier).toBe("readable");
    });

    /** Nobody has received the commission yet, so nobody reads it. The next operator names themselves first. */
    it("gives nobody the readable tier on a placed slot with nobody named", () => {
      const operator = insertPerson("op_one");
      const slotId = placedWindow();
      const designer = designerWith("designer_a", "plain");
      mod.bookSubject(designer.designer, designer.body.subject as never, slotId as never);

      expect(contentsFor({ ...operator, isSlotOperator: true }, slotId)?.tier).toBe("listed");
    });

    /** The designer who asked reads their own flow through their own chip, and gets no slot-side authority from it. */
    it("gives the requester themselves only the listed tier on the slot card", () => {
      const { designer, slotId } = scene();

      expect(contentsFor(designer.designer, slotId)?.tier).toBe("listed");
    });
  });

  it("names every designer's chip and every designer, in the order the lab was asked", () => {
    const operator = insertPerson("op_one");
    const slotId = insertSlot(operator.userId, { ebeam_loading_count: 1 });
    const first = designerWith("designer_one", "aligned");
    const second = designerWith("designer_two", "plain");

    const one = mod.bookSubject(first.designer, first.body.subject as never, slotId as never);
    const two = mod.bookSubject(second.designer, second.body.subject as never, slotId as never);

    const slot = mod.readBookableSlot(fixture.db, operator, slotId as never);
    const contents = mod.slotContentsFor(asOperator(operator), [slot]).get(slotId as never);

    expect(contents?.holdings).toEqual([
      {
        bookingId: one.id,
        exposureKind: "aligned",
        title: "칩 하나",
        requester: { displayName: "이름 designer_one", displayNameEn: "Person designer_one" },
        reservedMinutes: minutesOf(one),
      },
      {
        bookingId: two.id,
        exposureKind: "plain",
        title: "칩 하나",
        requester: { displayName: "이름 designer_two", displayNameEn: "Person designer_two" },
        reservedMinutes: minutesOf(two),
      },
    ]);
  });

  /**
   * The census the card draws comes out of the same arithmetic the refusal does,
   * which is the whole reason this read does not count the rows it just
   * returned.
   */
  it("carries the seat census of a window that states a loading count", () => {
    const operator = insertPerson("op_one");
    const slotId = insertSlot(operator.userId, { ebeam_loading_count: 2 });
    const designer = designerWith("designer_one", "aligned");
    mod.bookSubject(designer.designer, designer.body.subject as never, slotId as never);

    const slot = mod.readBookableSlot(fixture.db, operator, slotId as never);
    expect(readableIn(mod.slotContentsFor(asOperator(operator), [slot]), slotId).seats).toEqual({
      loadings: 2,
      taken: { aligned: 1, plain: 0 },
      seated: [{ kind: "aligned", thicknessUm: 525 }],
    });
  });

  it("carries no census for a window that states no loading count, or for a date slot", () => {
    const operator = insertPerson("op_one");
    const window = insertSlot(operator.userId);
    const date = insertDateSlot(operator.userId);
    const slots = [window, date].map((id) => mod.readBookableSlot(fixture.db, operator, id as never));

    const contents = mod.slotContentsFor(asOperator(operator), slots);
    expect(readableIn(contents, window).seats).toBeNull();
    expect(readableIn(contents, date).seats).toBeNull();
  });

  /** A booking into a date slot reserves nothing and a standalone step asks for no kind. */
  it("reads a date slot's booking as a step with no kind and no minutes", () => {
    const operator = insertPerson("op_one");
    const slotId = insertDateSlot(operator.userId);
    const designer = insertPerson("designer_one");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()), "self_run");
    const stepId = insertStep(chipId, 1, "cvd", {});
    const booking = mod.bookSubject(designer, stepSubject(stepId) as never, slotId as never);

    const slot = mod.readBookableSlot(fixture.db, operator, slotId as never);
    expect(mod.slotContentsFor(asOperator(operator), [slot]).get(slotId as never)?.holdings).toEqual([
      {
        bookingId: booking.id,
        exposureKind: null,
        title: "칩 하나",
        requester: { displayName: "이름 designer_one", displayNameEn: "Person designer_one" },
        reservedMinutes: null,
      },
    ]);
  });

  /** An entry per slot asked about, so an empty one says so rather than being absent. */
  it("answers for a slot holding nothing", () => {
    const operator = insertPerson("op_one");
    const slotId = insertSlot(operator.userId, { ebeam_loading_count: 1 });
    const slot = mod.readBookableSlot(fixture.db, operator, slotId as never);

    expect(mod.slotContentsFor(asOperator(operator), [slot]).get(slotId as never)).toEqual({
      tier: "readable",
      holdings: [],
      seats: { loadings: 1, taken: { aligned: 0, plain: 0 }, seated: [] },
    });
  });

  it("answers an empty map for no slots at all, without a statement", () => {
    const operator = insertPerson("op_one");
    expect(mod.slotContentsFor(asOperator(operator), []).size).toBe(0);
  });

  /** One query for the rows, so a month of slots is not a query each. */
  it("splits one read across several slots", () => {
    const operator = insertPerson("op_one");
    const left = insertSlot(operator.userId, { ebeam_loading_count: 1 });
    const right = insertSlot(operator.userId, {
      ebeam_loading_count: 1,
      on_date: "2026-12-08",
    });
    const one = designerWith("designer_one", "aligned");
    const two = designerWith("designer_two", "plain");
    const booked = [
      mod.bookSubject(one.designer, one.body.subject as never, left as never),
      mod.bookSubject(two.designer, two.body.subject as never, right as never),
    ];

    const slots = [left, right].map((id) => mod.readBookableSlot(fixture.db, operator, id as never));
    const contents = mod.slotContentsFor(asOperator(operator), slots);

    expect(readableIn(contents, left).holdings.map((held) => held.bookingId)).toEqual([booked[0].id]);
    expect(readableIn(contents, right).holdings.map((held) => held.bookingId)).toEqual([booked[1].id]);
  });
});

describe("one holding opened out for the person who runs its slot", () => {
  function nameInCharge(slotId: number, userId: number): void {
    fixture.db.prepare("UPDATE slots SET in_charge_user_id = ? WHERE id = ?").run(userId, slotId);
  }

  /**
   * One commission in a window the 담당자 is named on, plus a second window
   * holding a second commission so manager_other has a commission of their own.
   */
  function scene() {
    const opener = insertPerson("op_opener");
    const inCharge = insertPerson("manager_own");
    const otherManager = insertPerson("manager_other");
    const stranger = insertPerson("designer_b");

    const mine = insertSlot(opener.userId, { ebeam_loading_count: 1 });
    nameInCharge(mine, inCharge.userId);
    const theirs = insertSlot(opener.userId, {
      ebeam_loading_count: 1,
      on_date: "2026-12-08",
    });
    nameInCharge(theirs, otherManager.userId);

    const designerA = insertPerson("designer_a");
    const layoutId = insertLayout(designerA.userId, goodLayers(200_000));
    const chipId = insertChip(designerA.userId, layoutId);
    const body = insertCommission(chipId, 1, oneDose(DOSE), "plain");
    const booking = mod.bookSubject(designerA, body.subject as never, mine as never);

    const designerC = insertPerson("designer_c");
    const otherChip = insertChip(designerC.userId, insertLayout(designerC.userId, goodLayers(200_000)));
    const otherBody = insertCommission(otherChip, 1, oneDose(DOSE), "plain");
    const otherBooking = mod.bookSubject(designerC, otherBody.subject as never, theirs as never);

    return {
      opener,
      inCharge,
      otherManager,
      stranger,
      designerA,
      mine,
      theirs,
      chipId,
      layoutId,
      booking,
      otherBooking,
    };
  }

  function opening(caller: ActiveCaller, bookingId: number) {
    return () => mod.heldFlowFor(caller, bookingId as never);
  }

  it("gives the 담당자 the whole flow, the requester and the layout", () => {
    const { inCharge, booking, designerA, layoutId } = scene();

    const held = mod.heldFlowFor(inCharge, booking.id as never);

    expect(held.requester.displayName).toBe("이름 designer_a");
    expect(held.flow.chip.name).toBe("칩 하나");
    expect(held.flow.chip.ownerUserId).toBe(designerA.userId);
    // 플로우 전체: the prep step and the three members of the body, not the one step booked.
    expect(held.flow.steps.map((step) => step.stepType)).toEqual([
      "chip_prep",
      "resist_coating",
      "ebeam_litho",
      "etch",
    ]);
    expect(held.subject.kind).toBe("commission");
    expect(held.layout?.name).toBe("fixture.gds");
    expect(held.layout?.fileId).toBe(
      (
        fixture.db.prepare("SELECT gds_file_id AS id FROM layouts WHERE id = ?").get(layoutId) as {
          id: number;
        }
      ).id,
    );
  });

  it("gives the opener the whole flow when nobody is named on the slot", () => {
    const opener = insertPerson("op_opener");
    const slotId = insertSlot(opener.userId, { ebeam_loading_count: 1 });
    const designer = insertPerson("designer_a");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers(200_000)));
    const body = insertCommission(chipId, 1, oneDose(DOSE), "plain");
    const booking = mod.bookSubject(designer, body.subject as never, slotId as never);

    expect(mod.heldFlowFor(opener, booking.id as never).flow.chip.name).toBe("칩 하나");
  });

  it("refuses a 공정 관리자 whose own commission is in a different slot", () => {
    const { otherManager, booking, otherBooking } = scene();

    expect(opening({ ...otherManager, isSlotOperator: true }, booking.id)).toThrow(/not_found/);
    // And the rule refused the flow rather than the role: their own still opens.
    expect(mod.heldFlowFor({ ...otherManager, isSlotOperator: true }, otherBooking.id as never).flow.chip
      .name).toBe("칩 하나");
  });

  it("refuses an ordinary member with no grant and no slot", () => {
    const { stranger, booking } = scene();

    expect(opening(stranger, booking.id)).toThrow(/not_found/);
  });

  /**
   * The designer who asked gets nothing from this read, and loses nothing by
   * that: their own flow is one chip page away, through readChipFlow's own gate.
   */
  it("refuses the requester themselves, because this read is the slot's and not the chip's", () => {
    const { designerA, booking } = scene();

    expect(opening(designerA, booking.id)).toThrow(/not_found/);
  });

  /** A booking that never existed and one in somebody else's slot answer alike. */
  it("answers not_found for a booking id nothing holds", () => {
    const { inCharge, booking } = scene();

    expect(opening(inCharge, booking.id + 10_000)).toThrow(/not_found/);
  });

  /** 장비에 문제가 생겼을 경우 the window closes and the work in it still has to be prepared. */
  it("still opens a holding whose slot has been closed", () => {
    const { inCharge, mine, booking } = scene();
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(mine);

    expect(mod.heldFlowFor(inCharge, booking.id as never).flow.chip.name).toBe("칩 하나");
  });

  /**
   * WHAT THE REFUSAL USED TO GUARANTEE THIS PAGE, AND NOW DOES NOT.
   *
   * While an unmet layout rule refused the booking, nothing holding a slot could
   * break one, so the operator's view needed to say nothing about the rules. The
   * rule is the designer's warning now, and a warning only the designer reads is
   * one the operator meets at the tool. These assert that it arrives here
   * instead.
   */
  describe("and which of the slot's layout rules its pattern breaks", () => {
    /** The same scene, except the pattern overruns the 15 mm square by 1.4 mm. */
    function oversize() {
      const opener = insertPerson("warn_opener");
      const slotId = insertSlot(opener.userId);
      const designer = insertPerson("warn_designer");
      const layoutId = insertLayout(designer.userId, [
        layer({ layer: 1, widthUm: 16_400, areaUm2: 200_000 }),
        layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 40_000 }),
      ]);
      const chipId = insertChip(designer.userId, layoutId);
      const body = insertCommission(chipId, 1, oneDose(DOSE), "plain");
      const booking = mod.bookSubject(designer, body.subject as never, slotId as never);
      return { opener, designer, slotId, layoutId, booking };
    }

    it("names the rule and both of its numbers, the way the designer read them", () => {
      const { opener, booking } = oversize();

      const held = mod.heldFlowFor(opener, booking.id as never);

      expect(
        held.warnings.flatMap((warning) =>
          warning.kind === "requirements_unmet" ? warning.failed : [],
        ),
      ).toEqual([
        { rule: "pattern_extent", unit: "mm", required: 15, measured: 16.4, satisfied: false },
      ]);
    });

    it("says nothing about a pattern that satisfies every rule", () => {
      const { inCharge, booking } = scene();
      expect(mod.heldFlowFor(inCharge, booking.id as never).warnings).toEqual([]);
    });

    /**
     * THE REASON IT IS RECOMPUTED RATHER THAN STORED. An operator may clear
     * their slot's requirement set under an accepted booking, which 0025's own
     * guard allows and booking-guards.test.ts pins. A stored verdict would then
     * name rules the slot has withdrawn; this one answers with the rules that
     * now stand, which is none.
     *
     * AND IT COSTS THE WINDOW A MINUTE, WHICH NOTHING SAID BEFORE THE HOLD WAS
     * RE-PRICED. A set is what excludes the align markers and the field blocks
     * from an exposure's area, so a window carrying none prices every layer the
     * file draws as pattern: the same work is heavier by the markers' own area. So
     * withdrawing a set raises the price of everything already in that window,
     * and the reservation it was accepted against no longer covers it. The
     * operator did it and the operator is who reads this, which is the whole
     * argument for warning rather than refusing.
     */
    it("drops the rule warning when the operator withdraws the requirement set, and re-prices the hold", () => {
      const { opener, slotId, booking } = oversize();
      fixture.db.prepare("UPDATE slots SET requirement_set = NULL WHERE id = ?").run(slotId);

      expect(mod.heldFlowFor(opener, booking.id as never).warnings).toEqual([
        {
          kind: "hold_outgrown",
          reservedMinutes: minutesOf(booking),
          estimatedMinutes: minutesOf(booking) + 1,
          // Unmoved by the withdrawal, which is the point: the operator changed
          // what counts as pattern and not what the designer typed, so the box
          // names the same dose beside a figure that rose anyway.
          dosesUcCm2: [DOSE],
        },
      ]);
    });

    /**
     * The one thing this view must not do, which is report a pattern of nothing
     * as four broken rules. A designer can delete a layout under an accepted
     * booking; the geometry is simply gone, not wrong.
     */
    it("says nothing when the layout behind the booking has been deleted", () => {
      const { opener, layoutId, booking } = oversize();
      fixture.db
        .prepare("UPDATE layouts SET deleted_at = '2026-12-01 00:00:00' WHERE id = ?")
        .run(layoutId);

      expect(mod.heldFlowFor(opener, booking.id as never).warnings).toEqual([]);
    });

    /**
     * The figure the warning is about. The window gave up these minutes for a
     * pattern it may not be able to write in one field, and the page shows the
     * two together so the operator can see which figure rests on the broken
     * rule.
     */
    it("carries the reserved minutes beside the warning", () => {
      const { opener, booking } = oversize();
      const held = mod.heldFlowFor(opener, booking.id as never);

      expect(held.warnings).toHaveLength(1);
      expect(held.reservedMinutes).toBeGreaterThan(0);
    });
  });

  /**
   * The download, which is the same gate reached from the file rather than from
   * the booking. Both ends are asserted here so the page cannot offer a
   * download the route refuses.
   */
  describe("and the layout behind it", () => {
    function gdsFileIdOf(layoutId: number): number {
      return (
        fixture.db.prepare("SELECT gds_file_id AS id FROM layouts WHERE id = ?").get(layoutId) as {
          id: number;
        }
      ).id;
    }

    it("allows the 담당자 of the slot the pattern was commissioned into, and names that slot", () => {
      const { inCharge, layoutId, mine } = scene();

      expect(mod.runsSlotHoldingLayoutFile(fixture.db, inCharge, gdsFileIdOf(layoutId))).toEqual({
        userId: inCharge.userId,
        slotId: mine,
      });
    });

    it("allows the opener of that slot", () => {
      const { opener, layoutId, mine } = scene();

      expect(mod.runsSlotHoldingLayoutFile(fixture.db, opener, gdsFileIdOf(layoutId))).toEqual({
        userId: opener.userId,
        slotId: mine,
      });
    });

    it("refuses a 공정 관리자 who runs a different slot", () => {
      const { otherManager, layoutId } = scene();

      expect(
        mod.runsSlotHoldingLayoutFile(
          fixture.db,
          { ...otherManager, isSlotOperator: true },
          gdsFileIdOf(layoutId),
        ),
      ).toBeNull();
    });

    it("refuses an ordinary member", () => {
      const { stranger, layoutId } = scene();

      expect(mod.runsSlotHoldingLayoutFile(fixture.db, stranger, gdsFileIdOf(layoutId))).toBeNull();
    });

    /**
     * A pattern nobody has commissioned anywhere reaches nobody through this
     * path, which is what keeps the gate about the commission rather than about
     * holding the grant.
     */
    it("refuses everybody for a layout no booking names", () => {
      const { inCharge, opener } = scene();
      const loner = insertPerson("designer_d");
      const unbooked = insertLayout(loner.userId, goodLayers(200_000));
      insertChip(loner.userId, unbooked);

      expect(mod.runsSlotHoldingLayoutFile(fixture.db, inCharge, gdsFileIdOf(unbooked))).toBeNull();
      expect(mod.runsSlotHoldingLayoutFile(fixture.db, opener, gdsFileIdOf(unbooked))).toBeNull();
    });
  });
});

/**
 * 미루기. `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는
 * 경우가 발생할 수 있음. ... 의뢰받은 시간순에 따라 한칸씩 미뤄지도록 하기.`
 *
 * The spill order itself is slot-deferral.test.ts's, with no database in the
 * way. These cases are the command: which rows move, what they keep, what the
 * second press does, and the three ways it refuses.
 */
describe("moving a broken run's commitments to the next one", () => {
  /**
   * Three occurrences still ahead of the lab, two weeks apart, taken off the
   * lab's own clock rather than written down.
   *
   * WHAT THESE CASES NEED OF A DATE IS THAT IT IS AHEAD, and a literal is only
   * ahead until the day it names. `deferSlotBookings` asks which occurrences
   * are still runs, and that read compares each `on_date` against
   * `labToday()`, so these three were `2026-12-01`, `-12-15` and `-12-29` and
   * the block was green by the calendar rather than by the code. Stepping the
   * suite's clock to 2026-12-02 turns the old literals red nine ways with
   * nothing in the tree changed; off the clock they pass at any shift.
   * `vitest.setup.ts` is the step.
   *
   * Two weeks out, which is further than any disagreement between this process
   * and LAB_TIME_ZONE, and read once so a run crossing midnight cannot order
   * them differently than it opened them.
   */
  const TODAY = labToday();
  const DAYS = [
    addDaysToLabDate(TODAY, 14),
    addDaysToLabDate(TODAY, 28),
    addDaysToLabDate(TODAY, 42),
  ] as const;

  /**
   * Two occurrences the lab has already run. Nothing closes a slot when its day
   * passes, so the placer's rows stay open behind the lab indefinitely, and the
   * second of these is a later occurrence of the first by every test the
   * deferral used to apply.
   *
   * These two stay literal where DAYS above cannot, and the asymmetry is
   * deliberate. A date already behind the lab stays behind it every day this
   * suite will ever run on, and a date ahead of it does not stay ahead.
   * Deriving these would only ask the clock to say what it already says.
   */
  const GONE = ["2026-10-20", "2026-11-03"] as const;

  function asOperator(caller: ActiveCaller) {
    return caller as never;
  }

  /**
   * One occurrence of the lab's own e-beam run, written the way
   * slot-placement.ts writes it.
   *
   * THE DAY IT RUNS ON AND THE OCCURRENCE IT IS ARE STILL TWO PARAMETERS, which
   * is worth keeping now that both are dates. `placed_for_date` is which
   * occurrence this is and `on_date` is when it runs, and an operator may move
   * the second without moving the first: `WHERE the window sits is deliberately
   * not guarded`. The cases about whether an occurrence is still a run are the
   * ones that need them apart.
   *
   * It used to take a `startsAt` here instead, defaulting to 05:00 UTC on the
   * occurrence day, and the deferral cases set it to half an hour ago to build a
   * run that had begun and not finished. There is no such state now, so `runsOn`
   * defaults to the occurrence's own day.
   */
  function placedWindow(onDate: string, loadings: number | null, runsOn = onDate): number {
    return Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, duration_minutes, on_date, beam_current_na,
                              ebeam_loading_count, requirement_set,
                              placed_by_timetable, placed_for_date)
           VALUES ('ebeam_litho', 240, ?, ?, ?, 'kanc_ebeam_v1', 'ebeam_window', ?)`,
        )
        .run(runsOn, CURRENT_NA, loadings, onDate).lastInsertRowid,
    );
  }

  /** One occurrence of an oxide run, which is a bare date that rations nothing. */
  function placedDate(onDate: string): number {
    return Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('cvd', ?, 'cvd_oxide_lp', ?)`,
        )
        .run(onDate, onDate).lastInsertRowid,
    );
  }

  /** One designer with their own chip and one commission of the kind asked for. */
  function commissionBy(username: string, exposureKind: ExposureKind) {
    const designer = insertPerson(username);
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers(200_000)));
    return {
      designer,
      chipId,
      body: insertCommission(chipId, 1, oneDose(DOSE), exposureKind),
    };
  }

  /** Every booking, with where it is and where it came from, which is what every case here measures. */
  function rows() {
    return fixture.db
      .prepare(
        `SELECT id, slot_id, commission_id, flow_step_id, reserved_minutes,
                deferred_from_slot_id, deferred_at
           FROM bookings ORDER BY created_at, id`,
      )
      .all() as {
      id: number;
      slot_id: number;
      commission_id: number | null;
      flow_step_id: number | null;
      reserved_minutes: number | null;
      deferred_from_slot_id: number | null;
      deferred_at: string | null;
    }[];
  }

  /** What a slot holds right now, which is what a press that chose every row sends. */
  function heldIn(slot: number) {
    return rows()
      .filter((row) => row.slot_id === slot)
      .map((row) => row.id as never);
  }

  /**
   * Three aligned commissions out of a two-loading window into two one-loading
   * occurrences. Two fit the next run and the third spills into the one after,
   * which is `한칸씩 미뤄지도록` with the spill actually happening.
   */
  function spillScene() {
    const operator = insertPerson("op_one");
    const source = placedWindow(DAYS[0], 2);
    const next = placedWindow(DAYS[1], 1);
    const after = placedWindow(DAYS[2], 1);
    const booked = ["designer_one", "designer_two", "designer_three"].map((username) => {
      const asked = commissionBy(username, "aligned");
      return mod.bookSubject(asked.designer, asked.body.subject as never, source as never);
    });
    return { operator, source, next, after, booked };
  }

  it("moves them in the order they were asked, filling the next run before the one after", () => {
    const { operator, source, next, after, booked } = spillScene();
    expect(rows().map((row) => row.slot_id)).toEqual([source, source, source]);

    const result = mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source));

    expect(result).toEqual({ movedCount: 3, targetCount: 2 });
    expect(rows().map((row) => [row.id, row.slot_id])).toEqual([
      [booked[0].id, next],
      [booked[1].id, next],
      [booked[2].id, after],
    ]);
  });

  it("keeps the minutes and the commission, and records the run it came out of", () => {
    const { operator, source, booked } = spillScene();
    const before = rows();

    mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source));

    const after = rows();
    expect(after.map((row) => row.reserved_minutes)).toEqual(before.map((row) => row.reserved_minutes));
    expect(after.map((row) => row.commission_id)).toEqual(before.map((row) => row.commission_id));
    expect(after.map((row) => row.deferred_from_slot_id)).toEqual([source, source, source]);
    for (const row of after) {
      expect(row.deferred_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    }
    expect(booked.map((booking) => booking.deferredFrom)).toEqual([null, null, null]);
  });

  /**
   * PRESSING TWICE, which is principle-make-operations-idempotent's own test. The
   * end state is "this slot holds nothing", so the second press finds nothing
   * left to do and says so rather than moving anything again.
   */
  it("answers zero on the second press and moves nothing further", () => {
    const { operator, source } = spillScene();

    const chosen = heldIn(source);
    const first = mod.deferSlotBookings(asOperator(operator), source as never, chosen);
    const afterFirst = rows().map((row) => [row.id, row.slot_id]);

    const second = mod.deferSlotBookings(asOperator(operator), source as never, chosen);
    const afterSecond = rows().map((row) => [row.id, row.slot_id]);

    expect(first.movedCount).toBe(3);
    expect(second).toEqual({ movedCount: 0, targetCount: 0 });
    expect(afterSecond).toEqual(afterFirst);
  });

  /**
   * `장비에 문제가 생겼을 경우` the operator closes the broken window and then
   * moves the work out of it, in that order, which is why canDefer does not read
   * closed_at and why this has to work.
   */
  it("moves the work out of a slot that has already been closed", () => {
    const { operator, source, next } = spillScene();
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(source);

    expect(mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source)).movedCount).toBe(3);
    expect(rows().filter((row) => row.slot_id === source)).toEqual([]);
    expect(rows().filter((row) => row.slot_id === next)).toHaveLength(2);
  });

  /**
   * `LP oxide 또는 PE oxide의 경우는 다음번 런에 한꺼번에 진행하면 되지만.` A date
   * slot rations no minutes and states no loading count, so every booking fits
   * the first occurrence and nothing spills.
   */
  it("takes an oxide run's whole intake into one occurrence", () => {
    const operator = insertPerson("op_one");
    const source = placedDate(DAYS[0]);
    const next = placedDate(DAYS[1]);
    placedDate(DAYS[2]);

    for (const username of ["designer_one", "designer_two", "designer_three"]) {
      const designer = insertPerson(username);
      const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers()), "self_run");
      const stepId = insertStep(chipId, 1, "cvd", {});
      mod.bookSubject(designer, stepSubject(stepId) as never, source as never);
    }

    expect(mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toEqual({
      movedCount: 3,
      targetCount: 1,
    });
    expect(rows().map((row) => row.slot_id)).toEqual([next, next, next]);
    // A date slot's booking reserves nothing, and the trigger on bookings is
    // what would have refused the move if the target had rationed minutes.
    expect(rows().map((row) => row.reserved_minutes)).toEqual([null, null, null]);
  });

  it("refuses a run with no later occurrence and moves nothing", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(DAYS[0], 2);
    const asked = commissionBy("designer_one", "aligned");
    mod.bookSubject(asked.designer, asked.body.subject as never, source as never);

    expect(() => mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toThrow(
      /deferral_no_next_run/,
    );
    expect(rows().map((row) => row.slot_id)).toEqual([source]);
  });

  /**
   * A DEFERRAL MAY NOT MOVE WORK BACKWARDS, which is the worst answer available
   * here and is what "later occurrence" alone does not rule out. A Tuesday a
   * month gone and a Tuesday a fortnight gone are both open and the second is
   * later than the first, so the work would land on a day that has already
   * happened -- hidden from the designer's own picker by listOpenSlots and still
   * drawn on their booked panel.
   */
  it("skips an occurrence that has already run and lands in the first one that has not", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(GONE[0], 2);
    const gone = placedWindow(GONE[1], 1);
    const ahead = placedWindow(DAYS[0], 1);
    const asked = commissionBy("designer_one", "aligned");
    mod.bookSubject(asked.designer, asked.body.subject as never, source as never);

    expect(mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toEqual({
      movedCount: 1,
      targetCount: 1,
    });
    expect(rows().map((row) => row.slot_id)).toEqual([ahead]);
    expect(rows().filter((row) => row.slot_id === gone)).toEqual([]);
  });

  it("refuses a run whose only later occurrences have already run, rather than moving work backwards", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(GONE[0], 2);
    placedWindow(GONE[1], 1);
    const asked = commissionBy("designer_one", "aligned");
    mod.bookSubject(asked.designer, asked.body.subject as never, source as never);

    expect(() => mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toThrow(
      /deferral_no_next_run/,
    );
    expect(rows().map((row) => row.slot_id)).toEqual([source]);
  });

  /**
   * THE CUT IS THE DAY AND NOT AN HOUR INSIDE IT, which is listOpenSlots' own
   * rule and the one this case exists to hold on the deferral's side too.
   *
   * It used to read "whether the occurrence has finished and not whether it has
   * started", and built a target whose stored start was half an hour ago so that
   * the window had begun and not ended. That distinction was the production
   * defect in miniature: a run was being judged against an hour nobody had
   * decided, and on the day this unit was written the same arithmetic had
   * already taken a live e-beam slot out of the designers' listing at 10:30 in
   * the morning. Today's run is a target for the whole of today, which is what
   * the sentence was always trying to say.
   */
  it("lands in today's occurrence, whatever time of day the deferral happens", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(GONE[0], 2);
    const underway = placedWindow(labToday(), 1);
    const asked = commissionBy("designer_one", "aligned");
    mod.bookSubject(asked.designer, asked.body.subject as never, source as never);

    expect(mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toEqual({
      movedCount: 1,
      targetCount: 1,
    });
    expect(rows().map((row) => row.slot_id)).toEqual([underway]);
  });

  /**
   * ALL OR NOTHING. The one that would have fitted stays where it is, because a
   * partial move leaves the operator reading a slot that still holds work with
   * no way to tell which designers were told.
   */
  it("refuses when the runs ahead have no room for all of it, and moves none of it", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(DAYS[0], 2);
    const next = placedWindow(DAYS[1], 1);
    const booked = ["designer_one", "designer_two", "designer_three"].map((username) => {
      const asked = commissionBy(username, "aligned");
      return mod.bookSubject(asked.designer, asked.body.subject as never, source as never);
    });

    expect(() => mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source))).toThrow(
      /deferral_next_run_full/,
    );
    expect(rows().map((row) => [row.id, row.slot_id])).toEqual(
      booked.map((booking) => [booking.id, source]),
    );
    expect(rows().filter((row) => row.slot_id === next)).toEqual([]);
    expect(rows().map((row) => row.deferred_from_slot_id)).toEqual([null, null, null]);
  });

  /**
   * NOT FOUND AND NOT THEIRS ANSWER IDENTICALLY, which is readSlotToEdit's rule
   * and the one a read with no caller clause breaks. A closed hand-opened slot is
   * private to its opener, which listClosedSlotsFor is what enforces, so a grant
   * holder posting arbitrary ids must not be able to tell one somebody else
   * opened from an id with no row behind it.
   *
   * Their own is the informative answer, because there is nothing to leak in
   * telling somebody about their own slot.
   */
  it("separates their own hand-opened slot from everybody else's and from no slot at all", () => {
    const operator = insertPerson("op_one");
    const mine = insertSlot(operator.userId, { ebeam_loading_count: 1 });
    const theirs = insertSlot(insertPerson("op_two").userId, { ebeam_loading_count: 1 });

    expect(() => mod.deferSlotBookings(asOperator(operator), mine as never, heldIn(mine))).toThrow(/invalid_input/);
    expect(() => mod.deferSlotBookings(asOperator(operator), theirs as never, heldIn(theirs))).toThrow(/not_found/);
    expect(() =>
      mod.deferSlotBookings(asOperator(operator), (theirs + 1000) as never, heldIn((theirs + 1000))),
    ).toThrow(/not_found/);
  });

  it("refuses a slot no timetable placed, because no control offers the gesture on one", () => {
    const operator = insertPerson("op_one");
    const byHand = insertSlot(operator.userId, { ebeam_loading_count: 1 });
    const asked = commissionBy("designer_one", "aligned");
    mod.bookSubject(asked.designer, asked.body.subject as never, byHand as never);

    expect(() => mod.deferSlotBookings(asOperator(operator), byHand as never, heldIn(byHand))).toThrow(
      /invalid_input/,
    );
    expect(rows().map((row) => row.slot_id)).toEqual([byHand]);
  });

  it("refuses a caller without the grant, and the command is where that is narrowed", () => {
    const { source } = spillScene();
    const designer = { ...insertPerson("designer_four"), isSlotOperator: false } as unknown as ActiveCaller;

    expect(() =>
      mod.runBookingCommand(designer, { type: "defer", slotId: source as never, bookingIds: heldIn(source) }),
    ).toThrow(/forbidden/);
    expect(rows().map((row) => row.slot_id)).toEqual([source, source, source]);
  });

  /**
   * The empty slot at the far edge of the placer's horizon, which is the case
   * that decides where the idempotence check goes. Looking for a target first
   * would refuse this with deferral_no_next_run, so pressing twice on the last
   * occurrence of a run would fail on the second press.
   */
  it("succeeds as a no-op on an empty slot that has no later occurrence", () => {
    const operator = insertPerson("op_one");
    const lonely = placedWindow(DAYS[0], 1);

    expect(mod.deferSlotBookings(asOperator(operator), lonely as never, heldIn(lonely))).toEqual({
      movedCount: 0,
      targetCount: 0,
    });
  });

  it("answers the deferral on the command result and leaves the other three answering null", () => {
    const { operator, source } = spillScene();
    const result = mod.runBookingCommand(operator, {
      type: "defer",
      slotId: source as never,
      bookingIds: heldIn(source),
    });

    expect(result).toEqual({
      booking: null,
      preflight: null,
      deferral: { movedCount: 3, targetCount: 2 },
    });
    expect(
      mod.bookingCommandSchema.safeParse({ type: "defer", slotId: source, bookingIds: [1] }).success,
    ).toBe(true);
    expect(
      mod.bookingCommandSchema.safeParse({ type: "defer", slotId: 0, bookingIds: [1] }).success,
    ).toBe(false);
  });

  /**
   * `미룰 공정 플로우를 선택하게 해주라.` The operator names the bookings, and
   * the ones they did not name are not touched at all.
   *
   * THE ORDER IS STILL THE ORDER THE LAB WAS ASKED, NOT THE ORDER OF THE PRESS.
   * The next run has one aligned seat left, so whichever chosen booking goes
   * first takes it. The ids arrive last-asked first, and the first asked still
   * gets the seat.
   */
  it("moves only the chosen bookings, in the order they were asked", () => {
    const { operator, source, next, after, booked } = spillScene();
    const already = commissionBy("designer_four", "aligned");
    mod.bookSubject(already.designer, already.body.subject as never, next as never);

    const result = mod.deferSlotBookings(asOperator(operator), source as never, [
      booked[2].id,
      booked[0].id,
    ] as never);

    expect(result).toEqual({ movedCount: 2, targetCount: 2 });
    const byId = new Map(rows().map((row) => [row.id, row]));
    expect(byId.get(booked[0].id)?.slot_id).toBe(next);
    expect(byId.get(booked[2].id)?.slot_id).toBe(after);
    expect(byId.get(booked[1].id)?.slot_id).toBe(source);
    expect(byId.get(booked[1].id)?.deferred_from_slot_id).toBeNull();
    expect(byId.get(booked[1].id)?.deferred_at).toBeNull();
  });

  it("answers zero when the same choice is pressed twice", () => {
    const { operator, source, booked } = spillScene();
    const chosen = [booked[0].id, booked[1].id] as never;

    expect(mod.deferSlotBookings(asOperator(operator), source as never, chosen)).toEqual({
      movedCount: 2,
      targetCount: 1,
    });
    const afterFirst = rows();
    expect(mod.deferSlotBookings(asOperator(operator), source as never, chosen)).toEqual({
      movedCount: 0,
      targetCount: 0,
    });
    expect(rows()).toEqual(afterFirst);
  });

  it("ignores a chosen id that is not in this slot, and leaves that booking where it is", () => {
    const { operator, source, next, booked } = spillScene();
    const elsewhere = commissionBy("designer_four", "aligned");
    const other = mod.bookSubject(elsewhere.designer, elsewhere.body.subject as never, next as never);

    expect(
      mod.deferSlotBookings(asOperator(operator), source as never, [booked[0].id, other.id] as never),
    ).toEqual({ movedCount: 1, targetCount: 1 });
    const row = rows().find((one) => one.id === other.id);
    expect(row?.slot_id).toBe(next);
    expect(row?.deferred_from_slot_id).toBeNull();
  });

  it("refuses a choice the runs ahead cannot hold, and moves none of it", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(DAYS[0], 2);
    const next = placedWindow(DAYS[1], 1);
    const booked = ["designer_one", "designer_two", "designer_three"].map((username) => {
      const asked = commissionBy(username, "aligned");
      return mod.bookSubject(asked.designer, asked.body.subject as never, source as never);
    });
    const already = commissionBy("designer_four", "aligned");
    mod.bookSubject(already.designer, already.body.subject as never, next as never);
    const before = rows();

    expect(() =>
      mod.deferSlotBookings(asOperator(operator), source as never, [
        booked[0].id,
        booked[1].id,
      ] as never),
    ).toThrow(/deferral_next_run_full/);
    expect(rows()).toEqual(before);
  });

  it("refuses a deferral that names no booking, and de-duplicates the ones it names", () => {
    expect(mod.bookingCommandSchema.safeParse({ type: "defer", slotId: 1, bookingIds: [] }).success).toBe(
      false,
    );
    expect(mod.bookingCommandSchema.safeParse({ type: "defer", slotId: 1 }).success).toBe(false);
    const parsed = mod.bookingCommandSchema.parse({ type: "defer", slotId: 1, bookingIds: [3, 3, 2] });
    expect(parsed.type === "defer" ? parsed.bookingIds : null).toEqual([3, 2]);
  });

  /**
   * The grant and the 담당자 are different people. A placed e-beam window names
   * no 담당자, so `slotContentsFor` hands this operator the listed tier, which
   * carries no ids; the choices are the read the popup is drawn from.
   */
  it("hands an operator who does not run the slot the ids to choose from, in asking order", () => {
    const { operator, source, booked } = spillScene();
    const slot = mod.readBookableSlot(fixture.db, operator, source as never);
    expect(mod.slotContentsFor(operator, [slot]).get(slot.id)?.tier).toBe("listed");

    const choices = mod.deferChoicesOf(asOperator(operator), source as never);

    expect(choices.map((choice) => choice.bookingId)).toEqual(booked.map((booking) => booking.id));
    expect(choices[0]).toEqual({
      bookingId: booked[0].id,
      title: "칩 하나",
      requester: { displayName: "이름 designer_one", displayNameEn: "Person designer_one" },
      reservedMinutes: booked[0].reservedMinutes,
    });
  });

  /** What the designer's own panel reads once the lab has moved them. */
  it("tells the chip's editor which run the booking came out of", () => {
    const operator = insertPerson("op_one");
    const source = placedWindow(DAYS[0], 2);
    const next = placedWindow(DAYS[1], 1);
    const asked = commissionBy("designer_one", "aligned");
    const booking = mod.bookSubject(asked.designer, asked.body.subject as never, source as never);

    mod.deferSlotBookings(asOperator(operator), source as never, heldIn(source));

    const held = mod
      .bookingsForEditor(asked.designer, asked.chipId as never)
      .commissions.get(asked.body.commissionId as never);
    expect(held?.booking.id).toBe(booking.id);
    expect(held?.slot.id).toBe(next);
    expect(held?.deferredFromSlot?.id).toBe(source);
    expect(held?.booking.deferredFrom?.slotId).toBe(source);
  });
});

/**
 * THE HANDOFF, WHICH IS THE PAIR AND NOT EITHER HALF OF IT.
 *
 * `그 슬롯을 연 사람이 담당자를 변경할 수 있도록 하는거야. 그렇게 담당자가
 * 변경되면 그제서야 확인이 되는거지.` slots.test.ts holds that an edit moves the
 * name, and the cases above each hold who may read at a given state. What
 * nothing held is that the second answers by the first: the reading is a
 * property of the row as it stands when the read runs, so naming somebody hands
 * them the commission and naming somebody else takes it back.
 *
 * THROUGH runSlotCommand AND NOT AN UPDATE, which is the one way these cases
 * differ from their neighbours. `nameInCharge` above is a direct write on
 * purpose, because those cases are about a read alone; this is about the join
 * between the write and the read, and a direct write would leave out the half
 * of it that can break.
 *
 * ALL THREE READS, because the owner's sentence is one gesture and three
 * surfaces answer it: the card's holdings, the flow page, and the bytes of the
 * layout.
 */
describe("the reading follows the 담당자 the operator names", () => {
  /** The roster the write boundary checks a name against, which is not the grant. */
  function nameOnRoster(userId: number): void {
    fixture.db
      .prepare("INSERT INTO equipment_owners (step_type, user_id, named_by) VALUES ('ebeam_litho', ?, ?)")
      .run(userId, userId);
  }

  /**
   * One hand-opened window holding one designer's commission, with nobody named
   * on it, which is the state an e-beam slot opens in: the machine holds several
   * 담당자, so the form has no one answer to fill in.
   */
  function scene() {
    const opener = insertPerson("op_opener");
    const standIn = insertPerson("manager_stand_in");
    const standBy = insertPerson("manager_stand_by");
    nameOnRoster(standIn.userId);
    nameOnRoster(standBy.userId);

    const slotId = insertSlot(opener.userId, { ebeam_loading_count: 1 });
    const designer = insertPerson("designer_a");
    const layoutId = insertLayout(designer.userId, goodLayers(200_000));
    const chipId = insertChip(designer.userId, layoutId);
    const body = insertCommission(chipId, 1, oneDose(DOSE), "plain");
    const booking = mod.bookSubject(designer, body.subject as never, slotId as never);
    return { opener, standIn, standBy, designer, slotId, layoutId, booking };
  }

  /**
   * The edit as the form sends it. Every field but the 담당자 restates what the
   * slot already says, because the form states all of them and an edit that cut
   * the 가용시간 would meet a guard these cases are not about.
   *
   * There is no conversion on this path any more. It used to carry the
   * operator's wall clock where the column held UTC, and the wire now carries
   * the same lab calendar date the column does.
   */
  function name(caller: ActiveCaller, slotId: number, inChargeUserId: number | null) {
    return mod.runSlotCommand(
      caller,
      mod.slotCommandSchema.parse({
        type: "edit",
        slotId,
        stepType: "ebeam_litho",
        schedule: { kind: "rationed", onDate: "2026-12-01", durationMinutes: 240 },
        beamCurrentNa: CURRENT_NA,
        ebeamLoadingCount: 1,
        operatorMemo: null,
        requirementSet: "kanc_ebeam_v1",
        inChargeUserId,
      }),
    );
  }

  /** The card's own tier for one reader, re-read the way the page re-reads it. */
  function tierOf(caller: ActiveCaller, slotId: number) {
    const slot = mod.readBookableSlot(fixture.db, caller, slotId as never);
    return mod.slotContentsFor(caller, [slot]).get(slotId as never)?.tier;
  }

  it("hands the commission to the person the operator has just named", () => {
    const { opener, standIn, slotId, layoutId, booking } = scene();

    expect(tierOf(standIn, slotId)).toBe("listed");
    expect(() => mod.heldFlowFor(standIn, booking.id as never)).toThrow("not_found");
    expect(mod.runsSlotHoldingLayoutFile(fixture.db, standIn, layoutId)).toBeNull();

    expect(name(opener, slotId, standIn.userId).owner?.userId).toBe(standIn.userId);

    expect(tierOf(standIn, slotId)).toBe("readable");
    const held = mod.heldFlowFor(standIn, booking.id as never);
    expect(held.flow.steps).toHaveLength(4);
    expect(mod.runsSlotHoldingLayoutFile(fixture.db, standIn, layoutId)?.slotId).toBe(slotId);
  });

  /**
   * `담당자가 부재한 경우엔 다른 담당자를 지정할 수 있도록 함` is a swap and not an
   * addition, so the person covered for stops reading what they were covering.
   */
  it("takes it back when the name moves on to somebody else", () => {
    const { opener, standIn, standBy, slotId, layoutId, booking } = scene();
    name(opener, slotId, standIn.userId);

    name(opener, slotId, standBy.userId);

    expect(tierOf(standIn, slotId)).toBe("listed");
    expect(() => mod.heldFlowFor(standIn, booking.id as never)).toThrow("not_found");
    expect(mod.runsSlotHoldingLayoutFile(fixture.db, standIn, layoutId)).toBeNull();
    expect(tierOf(standBy, slotId)).toBe("readable");
  });

  /**
   * NAMING SOMEBODY IS NOT HANDING OVER, AND THIS IS WHERE THAT SHOWS. The
   * opener keeps the reading through every swap, because asSlotRunner's
   * opened_by arm answers for them whatever the other column holds. A
   * hand-opened window is one person's promise about equipment they are standing
   * at, so the reading they already had is not the naming's to withdraw.
   */
  it("leaves the opener reading it after they have named somebody else", () => {
    const { opener, standIn, standBy, slotId, booking } = scene();

    name(opener, slotId, standIn.userId);
    expect(tierOf(opener, slotId)).toBe("readable");

    name(opener, slotId, standBy.userId);
    expect(tierOf(opener, slotId)).toBe("readable");
    expect(mod.heldFlowFor(opener, booking.id as never).flow.steps).toHaveLength(4);
  });

  /**
   * The other half of the owner's sentence, and the half that is not about the
   * opener at all. A timetable-placed slot has no opener, so until a 공정 관리자
   * names somebody on it nobody reads what it holds, and the operator who takes
   * the run names themselves through the same form.
   */
  it("hands a placed slot's commission to the operator who names themselves on it", () => {
    const operator = insertPerson("op_takes_the_run");
    nameOnRoster(operator.userId);
    const slotId = Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (step_type, duration_minutes, on_date, beam_current_na,
                              ebeam_loading_count, requirement_set,
                              placed_by_timetable, placed_for_date)
           VALUES ('ebeam_litho', 240, '2026-12-01', ?, 1, 'kanc_ebeam_v1',
                   'ebeam_window', '2026-12-01')`,
        )
        .run(CURRENT_NA).lastInsertRowid,
    );
    const designer = insertPerson("designer_a");
    const chipId = insertChip(designer.userId, insertLayout(designer.userId, goodLayers(200_000)));
    const body = insertCommission(chipId, 1, oneDose(DOSE), "plain");
    const booking = mod.bookSubject(designer, body.subject as never, slotId as never);

    expect(tierOf(operator, slotId)).toBe("listed");
    expect(() => mod.heldFlowFor(operator, booking.id as never)).toThrow("not_found");

    name(operator, slotId, operator.userId);

    expect(tierOf(operator, slotId)).toBe("readable");
    expect(mod.heldFlowFor(operator, booking.id as never).flow.steps).toHaveLength(4);
  });
});

/**
 * The layers the designer chose to expose, and the dose each one runs at, which
 * is the half of the price the slot does not set.
 *
 * Every scene here uses a layout with two pattern layers, because one layer
 * cannot tell a choice from its absence.
 */
describe("the exposure layers a designer chose", () => {
  // Three tests below build two scenes to compare one verdict against another,
  // and `users.username` is unique, so the name cannot be a constant.
  let people = 0;
  function nextDesigner() {
    people += 1;
    return insertPerson(`designer_${people}`);
  }

  function twoLayerScene(
    exposureParams: Record<string, unknown>,
    slotOverrides: Record<string, unknown> = {},
  ) {
    const designer = nextDesigner();
    const layoutId = insertLayout(designer.userId, [
      layer({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      layer({ layer: 2, widthUm: 15_000, areaUm2: 400_000 }),
      layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
    ]);
    const chipId = insertChip(designer.userId, layoutId);
    const body = insertCommission(chipId, 1, exposureParams);
    const slotId = insertSlot(designer.userId, slotOverrides);
    return { designer, chipId, slotId, ...body };
  }

  function verdictFor(exposureParams: Record<string, unknown>, slotOverrides = {}) {
    const { designer, subject, slotId } = twoLayerScene(exposureParams, slotOverrides);
    return mod.preflightBooking(designer, subject as never, slotId as never);
  }

  it("prices every allowed layer when the designer chose none", () => {
    const preflight = verdictFor(oneDose(DOSE));
    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)!.patternAreaUm2).toBe(1_000_000);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(2);
  });

  it("prices only the layer the designer chose", () => {
    const preflight = verdictFor(oneDose(DOSE, [{ layer: 1, datatype: 0 }]));
    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)!.patternAreaUm2).toBe(600_000);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(1);
  });

  /**
   * ONE DOSE AND THE SAME ONE FOR EVERY LAYER. A choice of both layers prices
   * identically to no choice at all, and the step's dose is the only thing that
   * moves the minutes. 1개 도즈만이 단일 스텝에 적용되도록 함.
   */
  it("prices a choice of both layers the same as none, and only the step's dose raises it", () => {
    const silent = verdictFor(oneDose(DOSE));
    const both = verdictFor(
      oneDose(DOSE, [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ]),
    );
    const hot = verdictFor(
      oneDose(DOSE * 20, [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ]),
    );
    expect(reservationOf(both)!.reservedMinutes).toBe(reservationOf(silent)!.reservedMinutes);
    expect(reservationOf(hot)!.patternAreaUm2).toBe(reservationOf(both)!.patternAreaUm2);
    expect(reservationOf(hot)!.reservedMinutes).toBeGreaterThan(reservationOf(both)!.reservedMinutes);
  });

  /**
   * THE DIRECTION THAT MATTERS. The dose is a number a designer types and it
   * prices equipment time, so a window that fit before must be able to stop
   * fitting, with both figures on the refusal.
   */
  it("refuses a window the step's dose no longer fits, with both numbers", () => {
    const fits = verdictFor(oneDose(DOSE), { duration_minutes: 30 });
    expect(kinds(fits)).toEqual([]);

    const overruns = verdictFor(oneDose(DOSE * 20), { duration_minutes: 30 });
    const block = blockOf(overruns, "over_capacity");
    expect(block.remainingMinutes).toBe(30);
    expect(block.reservedMinutes).toBeGreaterThan(30);
  });

  /** The other direction, and the only one the layer choice can reach. Narrowing the exposure brings the price under the ceiling. */
  it("lets a choice fit a window the whole layout did not", () => {
    const whole = verdictFor(oneDose(DOSE * 5), { duration_minutes: 30 });
    expect(kinds(whole)).toEqual(["over_capacity"]);

    const narrowed = verdictFor(
      oneDose(DOSE * 5, [{ layer: 2, datatype: 0 }]),
      { duration_minutes: 30 },
    );
    expect(kinds(narrowed)).toEqual([]);
    expect(reservationOf(narrowed)!.patternLayerCount).toBe(1);
  });

  /**
   * THE GATE'S OWN READING OF THE TWO TEMPLATE LAYERS, which the owner split and
   * which this case asserted as one rule. A booking priced with the field blocks
   * counted is 225 mm2 against a commissioned pattern's 1.48, which is a
   * 30-minute window refusing a booking at 93 minutes, and no tick may reach
   * that. The marker layer is the designer's: `노광 시간에 포함이 될 수도 안
   * 될 수도 있으니까 ... 노광 시간 계산식에도 넣어서 포함 여부도 정할 수
   * 있도록하는거지`, so the window it books is longer when they ask for it.
   */
  function templateScene(chosen: readonly { layer: number; datatype: number }[]) {
    const designer = nextDesigner();
    const layoutId = insertLayout(designer.userId, [
      layer({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
      layer({ layer: 100, widthUm: 15_000, areaUm2: 225_000_000 }),
    ]);
    const chipId = insertChip(designer.userId, layoutId);
    const { subject } = insertCommission(chipId, 1, oneDose(DOSE, chosen));
    const slotId = insertSlot(designer.userId, {});
    return mod.preflightBooking(designer, subject as never, slotId as never);
  }

  it("does not let a designer buy the field blocks", () => {
    const preflight = templateScene([
      { layer: 1, datatype: 0 },
      { layer: 100, datatype: 0 },
    ]);

    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)!.patternAreaUm2).toBe(600_000);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(1);
  });

  it("books the align markers when the designer asks for them", () => {
    const preflight = templateScene([
      { layer: 1, datatype: 0 },
      { layer: 99, datatype: 0 },
    ]);

    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)!.patternAreaUm2).toBe(600_400);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(2);
  });

  /**
   * AND THE MARKERS STILL DO NOT REACH THE PATTERN RULES. The marker layer here
   * spans 21 mm against the pattern square's 15, so a ticked marker reaching
   * `pattern_extent` would refuse this booking rather than price it.
   */
  it("keeps a booked marker out of the pattern extent", () => {
    expect(kinds(templateScene([
      { layer: 1, datatype: 0 },
      { layer: 99, datatype: 0 },
    ]))).toEqual([]);
  });

  it("refuses an exposure whose choice leaves no layer, and names the step to fix", () => {
    const { designer, subject, slotId, exposureId } = twoLayerScene(
      oneDose(DOSE, [{ layer: 100, datatype: 0 }]),
    );
    const preflight = mod.preflightBooking(designer, subject as never, slotId as never);

    expect(kinds(preflight)).toEqual(["no_exposed_layer"]);
    expect(blockOf(preflight, "no_exposed_layer").position).toBe(
      (fixture.db.prepare("SELECT position AS n FROM flow_steps WHERE id = ?").get(exposureId) as { n: number }).n,
    );
    expect(reservationOf(preflight)).toBeNull();
  });

  it("refuses a layout whose only layer with area is the marker layer", () => {
    const designer = nextDesigner();
    const layoutId = insertLayout(designer.userId, [
      layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
    ]);
    const chipId = insertChip(designer.userId, layoutId);
    const { subject } = insertCommission(chipId, 1, oneDose(DOSE));
    const slotId = insertSlot(designer.userId, {});

    expect(kinds(mod.preflightBooking(designer, subject as never, slotId as never))).toEqual([
      "no_exposed_layer",
    ]);
  });

  /**
   * THIS USED TO BE ABOUT WHICH REFUSAL COMES FIRST AND NO LONGER CAN BE. A dose
   * and the layers it writes are one group now, so a step cannot hold a layer
   * choice with no dose beside it: the stored reader drops such a group and the
   * gate sees no group at all. The precedence the old name claimed is not
   * representable, and what is left to check is that a group with no legible
   * dose reads as the dose being missing rather than as a priced exposure.
   */
  it("reads a group with no legible dose as the dose being missing", () => {
    expect(kinds(verdictFor({ exposures: [{ layers: [{ layer: 99, datatype: 0 }] }] }))).toEqual([
      "dose_missing",
    ]);
  });

  /**
   * THE GATE REFUSES RATHER THAN REPRICING, which is the sharpest thing a
   * defensive read here can get wrong. A stored dose of zero is a row only a
   * hand edit can write, and dropping that group quietly would book the rest of
   * the step without the minutes that dose takes. The whole step is unpriceable
   * instead, and the refusal names the step to go and fix.
   */
  it("refuses the whole step when one group's dose cannot be priced, rather than booking the others alone", () => {
    const priced = verdictFor({
      exposures: [{ doseUcCm2: DOSE }, { doseUcCm2: 0, layers: [{ layer: 2, datatype: 0 }] }],
    });
    expect(kinds(priced)).toEqual(["dose_missing"]);
    expect(reservationOf(priced)).toBeNull();
    // The same two groups with a dose this boundary can price are a booking, so
    // what the assertion above sees is the dose and not the shape.
    const fixed = verdictFor({
      exposures: [{ doseUcCm2: DOSE }, { doseUcCm2: DOSE * 2, layers: [{ layer: 2, datatype: 0 }] }],
    });
    expect(kinds(fixed)).toEqual([]);
    // Three writes over the two layers this scene draws: the dose naming none
    // writes both, and 2/0 is written again at the dose that names it.
    expect(reservationOf(fixed)!.patternLayerCount).toBe(3);
  });

  it("ignores a stored entry naming a layer the layout does not draw", () => {
    const preflight = verdictFor(
      oneDose(DOSE, [
        { layer: 1, datatype: 0 },
        { layer: 7, datatype: 0 },
      ]),
    );
    expect(mod.isClear(preflight)).toBe(true);
    expect(reservationOf(preflight)!.patternLayerCount).toBe(1);
  });

  it("judges the slot's extent rule over the chosen layers only", () => {
    const designer = nextDesigner();
    const layoutId = insertLayout(designer.userId, [
      layer({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      layer({ layer: 2, widthUm: 30_000, areaUm2: 400_000 }),
      layer({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 }),
    ]);
    const chipId = insertChip(designer.userId, layoutId);
    const slotId = insertSlot(designer.userId, {});
    const whole = insertCommission(chipId, 1, oneDose(DOSE));
    const narrowed = insertCommission(chipId, 4, oneDose(DOSE, [{ layer: 1, datatype: 0 }]));

    expect(unmetRules(mod.preflightBooking(designer, whole.subject as never, slotId as never))).toEqual(
      ["pattern_extent"],
    );
    expect(mod.preflightBooking(designer, narrowed.subject as never, slotId as never).warnings).toEqual(
      [],
    );
  });

  /**
   * THE CHOICE AND THE DOSE ARE NO LONGER FROZEN, AND THIS IS WHERE THAT COSTS
   * THE MOST. A booking priced one layer at one dose; adding a second layer and
   * raising the dose ten times is the sharpest edit a designer can make under a
   * standing reservation, and the owner asked for it to be allowed, `파라미터
   * 수정은 가능하게 해야함.` So the write lands, the stored step is the new one,
   * and the minutes the window gave up are reported as outgrown rather than
   * raised.
   */
  it("takes a second layer at a hotter dose after the booking, and says the reservation no longer covers it", async () => {
    const narrow = oneDose(DOSE, [{ layer: 1, datatype: 0 }]);
    const widened = oneDose(DOSE * 10, [
      { layer: 1, datatype: 0 },
      { layer: 2, datatype: 0 },
    ]);
    const { designer, chipId, subject, slotId, exposureId } = twoLayerScene(narrow);
    const booking = mod.bookSubject(designer, subject as never, slotId as never);

    const flows = await import("./flows");
    flows.setStep(designer, exposureId as never, {
      plannedParams: widened,
      plannedMaterials: {},
      note: null,
    });

    const stored = fixture.db
      .prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?")
      .get(exposureId) as { p: string };
    expect(JSON.parse(stored.p)).toEqual(widened);

    // The expectation is the gate's own price for the widened choice, asked of a
    // second body in the same window, so the warning is that answer read twice.
    // The designer opened this slot, so they are also its runner here.
    const priced = reservationOf(
      mod.preflightBooking(designer, insertCommission(chipId, 4, widened).subject as never, slotId as never),
    );
    expect(mod.heldFlowFor(designer, booking.id as never).warnings).toEqual([
      {
        kind: "hold_outgrown",
        reservedMinutes: minutesOf(booking),
        estimatedMinutes: priced!.reservedMinutes,
        dosesUcCm2: priced!.dosesUcCm2,
      },
    ]);
  });
});

/**
 * WHAT A STANDING BOOKING SAYS IT IS IN, which is F19 and is F14's own defect
 * read one press later.
 *
 * The panel's line is composed here the way BookingPanel.tsx composes it,
 * because a component is the one shape of thing this repo's tests do not import
 * and the whole reason `chosenSlotLabel` lives in lib is that a naming rule
 * nothing can assert is a rule that drifts. What this block owns is the list
 * that rule is handed; slot-pick-naming.test.ts owns the rule itself.
 */
describe("what a standing booking says it is in", () => {
  /**
   * A week out, off the lab's clock rather than written down, because
   * `listOpenSlots` stops answering for a day behind `labToday()` and a literal
   * here would turn green into red with nothing in the tree changed. The
   * deferral block above carries the measured version of that.
   */
  const DAY = addDaysToLabDate(labToday(), 7);
  const t = (key: DictKey) => translate(key, "ko");
  // Composed and not typed, for the reason the current below already is. D316
  // made every fact of this line unbreakable inside itself, so each of these
  // holds a U+00A0 that is indistinguishable from a space in source.
  const 이빔 = unbroken(translate("betaSlotsStepEbeamLitho", "ko"));
  const 아무도 = unbroken(translate("betaSlotsOwnerNobody", "ko"));
  // And the separator too, since D325 put a U+00A0 in front of its mark. Same
  // reason: the two spellings differ in a character source cannot show.
  const SEP = `${String.fromCharCode(0xa0)}· `;

  /**
   * The sentence the panel prints under 예약한 슬롯 for one of a chip's bodies.
   *
   * The throw is this file's rather than the module's: the list holds the window
   * the booking is in, so a null would mean the pair had been built out of two
   * different slots.
   */
  function bookedIntoLine(caller: ActiveCaller, chipId: number, commissionId: number): string {
    const held = mod
      .bookingsForEditor(caller, chipId as never)
      .commissions.get(commissionId as never);
    if (held === undefined) throw new Error(`commission ${commissionId} holds no booking`);
    // The page's own read and not `listOpenSlots`, which is D317: a closed
    // window is absent from the offers while the booking inside it stands, so
    // the rows a line is named apart from are the machine's windows on that
    // day. slots.ts argues why the day is the stable set.
    const pair = mod.bookedWindowOf(
      held.slot,
      mod.windowsOnDays(caller, [
        { stepType: held.slot.stepType, onDate: held.slot.schedule.onDate },
      ]),
    );
    const line = chosenSlotLabel([pair.slot, ...pair.alongside], pair.slot.id, t, "ko");
    if (line === null) throw new Error("the held window was not in its own list");
    return line;
  }

  /**
   * THE MEASURED DEFECT. Two e-beam windows of one day, one at 2 nA and one at
   * 20 nA, and the line a designer read after committing said
   * `e-beam 노광 · [날짜]` for either of them, under which the only remaining
   * control is 예약 취소.
   */
  it("names which of a day's two windows the booking is in", () => {
    const { designer, layoutId, chipId, commissionId, subject, slotId } = scene({
      slot: { on_date: DAY, beam_current_na: 2 },
    });
    const loudSlotId = insertSlot(designer.userId, { on_date: DAY, beam_current_na: 20 });
    const loudChipId = insertChip(designer.userId, layoutId);
    const loud = insertCommission(loudChipId);

    mod.bookSubject(designer, subject as never, slotId as never);
    mod.bookSubject(designer, loud.subject as never, loudSlotId as never);

    // The current is composed rather than typed, because `withUnit` joins a
    // figure to its unit with a non-breaking space and that character is
    // indistinguishable from a plain one in source.
    expect(bookedIntoLine(designer, chipId, commissionId)).toBe(
      `${이빔}${SEP}${DAY}${SEP}${아무도}${SEP}${formatBeamCurrent(2)}`,
    );
    expect(bookedIntoLine(designer, loudChipId, loud.commissionId)).toBe(
      `${이빔}${SEP}${DAY}${SEP}${아무도}${SEP}${formatBeamCurrent(20)}`,
    );
  });

  /**
   * AND IT SAYS NO MORE THAN IT HAS TO. `uniqueNames` gives a rung only to a row
   * that collides without one, so a day holding one window reads at the length
   * the picker's own rows read at and the line gains nothing for being read
   * after the press.
   */
  it("climbs no rung on a day that holds one window", () => {
    const { designer, chipId, commissionId, subject, slotId } = scene({ slot: { on_date: DAY } });
    mod.bookSubject(designer, subject as never, slotId as never);

    expect(bookedIntoLine(designer, chipId, commissionId)).toBe(`${이빔}${SEP}${DAY}${SEP}${아무도}`);
  });

  /**
   * THE HELD WINDOW IS NAMED AFTER IT HAS STOPPED BEING AN OFFER, which is the
   * whole reason it travels beside the list rather than inside it. An operator
   * closes a window and the bookings in it stand, which is what
   * `betaBookClosedButHeld` says on this very panel, and `listOpenSlots` stops
   * answering for it the same moment.
   */
  it("still names the window once it has closed and left the offers", () => {
    const { designer, chipId, commissionId, subject, slotId } = scene({ slot: { on_date: DAY } });
    mod.bookSubject(designer, subject as never, slotId as never);
    mod.runSlotCommand(designer, mod.slotCommandSchema.parse({ type: "close", slotId }));

    expect(mod.listOpenSlots(designer)).toEqual([]);
    expect(bookedIntoLine(designer, chipId, commissionId)).toBe(`${이빔}${SEP}${DAY}${SEP}${아무도}`);
  });

  /**
   * D317. BOTH WINDOWS OF A DAY CLOSED, AND THE TWO LINES READ ALIKE AGAIN.
   *
   * The neighbours come from `listOpenSlots`, so closing a window takes it out
   * of them. Close both and each booking's line is built from a list of one, the
   * facts no longer collide, the ladder never climbs, and the current the F19
   * unit put on the line is gone from both. A designer holding two bookings is
   * back to reading one sentence for two different windows, which is the defect
   * F19 was.
   *
   * CLOSING BOTH IS ORDINARY AND NOT CONTRIVED. The facility closes a run once
   * its work is done, and a designer reads their standing bookings after the
   * fact; `betaBookClosedButHeld` is the panel's own word for a booking whose
   * window has closed, so this is a state the surface already has a sentence
   * for.
   */
  it("names which window a booking is in after the facility closed both", () => {
    const { designer, layoutId, chipId, commissionId, subject, slotId } = scene({
      slot: { on_date: DAY, beam_current_na: 2 },
    });
    const loudSlotId = insertSlot(designer.userId, { on_date: DAY, beam_current_na: 20 });
    const loudChipId = insertChip(designer.userId, layoutId);
    const loud = insertCommission(loudChipId);

    mod.bookSubject(designer, subject as never, slotId as never);
    mod.bookSubject(designer, loud.subject as never, loudSlotId as never);
    for (const id of [slotId, loudSlotId]) {
      mod.runSlotCommand(designer, mod.slotCommandSchema.parse({ type: "close", slotId: id }));
    }

    expect(mod.listOpenSlots(designer)).toEqual([]);
    expect(bookedIntoLine(designer, chipId, commissionId)).toBe(
      `${이빔}${SEP}${DAY}${SEP}${아무도}${SEP}${formatBeamCurrent(2)}`,
    );
    expect(bookedIntoLine(designer, loudChipId, loud.commissionId)).toBe(
      `${이빔}${SEP}${DAY}${SEP}${아무도}${SEP}${formatBeamCurrent(20)}`,
    );
  });

  /**
   * THE 담당자'S NAMES AND NOT THEIR ADDRESS. `SlotInCharge` carries the
   * account's email, this value is handed to a client component, and nothing on
   * that screen reaches anybody, so the narrowing is a boundary rather than a
   * detail of the mapping.
   */
  it("carries the 담당자's two names and nothing else about them", () => {
    const { designer, slotId } = scene({ slot: { on_date: DAY } });
    const owner = insertPerson("ebeam-owner");
    fixture.db
      .prepare("UPDATE slots SET in_charge_user_id = ? WHERE id = ?")
      .run(owner.userId, slotId);
    const slot = mod.readBookableSlot(fixture.db, designer, slotId as never);

    expect(slot.owner?.email).toBe("ebeam-owner@lab.example");
    expect(mod.bookedWindowOf(slot, []).slot.owner).toEqual({
      displayName: "이름 ebeam-owner",
      displayNameEn: "Person ebeam-owner",
    });
  });

  /**
   * ONE MACHINE'S WINDOWS, WHICH IS `nameSlotsOfPick`'S OWN PRECONDITION. It
   * asks `namesItsRun` of the first row and applies that answer to the list, so
   * a CVD day standing beside an e-beam one would be named by the e-beam rule.
   * The lab runs both on one calendar and a designer holds both on one chip.
   */
  it("leaves the other machines' windows out of the list", () => {
    const { designer, slotId } = scene({ slot: { on_date: DAY } });
    const cvdSlotId = insertDateSlot(designer.userId, { on_date: DAY });
    const slot = mod.readBookableSlot(fixture.db, designer, slotId as never);

    expect(mod.listOpenSlots(designer).map((open) => open.id)).toEqual(
      expect.arrayContaining([slotId, cvdSlotId]),
    );
    expect(mod.bookedWindowOf(slot, mod.listOpenSlots(designer)).alongside).toEqual([]);
  });
});
