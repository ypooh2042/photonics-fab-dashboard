import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { Layout } from "./layouts";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * What the operator who runs a slot may download of a pattern commissioned
 * into it, taken through the real route. JobMaker draws the pattern document
 * and the picker draws the preview, so a refusal on either is a grey rectangle
 * where the pattern should be, while the GDS link beside it still works.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  readyLayout: typeof import("./testing/ready-layout").readyLayout;
  deleteLayout: typeof import("./layouts").deleteLayout;
  cancelBooking: typeof import("./bookings").cancelBooking;
  createSession: typeof import("./session").createSession;
  GET: typeof import("@/app/api/beta/files/[id]/route").GET;
};

const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const PATTERN_SVG = "<svg xmlns='http://www.w3.org/2000/svg'><g data-layer='1:0'/></svg>";

let fixture: MigratedDb;
let mod: Modules;

function insertPerson(username: string): ActiveCaller {
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId,
    username,
    displayName: `Person ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: true,
  } as unknown as ActiveCaller;
}

function signInAs(person: ActiveCaller): void {
  cookie = mod.createSession(fixture.db, person.userId as never);
}

function upload(owner: ActiveCaller, name: string): Layout {
  const analysis: LayoutAnalysis = {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 } }],
    svg: PATTERN_SVG,
    png_base64: ONE_PIXEL_PNG,
    overall_bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 },
  };
  return mod.readyLayout(owner, { originalFilename: name, gds: Buffer.from("GDS BYTES"), analysis, tone: null });
}

function filesOf(layout: Layout): { gds: number; pattern: number; preview: number } {
  return { gds: layout.gdsFileId, pattern: layout.patternSvgFileId!, preview: layout.previewFileId! };
}

function openEbeamSlot(opener: ActiveCaller): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date, beam_current_na, requirement_set)
         VALUES (?, 'ebeam_litho', 180, '2026-12-01', 5, 'kanc_ebeam_v1')`,
      )
      .run(opener.userId).lastInsertRowid,
  );
}

/** A commissioned chip on this layout, its exposure commissioned into the slot. */
function commissionInto(owner: ActiveCaller, layoutId: number, slotId: number): number {
  const chipId = Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode) VALUES (?, 'chip', ?, 'commissioned')")
      .run(owner.userId, layoutId).lastInsertRowid,
  );
  const commissionId = Number(
    fixture.db
      .prepare("INSERT INTO commissions (chip_id) VALUES (?)")
      .run(chipId).lastInsertRowid,
  );
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params)
       VALUES (?, ?, 1, 'ebeam_litho', '{"exposures":[{"doseUcCm2":300}]}')`,
    )
    .run(chipId, commissionId);
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 30)`,
      )
      .run(commissionId, slotId, owner.userId).lastInsertRowid,
  );
}

function scene() {
  const designer = insertPerson("designer");
  const operator = insertPerson("operator");
  const otherOperator = insertPerson("other_operator");
  const otherDesigner = insertPerson("other_designer");
  const stranger = { ...insertPerson("stranger"), isSlotOperator: false } as ActiveCaller;

  const booked = upload(designer, "booked.gds");
  const unbooked = upload(designer, "unbooked.gds");
  const slotId = openEbeamSlot(operator);
  const bookingId = commissionInto(designer, booked.id, slotId);

  const otherSlot = openEbeamSlot(otherOperator);
  commissionInto(otherDesigner, upload(otherDesigner, "other.gds").id, otherSlot);

  return { designer, operator, otherOperator, stranger, booked, unbooked, bookingId };
}

async function statusFor(person: ActiveCaller, fileId: number): Promise<number> {
  signInAs(person);
  const response = await mod.GET(new Request(`http://localhost/api/beta/files/${fileId}`), {
    params: Promise.resolve({ id: String(fileId) }),
  });
  return response.status;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  const layouts = await import("./layouts");
  const bookings = await import("./bookings");
  const session = await import("./session");
  const route = await import("@/app/api/beta/files/[id]/route");
  mod = {
    readyLayout: (await import("./testing/ready-layout")).readyLayout,
    deleteLayout: layouts.deleteLayout,
    cancelBooking: bookings.cancelBooking,
    createSession: session.createSession,
    GET: route.GET,
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the files of a layout commissioned into a slot", () => {
  it("are the owner's to download", async () => {
    const { designer, booked } = scene();
    const files = filesOf(booked);

    expect(await statusFor(designer, files.gds)).toBe(200);
    expect(await statusFor(designer, files.pattern)).toBe(200);
    expect(await statusFor(designer, files.preview)).toBe(200);
  });

  it("are all three the runner's of the slot holding the booking", async () => {
    const { operator, booked } = scene();
    const files = filesOf(booked);

    expect(await statusFor(operator, files.pattern)).toBe(200);
    expect(await statusFor(operator, files.gds)).toBe(200);
    expect(await statusFor(operator, files.preview)).toBe(200);
  });

  it("are refused to the runner of a different slot", async () => {
    const { otherOperator, booked } = scene();
    const files = filesOf(booked);

    expect(await statusFor(otherOperator, files.pattern)).toBe(404);
    expect(await statusFor(otherOperator, files.gds)).toBe(404);
    expect(await statusFor(otherOperator, files.preview)).toBe(404);
  });

  it("are refused to a stranger", async () => {
    const { stranger, booked } = scene();
    const files = filesOf(booked);

    expect(await statusFor(stranger, files.pattern)).toBe(404);
    expect(await statusFor(stranger, files.gds)).toBe(404);
    expect(await statusFor(stranger, files.preview)).toBe(404);
  });

  it("are refused to the runner once the booking is released", async () => {
    const { designer, operator, booked, bookingId } = scene();
    const files = filesOf(booked);
    expect(await statusFor(operator, files.pattern)).toBe(200);
    expect(await statusFor(operator, files.gds)).toBe(200);
    expect(await statusFor(operator, files.preview)).toBe(200);

    mod.cancelBooking(designer, bookingId as never);

    expect(await statusFor(operator, files.pattern)).toBe(404);
    expect(await statusFor(operator, files.gds)).toBe(404);
    expect(await statusFor(operator, files.preview)).toBe(404);
  });

  it("are refused to everybody once the layout is deleted", async () => {
    const { designer, operator, booked } = scene();
    const files = filesOf(booked);

    mod.deleteLayout(designer, booked.id);

    for (const person of [designer, operator]) {
      expect(await statusFor(person, files.pattern)).toBe(404);
      expect(await statusFor(person, files.gds)).toBe(404);
      expect(await statusFor(person, files.preview)).toBe(404);
    }
  });

  it("do not open the owner's other layouts to the runner", async () => {
    const { designer, operator, unbooked } = scene();
    const files = filesOf(unbooked);

    expect(await statusFor(designer, files.pattern)).toBe(200);
    expect(await statusFor(operator, files.pattern)).toBe(404);
    expect(await statusFor(operator, files.gds)).toBe(404);
    expect(await statusFor(operator, files.preview)).toBe(404);
  });
});
