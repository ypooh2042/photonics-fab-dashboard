import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDaysToLabDate, labToday } from "./lab-time";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";
import { awaitMark, pauseMs, type OverlappingAnswer, type OverlappingCommand } from "./testing/overlapping-command";

/**
 * RESTATING A SLOT WHILE WORK IS BEING MOVED INTO IT.
 *
 * Two processes with a connection each. The first is stopped inside its own
 * write, holding the lock, until the second has pressed; so the second always
 * begins on the state before and may only answer on the state after.
 */

const WEB_ROOT = path.resolve(import.meta.dirname, "../..");
const TSX = path.resolve(WEB_ROOT, "../../node_modules/.bin/tsx");
const day = (ahead: number) => addDaysToLabDate(labToday(), ahead);
const MINUTES_EACH = 15;

let fixture: MigratedDb;
beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
});
afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

const insert = (sql: string, ...values: unknown[]) =>
  Number(fixture.db.prepare(sql).run(...values).lastInsertRowid);

function operatorNamed(username: string): ActiveCaller {
  const userId = insert(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
    username,
    username,
    `${username}@lab.example`,
  );
  return { userId, username, status: "active", office: "none", isSlotOperator: true } as unknown as ActiveCaller;
}

/** A hand-opened e-beam day of 240 minutes and two loadings. */
const windowOn = (operator: ActiveCaller, onDate: string) =>
  insert(
    `INSERT INTO slots (step_type, on_date, duration_minutes, beam_current_na, ebeam_loading_count,
                        requirement_set, opened_by)
     VALUES ('ebeam_litho', ?, 240, 5, 2, 'kanc_ebeam_v1', ?)`,
    onDate,
    operator.userId,
  );

/** One plain exposure on a chip of its own, holding fifteen minutes of this slot. */
function exposureIn(slotId: number, owner: ActiveCaller, at: number) {
  const chipId = insert("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)", owner.userId, `칩 ${at}`);
  const step = (position: number, type: string, params: unknown) =>
    insert(
      "INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, ?, ?, ?)",
      chipId,
      position,
      type,
      JSON.stringify(params),
    );
  step(1, "chip_prep", { substrateThicknessUm: 525 });
  const stepId = step(2, "ebeam_litho", {});
  const bookingId = insert(
    "INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, ?)",
    stepId,
    slotId,
    owner.userId,
    MINUTES_EACH,
  );
  return { bookingId, subject: { kind: "step", stepId }, shownMinutes: MINUTES_EACH };
}

/** The second process, loaded and waiting to be told to press. */
function secondProcess(asked: OverlappingCommand): Promise<OverlappingAnswer> {
  const child = spawn(TSX, ["--tsconfig", "tsconfig.json", "lib/beta/testing/overlapping-command.ts"], {
    cwd: WEB_ROOT,
    env: { ...process.env, DB_PATH: fixture.dbPath, OVERLAPPING_COMMAND: JSON.stringify(asked) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let said = "";
  child.stdout.on("data", (chunk) => (said += String(chunk)));
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", () => {
      try {
        resolve(JSON.parse(said) as OverlappingAnswer);
      } catch {
        reject(new Error(`the second process said: ${said}`));
      }
    });
  });
}

type Press = Pick<OverlappingCommand, "on" | "command">;

/** `first` writes and is held there until `second` has pressed in its own process. */
async function overlap(caller: ActiveCaller, first: Press, second: Press) {
  const marks = path.join(fixture.dataRoot, "overlap");
  const other = secondProcess({ ...second, caller, marks });
  // Handled where it is awaited below; this only keeps an early exit from being unhandled.
  other.catch(() => undefined);
  awaitMark(`${marks}.ready`);

  const { getDb } = await import("../db");
  const db = getDb();
  let held = false;
  db.function("hold_the_lock", () => {
    if (held) return 0;
    held = true;
    writeFileSync(`${marks}.go`, "");
    awaitMark(`${marks}.started`);
    pauseMs(400);
    return 0;
  });
  db.exec(
    `CREATE TEMP TRIGGER held BEFORE UPDATE ON main.${first.on} BEGIN SELECT hold_the_lock(); END`,
  );

  const slots = await import("./slots");
  const bookings = await import("./bookings");
  if (first.on === "slots") slots.runSlotCommand(caller, slots.slotCommandSchema.parse(first.command));
  else bookings.runBookingCommand(caller, bookings.bookingCommandSchema.parse(first.command));

  const answered = await other;
  expect(held).toBe(true);
  // Or the two never overlapped and the case proves nothing.
  expect(answered.waitedMs).toBeGreaterThan(200);
  return answered.answer;
}

const RATIONED = { kind: "rationed", onDate: day(9), durationMinutes: 240 };
const STATED = {
  type: "edit",
  stepType: "ebeam_litho",
  schedule: RATIONED,
  beamCurrentNa: 5,
  ebeamLoadingCount: 2,
  operatorMemo: null,
  requirementSet: "kanc_ebeam_v1",
  inChargeUserId: null,
};

const RESTATED = {
  "its minutes cut": [{ schedule: { ...RATIONED, durationMinutes: 30 } }, "deferral_target_full"],
  "a loading taken away": [{ ebeamLoadingCount: 1 }, "deferral_target_full"],
  "another process": [
    {
      stepType: "cvd",
      schedule: { kind: "unrationed", onDate: day(9) },
      beamCurrentNa: null,
      ebeamLoadingCount: null,
      requirementSet: null,
    },
    "deferral_target_gone",
  ],
} as const;

/** Five exposures of fifteen minutes, which only the slot as it was opened can hold. */
function scene(how: keyof typeof RESTATED) {
  const operator = operatorNamed("op_one");
  const source = windowOn(operator, day(7));
  const target = windowOn(operator, day(9));
  const moving = Array.from({ length: 5 }, (_, at) => exposureIn(source, operator, at));
  const edit: Press = { on: "slots", command: { ...STATED, ...RESTATED[how][0], slotId: target } };
  const defer: Press = {
    on: "bookings",
    command: { type: "defer", slotId: source, toSlotId: target, bookings: moving },
  };
  const stands = () => ({
    ...(fixture.db
      .prepare("SELECT step_type AS type, duration_minutes AS minutes, ebeam_loading_count AS loadings FROM slots WHERE id = ?")
      .get(target) as { type: string; minutes: number | null; loadings: number | null }),
    held: fixture.db.prepare("SELECT COUNT(*) FROM bookings WHERE slot_id = ?").pluck().get(target),
  });
  return { operator, edit, defer, stands };
}

describe("a slot restated while work moves into it", () => {
  const cases = Object.keys(RESTATED) as (keyof typeof RESTATED)[];

  it.each(cases)("refuses the edit that waited out the move, with %s", async (how) => {
    const { operator, edit, defer, stands } = scene(how);
    expect(await overlap(operator, defer, edit)).toBe("slot_edit_breaks_bookings");
    expect(stands()).toEqual({ type: "ebeam_litho", minutes: 240, loadings: 2, held: 5 });
  }, 60_000);

  it.each(cases)("refuses the move that waited out the edit, with %s", async (how) => {
    const { operator, edit, defer, stands } = scene(how);
    expect(await overlap(operator, edit, defer)).toBe(RESTATED[how][1]);
    expect(stands()).toMatchObject({ held: 0 });
    expect(stands()).not.toMatchObject({ type: "ebeam_litho", minutes: 240, loadings: 2 });
  }, 60_000);
});
