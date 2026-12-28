import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_ERROR_KEYS } from "./errors";
import { addDaysToLabDate, labToday } from "./lab-time";
import type { LayoutLayer } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 다음 런으로 미루기 INTO AND OUT OF A SLOT A PERSON OPENED.
 *
 * `예약을 담당자가 직접 연 슬롯으로 미루는건... 당연히 되어야지.`
 *
 * The command against a real migrated database. What the lab's own standing runs
 * do among themselves is bookings.test.ts's, and those cases stand unchanged.
 */

type Bookings = typeof import("./bookings");
type Slots = typeof import("./slots");
let fixture: MigratedDb;
let bookings: Bookings;
let slots: Slots;

const TODAY = labToday();
const day = (ahead: number) => addDaysToLabDate(TODAY, ahead);
const CURRENT_NA = 5;
const DOSE = 300;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  bookings = await import("./bookings");
  slots = await import("./slots");
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

const insert = (sql: string, ...values: unknown[]) =>
  Number(fixture.db.prepare(sql).run(...values).lastInsertRowid);

function person(username: string, isSlotOperator = true): ActiveCaller {
  const userId = insert(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
    username,
    `이름 ${username}`,
    `${username}@lab.example`,
  );
  return { userId, username, status: "active", office: "none", isSlotOperator } as unknown as ActiveCaller;
}

interface EbeamDay {
  readonly current?: number;
  readonly minutes?: number;
  readonly loadings?: number | null;
  readonly rules?: string | null;
  readonly inCharge?: ActiveCaller;
}

/** An e-beam day on the calendar, opened by this person or, with nobody, laid by the standing run. */
function ebeamOn(onDate: string, opener: ActiveCaller | null, ebeam: EbeamDay = {}): number {
  return insert(
    `INSERT INTO slots (step_type, on_date, duration_minutes, beam_current_na, ebeam_loading_count,
                        requirement_set, opened_by, placed_by_timetable, placed_for_date, in_charge_user_id)
     VALUES ('ebeam_litho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    onDate,
    ebeam.minutes ?? 240,
    ebeam.current ?? CURRENT_NA,
    ebeam.loadings ?? null,
    ebeam.rules === undefined ? "kanc_ebeam_v1" : ebeam.rules,
    opener?.userId ?? null,
    opener === null ? "ebeam_window" : null,
    opener === null ? onDate : null,
    ebeam.inCharge?.userId ?? null,
  );
}

/** An oxide day, laid by one of the two standing runs or opened by a person, who cannot say which furnace. */
function oxideOn(onDate: string, by: "cvd_oxide_lp" | "cvd_oxide_pe" | ActiveCaller): number {
  const run = typeof by === "string" ? by : null;
  return insert(
    `INSERT INTO slots (step_type, on_date, opened_by, placed_by_timetable, placed_for_date)
     VALUES ('cvd', ?, ?, ?, ?)`,
    onDate,
    typeof by === "string" ? null : by.userId,
    run,
    run === null ? null : onDate,
  );
}

function pattern(areaUm2: number): LayoutLayer[] {
  const box = (half: number, tall = half) => ({ xmin: -half, xmax: half, ymin: -tall, ymax: tall });
  return [
    { layer: 1, datatype: 0, area_um2: areaUm2, bbox: box(7_500) },
    { layer: 99, datatype: 0, area_um2: 400, bbox: box(10_500, 7_500) },
  ];
}

function chipOf(owner: ActiveCaller, areaUm2: number, ebeamMode: "commissioned" | "self_run"): number {
  const fileId = insert(
    `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
     VALUES (?, ?, 1, 'not-a-real-digest', 'gds')`,
    owner.userId,
    `${owner.username}.gds`,
  );
  const layoutId = insert(
    `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                          bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
     VALUES (?, 'fixture.gds', ?, -11000, -11000, 11000, 11000, ?)`,
    owner.userId,
    JSON.stringify(pattern(areaUm2)),
    fileId,
  );
  const chipId = insert(
    "INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode) VALUES (?, ?, ?, ?)",
    owner.userId,
    `칩 ${owner.username}`,
    layoutId,
    ebeamMode,
  );
  step(chipId, 1, "chip_prep", { substrateThicknessUm: 525 });
  return chipId;
}

const step = (chipId: number, position: number, type: string, params: unknown, commissionId: number | null = null) =>
  insert(
    "INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params) VALUES (?, ?, ?, ?, ?)",
    chipId,
    commissionId,
    position,
    type,
    JSON.stringify(params),
  );

/** One designer's commissioned exposure, booked into this slot. */
function exposureIn(slotId: number, username: string, areaUm2 = 1_000_000) {
  const designer = person(username, false);
  const chipId = chipOf(designer, areaUm2, "commissioned");
  const commissionId = insert("INSERT INTO commissions (chip_id) VALUES (?)", chipId);
  step(chipId, 2, "resist_coating", {}, commissionId);
  const exposureId = step(chipId, 3, "ebeam_litho", { exposures: [{ doseUcCm2: DOSE }] }, commissionId);
  step(chipId, 4, "etch", {}, commissionId);
  const subject = { kind: "commission", commissionId } as never;
  const booking = bookings.bookSubject(designer, subject, slotId as never);
  return { id: booking.id, minutes: booking.reservedMinutes, designer, chipId, exposureId, subject, commissionId };
}

/** One designer's loose deposition, booked into this slot. */
function depositionIn(slotId: number, username: string) {
  const designer = person(username, false);
  const stepId = step(chipOf(designer, 1_000_000, "self_run"), 2, "cvd", {});
  return bookings.bookSubject(designer, { kind: "step", stepId } as never, slotId as never);
}

const whereIs = (bookingId: number) =>
  fixture.db
    .prepare("SELECT slot_id AS slotId, reserved_minutes AS minutes, deferred_from_slot_id AS cameFrom FROM bookings WHERE id = ?")
    .get(bookingId) as { slotId: number; minutes: number | null; cameFrom: number | null };

const allRows = () => fixture.db.prepare("SELECT * FROM bookings ORDER BY id").all();

/** These bookings as a popup drawn now would name them. */
const named = (bookingIds: readonly number[]) =>
  bookingIds.map((bookingId) => {
    const row = fixture.db.prepare("SELECT flow_step_id AS stepId, commission_id AS commissionId FROM bookings WHERE id = ?")
      .get(bookingId) as { stepId: number | null; commissionId: number | null } | undefined;
    return {
      bookingId,
      subject:
        row !== undefined && row.commissionId !== null
          ? { kind: "commission", commissionId: row.commissionId }
          : { kind: "step", stepId: row?.stepId ?? 1 },
    };
  });

const send = (operator: ActiveCaller, slotId: number, chosen: readonly unknown[], toSlotId?: number) =>
  bookings.runBookingCommand(
    operator,
    bookings.bookingCommandSchema.parse({ type: "defer", slotId, bookings: chosen, toSlotId }),
  ).deferral;

/** And, with one slot picked, the minutes that popup shows for each. */
function defer(operator: ActiveCaller, slotId: number, bookingIds: readonly number[], toSlotId?: number) {
  if (toSlotId === undefined) return send(operator, slotId, named(bookingIds));
  const picked = bookings.deferDestinationsOf(operator as never, slotId as never).slots.find((slot) => slot.id === toSlotId);
  const shown = named(bookingIds).map((one) => ({
    ...one,
    shownMinutes: picked?.takes.find((take) => take.bookingId === one.bookingId)?.minutes ?? null,
  }));
  return send(operator, slotId, shown, toSlotId);
}

/** The refusal's code, and that it moved nothing. */
function refusal(attempt: () => unknown): string {
  const before = allRows();
  try {
    attempt();
  } catch (error) {
    expect(allRows()).toEqual(before);
    return (error as { code: string }).code;
  }
  return "accepted";
}

const destinations = (operator: ActiveCaller, slotId: number) => {
  const offered = bookings.deferDestinationsOf(operator as never, slotId as never);
  return { inTurn: offered.inTurn, ids: offered.slots.map((slot) => slot.id as number) };
};

describe("from and into a slot a person opened", () => {
  it.each([
    ["a placed run into a hand-opened slot", false, true],
    ["a hand-opened slot into a placed run", true, false],
    ["a hand-opened slot into another", true, true],
  ])("moves %s", (_name, sourceByHand, targetByHand) => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), sourceByHand ? operator : null);
    const target = ebeamOn(day(9), targetByHand ? operator : null);
    const asked = exposureIn(source, "designer_one");

    expect(defer(operator, source, [asked.id])).toEqual({ movedCount: 1, targetCount: 1 });
    expect(whereIs(asked.id)).toEqual({ slotId: target, minutes: asked.minutes, cameFrom: source });
  });

  it("goes by the day once one side was opened by hand, and the same day is not later", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), operator);
    ebeamOn(day(5), operator);
    ebeamOn(day(7), null);
    const asked = exposureIn(source, "designer_one");

    expect(destinations(operator, source)).toEqual({ inTurn: "machine", ids: [] });
    expect(refusal(() => defer(operator, source, [asked.id]))).toBe("deferral_no_next_run");
  });

  it("spills across both kinds in date order", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { loadings: 3 });
    const last = ebeamOn(day(21), null, { loadings: 1 });
    const first = ebeamOn(day(10), operator, { loadings: 1 });
    const middle = ebeamOn(day(14), null, { loadings: 1 });
    const asked = Array.from({ length: 9 }, (_, at) => exposureIn(source, `designer_${at}`));

    expect(destinations(operator, source).ids).toEqual([first, middle, last]);
    expect(defer(operator, source, asked.map((one) => one.id))).toEqual({ movedCount: 9, targetCount: 3 });
    expect(asked.map((one) => whereIs(one.id).slotId)).toEqual([
      first, first, first, first,
      middle, middle, middle, middle,
      last,
    ]);
  });
});

describe("the minutes a moved booking holds", () => {
  it("reads them at the target's current, exactly what the designer would be quoted there", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { current: 20 });
    const target = ebeamOn(day(9), operator, { current: 2 });
    const asked = exposureIn(source, "designer_one");
    const free = () =>
      bookings.remainingMinutes(fixture.db, target as never, { kind: "rationed", onDate: day(9), durationMinutes: 240 });

    defer(operator, source, [asked.id]);

    const moved = whereIs(asked.id);
    expect(moved.minutes).toBeGreaterThan(asked.minutes!);
    expect(free()).toBe(240 - moved.minutes!);
    // The quote needs the subject unbooked, so it is taken after the fact.
    fixture.db.prepare("DELETE FROM bookings WHERE id = ?").run(asked.id);
    const quote = bookings.preflightBooking(asked.designer, asked.subject, target as never);
    expect(quote.hold).toMatchObject({ kind: "minutes", reservation: { reservedMinutes: moved.minutes } });
  });

  it("keeps the stored figure at the same current and rules, even after the designer raised the dose", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    ebeamOn(day(9), operator);
    const asked = exposureIn(source, "designer_one");
    fixture.db
      .prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?")
      .run(JSON.stringify({ exposures: [{ doseUcCm2: DOSE * 4 }] }), asked.exposureId);

    defer(operator, source, [asked.id]);

    expect(whereIs(asked.id).minutes).toBe(asked.minutes);
  });

  it("prices again where only the layout rules differ, between two placed runs too", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    ebeamOn(day(9), null, { rules: null });
    const asked = exposureIn(source, "designer_one");
    fixture.db
      .prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?")
      .run(JSON.stringify({ exposures: [{ doseUcCm2: DOSE * 4 }] }), asked.exposureId);

    defer(operator, source, [asked.id]);

    expect(whereIs(asked.id).minutes).toBeGreaterThan(asked.minutes!);
  });

  it("passes over a slot the exposure no longer fits at that slot's current", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { current: 20, minutes: 30 });
    const slow = ebeamOn(day(9), operator, { current: 0.5, minutes: 30 });
    const same = ebeamOn(day(12), null, { current: 20, minutes: 30 });
    const asked = exposureIn(source, "designer_one");

    defer(operator, source, [asked.id]);
    expect(whereIs(asked.id)).toEqual({ slotId: same, minutes: asked.minutes, cameFrom: source });

    fixture.db.prepare("UPDATE bookings SET slot_id = ?, deferred_from_slot_id = NULL, deferred_at = NULL").run(source);
    expect(refusal(() => defer(operator, source, [asked.id], slow))).toBe("deferral_target_full");
  });

  it("does not put a booking nobody can price into a slot at another current", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { current: 20 });
    const other = ebeamOn(day(9), operator, { current: 5 });
    const same = ebeamOn(day(12), operator, { current: 20 });
    const asked = exposureIn(source, "designer_one");
    fixture.db.prepare("UPDATE flow_steps SET planned_params = '{}' WHERE id = ?").run(asked.exposureId);

    expect(refusal(() => defer(operator, source, [asked.id], other))).toBe("deferral_target_full");
    defer(operator, source, [asked.id]);
    expect(whereIs(asked.id)).toEqual({ slotId: same, minutes: asked.minutes, cameFrom: source });
  });

  it("shows the operator what the new slot's rules say, which its old slot had none of", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), operator, { rules: null });
    ebeamOn(day(9), operator);
    const asked = exposureIn(source, "designer_one");
    // A pattern off the origin, which kanc_ebeam_v1 has a rule about.
    fixture.db
      .prepare("UPDATE layouts SET layers_json = replace(layers_json, ?, ?) WHERE owner_user_id = ?")
      .run('"xmin":-7500', '"xmin":-3500', asked.designer.userId);
    const warned = () =>
      bookings.heldFlowFor(operator, asked.id as never).warnings.map((warning) => warning.kind);

    expect(warned()).toEqual([]);
    defer(operator, source, [asked.id]);
    expect(warned()).toEqual(["requirements_unmet"]);
  });
});

/**
 * WHAT THE OPERATOR IS SHOWN BEFORE THE PRESS, against what the press stores.
 *
 * `그 슬롯의 전류를 기준으로 시간을 계산해서 생각해야함.` Thinking comes before
 * pressing, so each case reads the offer, moves, and reads the row.
 */
describe("the minutes offered before the move", () => {
  const offerOf = (operator: ActiveCaller, from: number, to: number) =>
    bookings.deferDestinationsOf(operator as never, from as never).slots.find((slot) => slot.id === to)!;
  const shown = (operator: ActiveCaller, from: number, to: number, bookingId: number) =>
    offerOf(operator, from, to).takes.find((one) => one.bookingId === bookingId)?.minutes;
  const raiseDose = (exposureId: number) =>
    fixture.db
      .prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?")
      .run(JSON.stringify({ exposures: [{ doseUcCm2: DOSE * 4 }] }), exposureId);

  it.each([
    ["another current", { current: 2 }, false, "longer"],
    ["another current after the dose was raised", { current: 2 }, true, "longer"],
    ["other layout rules after the dose was raised", { rules: null }, true, "longer"],
    ["the same terms", {}, false, "stored"],
    ["the same terms after the dose was raised", {}, true, "stored"],
  ] as const)("are what is stored in a slot of %s", (_name, terms, raised, expected) => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const target = ebeamOn(day(9), operator, terms);
    const asked = exposureIn(source, "designer_one");
    if (raised) raiseDose(asked.exposureId);

    const offered = shown(operator, source, target, asked.id);
    defer(operator, source, [asked.id], target);

    expect(offered).toBe(whereIs(asked.id).minutes);
    if (expected === "stored") expect(offered).toBe(asked.minutes);
    else expect(offered).toBeGreaterThan(asked.minutes!);
  });

  it("are given for every booking the slot holds, each in every slot offered", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const slow = ebeamOn(day(9), operator, { current: 2 });
    const same = ebeamOn(day(14), null);
    const small = exposureIn(source, "designer_one");
    const large = exposureIn(source, "designer_two", 3_000_000);

    const slowly = [small, large].map((one) => shown(operator, source, slow, one.id));
    expect([small, large].map((one) => shown(operator, source, same, one.id))).toEqual([small.minutes, large.minutes]);
    defer(operator, source, [small.id, large.id], slow);
    expect([small, large].map((one) => whereIs(one.id).minutes)).toEqual(slowly);
  });

  it("say so where the slot's figure cannot be calculated, which is where the move is refused", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const other = ebeamOn(day(9), operator, { current: 2 });
    const same = ebeamOn(day(12), operator);
    const asked = exposureIn(source, "designer_one");
    fixture.db.prepare("UPDATE flow_steps SET planned_params = '{}' WHERE id = ?").run(asked.exposureId);

    expect(shown(operator, source, other, asked.id)).toBe("unpriceable");
    expect(shown(operator, source, same, asked.id)).toBe(asked.minutes);
    expect(refusal(() => defer(operator, source, [asked.id], other))).toBe("deferral_target_full");
  });

  it("come with what the slot has left, which is the figure the move is held to", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const target = ebeamOn(day(9), operator, { minutes: 60 });
    const already = exposureIn(target, "designer_one");
    const asked = exposureIn(source, "designer_two");
    const left = 60 - already.minutes!;
    expect(offerOf(operator, source, target).minutesLeft).toBe(left);

    // Exactly what is left goes in, and a minute more does not.
    fixture.db.prepare("UPDATE bookings SET reserved_minutes = ? WHERE id = ?").run(left + 1, asked.id);
    expect(refusal(() => defer(operator, source, [asked.id], target))).toBe("deferral_target_full");
    fixture.db.prepare("UPDATE bookings SET reserved_minutes = ? WHERE id = ?").run(left, asked.id);
    defer(operator, source, [asked.id], target);
    expect(whereIs(asked.id)).toMatchObject({ slotId: target, minutes: left });
  });

  it("are nothing on a day that rations none", () => {
    const operator = person("op_one");
    const source = oxideOn(day(7), "cvd_oxide_lp");
    const next = oxideOn(day(14), "cvd_oxide_lp");
    const asked = depositionIn(source, "designer_one");

    expect(offerOf(operator, source, next)).toMatchObject({
      minutesLeft: null,
      takes: [{ bookingId: asked.id, minutes: null }],
    });
  });

  it("reach nobody who could not make the move", async () => {
    const { asOperatorCaller } = await import("./session");
    const operator = person("op_one");
    const source = ebeamOn(day(7), operator);
    ebeamOn(day(9), operator, { current: 2 });
    const { designer } = exposureIn(source, "designer_one");
    const read = (caller: ActiveCaller) =>
      refusal(() => bookings.deferDestinationsOf(asOperatorCaller(caller), source as never));

    expect(read(operator)).toBe("accepted");
    expect(read(designer)).toBe("forbidden");
    expect(read(person("member", false))).toBe("forbidden");
    expect(read(person("op_two"))).toBe("not_found");
    // The pages ask for the offer only behind this.
    expect(slots.readBookableSlot(fixture.db, designer, source as never).canDefer).toBe(false);
  });
});

describe("which oxide furnace the work goes to", () => {
  it("fills the same run's later slots in turn and never another run's", () => {
    const operator = person("op_one");
    const source = oxideOn(day(7), "cvd_oxide_lp");
    const pe = oxideOn(day(9), "cvd_oxide_pe");
    const byHand = oxideOn(day(10), operator);
    const next = oxideOn(day(14), "cvd_oxide_lp");
    const asked = depositionIn(source, "designer_one");

    expect(destinations(operator, source)).toEqual({ inTurn: "run", ids: [byHand, next] });
    expect(refusal(() => defer(operator, source, [asked.id], pe))).toBe("deferral_target_gone");
    defer(operator, source, [asked.id]);
    expect(whereIs(asked.id).slotId).toBe(next);
  });

  it("asks for a slot when only hand-opened ones are left, and moves into the one chosen", () => {
    const operator = person("op_one");
    const source = oxideOn(day(7), "cvd_oxide_lp");
    oxideOn(day(9), "cvd_oxide_pe");
    const byHand = oxideOn(day(10), operator);
    const asked = depositionIn(source, "designer_one");

    expect(destinations(operator, source)).toEqual({ inTurn: null, ids: [byHand] });
    expect(refusal(() => defer(operator, source, [asked.id]))).toBe("deferral_choose_slot");
    expect(defer(operator, source, [asked.id], byHand)).toEqual({ movedCount: 1, targetCount: 1 });
    expect(whereIs(asked.id)).toEqual({ slotId: byHand, minutes: null, cameFrom: source });
  });

  it("asks for a slot out of a hand-opened one, offering both runs", () => {
    const operator = person("op_one");
    const source = oxideOn(day(7), operator);
    const pe = oxideOn(day(9), "cvd_oxide_pe");
    const lp = oxideOn(day(14), "cvd_oxide_lp");
    const asked = depositionIn(source, "designer_one");

    expect(destinations(operator, source)).toEqual({ inTurn: null, ids: [pe, lp] });
    expect(refusal(() => defer(operator, source, [asked.id]))).toBe("deferral_choose_slot");
    defer(operator, source, [asked.id], lp);
    expect(whereIs(asked.id).slotId).toBe(lp);
  });

  it("says there is nowhere rather than asking when nothing is ahead", () => {
    const operator = person("op_one");
    const source = oxideOn(day(7), "cvd_oxide_lp");
    oxideOn(day(9), "cvd_oxide_pe");
    const asked = depositionIn(source, "designer_one");

    expect(refusal(() => defer(operator, source, [asked.id]))).toBe("deferral_no_next_run");
  });
});

describe("a slot the operator picked", () => {
  it("takes the work past an earlier slot with room", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    ebeamOn(day(9), null);
    const picked = ebeamOn(day(21), null);
    const asked = exposureIn(source, "designer_one");

    defer(operator, source, [asked.id], picked);
    expect(whereIs(asked.id).slotId).toBe(picked);
  });

  it("is refused whole once it closed or its day passed", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(-30), null);
    const closed = ebeamOn(day(9), operator);
    const gone = ebeamOn(day(-1), operator);
    ebeamOn(day(14), null);
    const asked = exposureIn(source, "designer_one");
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(closed);

    expect(refusal(() => defer(operator, source, [asked.id], closed))).toBe("deferral_target_gone");
    expect(refusal(() => defer(operator, source, [asked.id], gone))).toBe("deferral_target_gone");
    expect(refusal(() => defer(operator, source, [asked.id], source))).toBe("deferral_target_gone");
  });

  it("is refused whole when it cannot hold every one, though the next slot could", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { loadings: 2 });
    const picked = ebeamOn(day(9), operator, { loadings: 1 });
    ebeamOn(day(14), null, { loadings: 2 });
    const asked = Array.from({ length: 5 }, (_, at) => exposureIn(source, `designer_${at}`).id);

    expect(refusal(() => defer(operator, source, asked, picked))).toBe("deferral_target_full");
    expect(defer(operator, source, asked.slice(0, 4), picked)).toEqual({ movedCount: 4, targetCount: 1 });
  });

  it("answers zero when what was chosen has already left, whatever the pick has become", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const picked = ebeamOn(day(9), operator);
    const asked = exposureIn(source, "designer_one");
    defer(operator, source, [asked.id], picked);
    fixture.db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ?").run(picked);

    expect(defer(operator, source, [asked.id], picked)).toEqual({ movedCount: 0, targetCount: 0 });
  });

  it("tells every refusal apart", () => {
    const codes = [
      "deferral_no_next_run",
      "deferral_next_run_full",
      "deferral_choose_slot",
      "deferral_target_gone",
      "deferral_target_full",
    ] as const;
    expect(new Set(codes.map((code) => ACCOUNT_ERROR_KEYS[code])).size).toBe(codes.length);
  });

  it("says which offered slots a person opened, soonest first", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const later = ebeamOn(day(14), null);
    const byHand = ebeamOn(day(9), operator, { current: 2 });

    expect(bookings.deferDestinationsOf(operator as never, source as never).slots).toMatchObject([
      { id: byHand, when: day(9), beamCurrentNa: 2, openedByHand: true },
      { id: later, when: day(14), beamCurrentNa: CURRENT_NA, openedByHand: false },
    ]);
  });
});

/** The same rule a designer's own press is held to, `shownMinutes` and `booking_changed`. */
describe("minutes that are no longer the ones shown", () => {
  function scene() {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null, { current: 20 });
    const target = ebeamOn(day(9), operator, { current: 5 });
    const asked = [exposureIn(source, "designer_one"), exposureIn(source, "designer_two", 3_000_000)];
    const read = () => {
      const { takes } = bookings.deferDestinationsOf(operator as never, source as never).slots.find((slot) => slot.id === target)!;
      return named(asked.map((one) => one.id)).map((one) => ({
        ...one,
        shownMinutes: takes.find((take) => take.bookingId === one.bookingId)!.minutes,
      }));
    };
    const setCurrent = (na: number) => fixture.db.prepare("UPDATE slots SET beam_current_na = ? WHERE id = ?").run(na, target);
    return { operator, source, target, asked, read, setCurrent };
  }

  it("moves nothing when the slot's current changed after they were read, and moves at the new ones once read", () => {
    const { operator, source, target, asked, read, setCurrent } = scene();
    const shown = read();
    setCurrent(2);

    expect(refusal(() => send(operator, source, shown, target))).toBe("deferral_minutes_changed");
    const again = read();
    expect(again).not.toEqual(shown);
    expect(send(operator, source, again, target)).toEqual({ movedCount: 2, targetCount: 1 });
    expect(asked.map((one) => whereIs(one.id).minutes)).toEqual(again.map((one) => one.shownMinutes));
  });

  it("moves nothing when only one of those chosen changed", () => {
    const { operator, source, target, asked, read } = scene();
    const shown = read();
    fixture.db
      .prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?")
      .run(JSON.stringify({ exposures: [{ doseUcCm2: DOSE * 4 }] }), asked[1].exposureId);

    expect(refusal(() => send(operator, source, shown, target))).toBe("deferral_minutes_changed");
    expect(send(operator, source, shown.slice(0, 1), target)).toEqual({ movedCount: 1, targetCount: 1 });
  });

  it("is what a time that can now be calculated, or no longer can, is answered with", () => {
    const { operator, source, target, asked, read } = scene();
    const params = (json: string) =>
      fixture.db.prepare("UPDATE flow_steps SET planned_params = ? WHERE id = ?").run(json, asked[0].exposureId);
    const priced = read().slice(0, 1);
    params("{}");
    const unpriced = read().slice(0, 1);
    expect(unpriced[0].shownMinutes).toBe("unpriceable");

    expect(refusal(() => send(operator, source, priced, target))).toBe("deferral_minutes_changed");
    expect(refusal(() => send(operator, source, unpriced, target))).toBe("deferral_target_full");
    params(JSON.stringify({ exposures: [{ doseUcCm2: DOSE }] }));
    expect(refusal(() => send(operator, source, unpriced, target))).toBe("deferral_minutes_changed");
  });

  it("is not asked of the slots filled in turn, which showed none", () => {
    const { operator, source, target, asked, setCurrent } = scene();
    setCurrent(2);
    const chosen = named(asked.map((one) => one.id)).map((one) => ({ ...one, shownMinutes: 1 }));
    expect(send(operator, source, chosen)).toEqual({ movedCount: 2, targetCount: 1 });
    expect(whereIs(asked[0].id).slotId).toBe(target);
  });

  it("has to be told what was shown for a picked slot", () => {
    const { source, target, asked } = scene();
    const parses = (body: object) =>
      bookings.bookingCommandSchema.safeParse({ type: "defer", slotId: source, bookings: named([asked[0].id]), ...body }).success;
    expect(parses({ toSlotId: target })).toBe(false);
    expect(parses({})).toBe(true);
  });
});

/**
 * A POPUP LEFT OPEN OVER A CANCELLATION. The newest booking's number goes to the
 * next booking made, so the number a page read may by now be somebody else's work.
 */
describe("a booking number that was handed on", () => {
  const readChoices = (operator: ActiveCaller, slotId: number) =>
    bookings.deferChoicesOf(operator as never, slotId as never).map(({ bookingId, subject }) => ({ bookingId, subject }));

  it("does not move the work that has it now", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), operator);
    ebeamOn(day(9), operator);
    const first = exposureIn(source, "designer_one");
    const chosen = readChoices(operator, source);
    bookings.cancelBooking(first.designer, first.id);
    const second = exposureIn(source, "designer_two");
    expect(second.id).toBe(first.id);

    expect(send(operator, source, chosen)).toEqual({ movedCount: 0, targetCount: 0 });
    expect(whereIs(second.id)).toMatchObject({ slotId: source, cameFrom: null });
    // And it leaves the rest of what was chosen to move.
    const kept = exposureIn(source, "designer_three");
    expect(send(operator, source, [...chosen, ...named([kept.id])])).toEqual({ movedCount: 1, targetCount: 1 });
    expect(whereIs(second.id).slotId).toBe(source);
  });

  it("moves the same work booked again into the same slot", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), operator);
    const target = ebeamOn(day(9), operator);
    const asked = exposureIn(source, "designer_one");
    const chosen = readChoices(operator, source);
    bookings.cancelBooking(asked.designer, asked.id);
    const again = bookings.bookSubject(asked.designer, asked.subject, source as never);

    expect(send(operator, source, chosen)).toEqual({ movedCount: 1, targetCount: 1 });
    expect(whereIs(again.id).slotId).toBe(target);
  });
});

/** One loading is two windows of two chips, and a chip of unknown thickness shares with nobody. */
describe("a chip whose thickness nobody has said", () => {
  /** Accepted into a slot that rations no seats, then left with no thickness. */
  function unknownIn(slotId: number, count: number): number[] {
    const asked = Array.from({ length: count }, (_, at) => exposureIn(slotId, `unknown_${at}`));
    for (const one of asked) {
      fixture.db.prepare("UPDATE flow_steps SET planned_params = '{}' WHERE chip_id = ? AND step_type = 'chip_prep'").run(one.chipId);
    }
    return asked.map((one) => one.id);
  }

  it.each([["placed", true], ["hand-opened", false]])("goes into a %s slot while a window is free for each", (_name, placed) => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), placed ? null : operator);
    const target = ebeamOn(day(9), placed ? null : operator, { loadings: 1 });
    const asked = unknownIn(source, 2);

    expect(defer(operator, source, asked)).toEqual({ movedCount: 2, targetCount: 1 });
    expect(asked.map((id) => whereIs(id).slotId)).toEqual([target, target]);
  });

  it("is refused by the slot picked once its windows are gone, and nothing moves", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const target = ebeamOn(day(9), operator, { loadings: 1 });
    ebeamOn(day(12), operator, { loadings: 4 });
    const asked = unknownIn(source, 3);

    expect(refusal(() => defer(operator, source, asked, target))).toBe("deferral_target_full");
  });

  it("goes on to the next slot when they are filled in turn", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const near = ebeamOn(day(9), operator, { loadings: 1 });
    const next = ebeamOn(day(12), null, { loadings: 1 });
    const asked = unknownIn(source, 3);

    defer(operator, source, asked);
    expect(asked.map((id) => whereIs(id).slotId)).toEqual([near, near, next]);
  });

  it("takes no window from a slot that counts none", () => {
    const operator = person("op_one");
    const source = ebeamOn(day(7), null);
    const target = ebeamOn(day(9), operator);
    const asked = unknownIn(source, 3);

    defer(operator, source, asked);
    expect(asked.map((id) => whereIs(id).slotId)).toEqual([target, target, target]);
  });
});

/**
 * WHOSE WORK A PERSON MAY MOVE. `canDefer` is what the page draws the button by
 * and the command is what answers, so each row reads both.
 */
describe("who may move the work out of a slot", () => {
  type Who = "opener" | "inCharge" | "otherOperator" | "inChargeWithoutGrant" | "member";

  it.each<[Who, "placed" | "byHand", string]>([
    ["opener", "byHand", "accepted"],
    ["inCharge", "byHand", "accepted"],
    ["otherOperator", "byHand", "not_found"],
    ["inChargeWithoutGrant", "byHand", "forbidden"],
    ["member", "byHand", "forbidden"],
    ["inCharge", "placed", "accepted"],
    ["otherOperator", "placed", "accepted"],
    ["inChargeWithoutGrant", "placed", "forbidden"],
    ["member", "placed", "forbidden"],
  ])("answers %s of a %s slot with %s, open and closed", (who, kind, answer) => {
    const opener = person("opener");
    const caller = who === "opener" ? opener : person("caller", who === "inCharge" || who === "otherOperator");
    const named = who === "inCharge" || who === "inChargeWithoutGrant" ? caller : undefined;
    const source = ebeamOn(day(7), kind === "byHand" ? opener : null, { inCharge: named });
    ebeamOn(day(9), null);
    const asked = exposureIn(source, "designer_one");

    for (const closed of [false, true]) {
      fixture.db.prepare("UPDATE slots SET closed_at = ? WHERE id = ?").run(closed ? `${TODAY} 00:00:00` : null, source);
      fixture.db.prepare("UPDATE bookings SET slot_id = ?").run(source);

      expect(slots.readBookableSlot(fixture.db, caller, source as never).canDefer).toBe(answer === "accepted");
      let got = "accepted";
      try {
        defer(caller, source, [asked.id]);
      } catch (error) {
        got = (error as { code: string }).code;
      }
      expect(got).toBe(answer);
    }
  });

  it("answers another person's hand-opened slot and no slot at all alike", () => {
    const operator = person("op_one");
    const theirs = ebeamOn(day(7), person("op_two"));
    for (const id of [theirs, theirs + 1000]) {
      expect(refusal(() => defer(operator, id, [1]))).toBe("not_found");
      expect(refusal(() => bookings.deferDestinationsOf(operator as never, id as never))).toBe("not_found");
    }
  });
});
