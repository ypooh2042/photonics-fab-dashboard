import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { MAX_TYPED_CHOICE } from "./choice";
import { bookingFixOf, prepBefore } from "./booking-fix";
import { COMMISSION_BODY } from "./commissions";
import type { ActiveCaller, AdminCaller } from "./session";
import { STEP_TYPES, carriesRequestDocument, catalogsOf, type CatalogOptionId } from "./step-registry";
import { frontierAfterPress, progressOf } from "./flow-progress";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";
import { asChoices } from "./testing/choices";

/**
 * The flows module against a real migrated database, so the ordering mechanism
 * and 0007's UNIQUE (chip_id, position) are exercised against each other rather
 * than against a hand-written schema that could drift from both.
 *
 * Almost everything here goes through flowCommandSchema and then
 * runFlowCommand, which is exactly what app/api/beta/flows/route.ts does. A
 * test that called moveStep directly would pass while the dispatcher sent the
 * command somewhere else, and the dispatcher is the part a route can get wrong.
 */

type Modules = {
  flowCommandSchema: typeof import("./flows").flowCommandSchema;
  runFlowCommand: typeof import("./flows").runFlowCommand;
  listChips: typeof import("./flows").listChips;
  readChipFlow: typeof import("./flows").readChipFlow;
  MAX_FLOW_STEPS: typeof import("./flows").MAX_FLOW_STEPS;
  namedMaterials: typeof import("./flows").namedMaterials;
  addCatalogOption: typeof import("./step-catalog").addCatalogOption;
  deleteCatalogOption: typeof import("./step-catalog").deleteCatalogOption;
  newCatalogOptionSchema: typeof import("./step-catalog").newCatalogOptionSchema;
  offeredOptions: typeof import("./step-catalog").offeredOptions;
  MAX_RESOLVE_IDS: typeof import("./step-catalog").MAX_RESOLVE_IDS;
  storeStepRequestDocument: typeof import("./step-files").storeStepRequestDocument;
  getStorageUsage: typeof import("./storage").getStorageUsage;
};

let fixture: MigratedDb;
let mod: Modules;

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
 * The stem is a parameter because layout_files is unique on (owner, path), so
 * one person owning two layouts needs two paths. Unit 96's swap is the first
 * case here that wants a second one.
 */
function insertLayoutOwnedBy(owner: number, stem = "rib"): number {
  const fileId = Number(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, ?, 2048, 'not-a-real-digest', 'gds')`,
      )
      .run(owner, `abc_${stem}.gds`).lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
         VALUES (?, ?, '[]', 0, 0, 22000, 22000, ?)`,
      )
      .run(owner, `${stem}.gds`, fileId).lastInsertRowid,
  );
}

/** The route's own path: validate the wire shape, then dispatch. Nothing here calls an operation directly. */
function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

/** A step's delete as the page that is showing that step as it now stands sends it. */
function deleteStepWire(stepId: number | undefined) {
  const seen = fixture.db
    .prepare("SELECT chip_id AS chipId, step_type AS stepType, created_at AS createdAt FROM flow_steps WHERE id = ?")
    .get(stepId);
  return { type: "delete_step", stepId, seen };
}

/** The same of a commission. */
function deleteBodyWire(commissionId: number | null | undefined) {
  const seen = fixture.db
    .prepare("SELECT chip_id AS chipId, created_at AS createdAt FROM commissions WHERE id = ?")
    .get(commissionId);
  return { type: "delete_commission", commissionId, seen };
}

/**
 * An option added the way the admin page adds one, so these tests check against
 * the same rows a designer would be offered rather than against hand-written
 * SQL that could satisfy a rule the real insert does not.
 */
function addOption(
  catalogKey: string,
  label: string,
  /** What the manager wrote on it. A resist's own class is the one field the server reads back here. */
  details?: Readonly<Record<string, unknown>>,
): CatalogOptionId {
  const admin = insertPerson(`admin_${label.replace(/[^a-z0-9]/gi, "") || "x"}`) as unknown as AdminCaller;
  return mod.addCatalogOption(
    admin,
    mod.newCatalogOptionSchema.parse({
      catalogKey,
      label,
      ...(details === undefined ? {} : { details }),
    }),
  ).option.id;
}

/**
 * The entry leaves the list the way the manager's page takes it off. An entry a
 * step already names keeps its row, which is the state every case below is
 * actually about.
 */
function takeOffList(admin: AdminCaller, id: CatalogOptionId, label: string): void {
  mod.deleteCatalogOption(admin, id, label);
}

function paramsOf(stepId: number | undefined): string {
  return (
    fixture.db.prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?").get(stepId) as {
      p: string;
    }
  ).p;
}

function materialsOf(stepId: number | undefined): unknown {
  return (
    fixture.db.prepare("SELECT planned_materials FROM flow_steps WHERE id = ?").get(stepId) as {
      planned_materials: string;
    }
  ).planned_materials;
}

function stepOfType(caller: ActiveCaller, chipId: number, stepType: string, atPosition = 1) {
  return run(caller, { type: "add_step", chipId, stepType, atPosition }).step;
}

/**
 * A typed substrate by default, so a case that is not about the catalog needs no
 * row in it. The listed arm is what the cases below that are about seeding use,
 * through `addOption`.
 */
function newChip(
  caller: ActiveCaller,
  name = "SiN300 rib, run A3",
  layoutId: number | null = null,
  ebeamMode: "self_run" | "commissioned" = "self_run",
  substrate: unknown = { kind: "typed", text: "SiN300" },
) {
  return run(caller, { type: "create_chip", name, layoutId, ebeamMode, substrate }).chip;
}

/** A chip whose designer said the facility runs its electron beam, which is the only kind that can hold a commission. */
function newCommissionedChip(caller: ActiveCaller, name = "SiN300 rib, run A3", layoutId: number | null = null) {
  return newChip(caller, name, layoutId, "commissioned");
}

function addCommission(caller: ActiveCaller, chipId: number, atPosition = 1) {
  return run(caller, { type: "add_commission", chipId, atPosition });
}

/** The commission id of each step on disk, in position order, which is what says three rows are one body. */
function bodiesOf(chipId: number): (number | null)[] {
  return (
    fixture.db
      .prepare("SELECT commission_id FROM flow_steps WHERE chip_id = ? ORDER BY position")
      .all(chipId) as { commission_id: number | null }[]
  ).map((row) => row.commission_id);
}

/** The step types on disk in position order, so a body's internal order is checked rather than assumed. */
function typesOf(chipId: number): string[] {
  return (
    fixture.db.prepare("SELECT step_type FROM flow_steps WHERE chip_id = ? ORDER BY position").all(chipId) as {
      step_type: string;
    }[]
  ).map((row) => row.step_type);
}

/** The positions actually on disk, which is the only thing that answers whether the flow is 1..N. */
function positionsOf(chipId: number): number[] {
  return (
    fixture.db.prepare("SELECT position FROM flow_steps WHERE chip_id = ? ORDER BY position").all(chipId) as {
      position: number;
    }[]
  ).map((row) => row.position);
}

/** How many rows of a child table hang off this chip, which is what "삭제시 모든 기록 다 삭제" means on disk. */
function countIn(table: "flow_steps" | "commissions", chipId: number): number {
  return (
    fixture.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE chip_id = ?`).get(chipId) as { n: number }
  ).n;
}

/** The stamp itself rather than the derived flag, which is what says a second mark left the moment alone. */
function completedAtOf(stepId: number | undefined): string | null {
  return (
    fixture.db.prepare("SELECT completed_at FROM flow_steps WHERE id = ?").get(stepId) as {
      completed_at: string | null;
    }
  ).completed_at;
}

/** Every stamp of a flow in position order, which is what says a second press left them all where they were. */
function stampsOf(chipId: number): (string | null)[] {
  return (
    fixture.db
      .prepare("SELECT completed_at FROM flow_steps WHERE chip_id = ? ORDER BY position")
      .all(chipId) as { completed_at: string | null }[]
  ).map((row) => row.completed_at);
}

function contiguous(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

/** The flow as the editor reads it, which is what says a body came back in order. */
function readStepsOf(caller: ActiveCaller, chipId: number) {
  return mod.readChipFlow(caller, chipId as never).steps;
}

function readChipOf(caller: ActiveCaller, chipId: number) {
  return mod.readChipFlow(caller, chipId as never).chip;
}

/** The flow's step ids in stored position order, which is what a reorder has to permute and nothing else. */
function idOrderOf(chipId: number): number[] {
  return (
    fixture.db.prepare("SELECT id FROM flow_steps WHERE chip_id = ? ORDER BY position").all(chipId) as {
      id: number;
    }[]
  ).map((row) => row.id);
}

const NINETEEN_TYPES = [
  "chip_prep",
  "cleaning",
  "resist_coating",
  "ebeam_litho",
  "etch",
  "cleaning",
  "cvd",
  "cleaning",
  "resist_coating",
  "photolitho",
  "etch",
  "metal_deposition",
  "cleaning",
  "cvd",
  "cmp",
  "custom",
  "cleaning",
  "dicing",
  "cleaning",
] as const;

/** Nineteen steps, added one at a time through the command surface, each appended at the end. */
function nineteenStepFlow(caller: ActiveCaller) {
  const chip = newChip(caller, "nineteen step flow");
  NINETEEN_TYPES.forEach((stepType, index) => {
    run(caller, { type: "add_step", chipId: chip.id, stepType, atPosition: index + 1 });
  });
  return { chipId: chip.id, ids: idOrderOf(chip.id) };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const flows = await import("./flows");
  const catalog = await import("./step-catalog");
  const stepFiles = await import("./step-files");
  const storage = await import("./storage");
  mod = {
    storeStepRequestDocument: stepFiles.storeStepRequestDocument,
    getStorageUsage: storage.getStorageUsage,
    flowCommandSchema: flows.flowCommandSchema,
    runFlowCommand: flows.runFlowCommand,
    listChips: flows.listChips,
    readChipFlow: flows.readChipFlow,
    MAX_FLOW_STEPS: flows.MAX_FLOW_STEPS,
    namedMaterials: flows.namedMaterials,
    addCatalogOption: catalog.addCatalogOption,
    deleteCatalogOption: catalog.deleteCatalogOption,
    newCatalogOptionSchema: catalog.newCatalogOptionSchema,
    offeredOptions: catalog.offeredOptions,
    MAX_RESOLVE_IDS: catalog.MAX_RESOLVE_IDS,
  };
});

afterEach(() => {
  fixture.close();
});

describe("a chip", () => {
  it("starts with a name, no layout and an empty flow", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "bare SiN piece", null);

    expect(chip.name).toBe("bare SiN piece");
    expect(chip.layoutId).toBeNull();
    expect(mod.readChipFlow(designer, chip.id).steps).toEqual([]);
  });

  /**
   * The owner's correction, end to end at this layer. Nothing about building a
   * flow may ask for a layout, because a designer running their own process is
   * bound by no slot's requirements.
   */
  it("takes a whole flow with no layout attached to it", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "no layout at all", null);
    for (const stepType of ["chip_prep", "cleaning", "resist_coating"]) {
      run(designer, { type: "add_step", chipId: chip.id, stepType, atPosition: 1 });
    }

    const flow = mod.readChipFlow(designer, chip.id);
    expect(flow.chip.layoutId).toBeNull();
    expect(flow.steps).toHaveLength(3);
  });

  it("records a layout its designer owns", () => {
    const designer = insertPerson("designer_one");
    const layoutId = insertLayoutOwnedBy(designer.userId);

    expect(newChip(designer, "with a layout", layoutId).layoutId).toBe(layoutId);
  });

  it("names the layout on the listing, so a row says what the chip was drawn from", () => {
    const designer = insertPerson("designer_one");
    const layoutId = insertLayoutOwnedBy(designer.userId);
    newChip(designer, "with a layout", layoutId);

    expect(mod.listChips(designer)[0].layout).toEqual({ name: "rib.gds", deleted: false });
  });

  it("answers no layout for a chip that never had one", () => {
    const designer = insertPerson("designer_one");
    newChip(designer, "no layout at all", null);

    expect(mod.listChips(designer)[0].layout).toBeNull();
  });

  /**
   * deleteLayout soft-deletes and never clears chips.layout_id, so this row is
   * reachable. It still names the file, because the chip really was drawn from
   * it and reading as though it never had one is a lie about a different thing.
   */
  it("still names a layout its designer has since deleted, and says it is gone", () => {
    const designer = insertPerson("designer_one");
    const layoutId = insertLayoutOwnedBy(designer.userId);
    newChip(designer, "with a layout", layoutId);
    fixture.db.prepare("UPDATE layouts SET deleted_at = datetime('now') WHERE id = ?").run(layoutId);

    expect(mod.listChips(designer)[0].layout).toEqual({ name: "rib.gds", deleted: true });
  });

  it("refuses somebody else's layout and stores no chip", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const theirs = insertLayoutOwnedBy(other.userId);

    expect(() => newChip(designer, "borrowed layout", theirs)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(mod.listChips(designer)).toEqual([]);
  });

  /**
   * Unit 96's command. A designer who uploads the real GDS after starting the
   * chip had no way to attach it before this, because the link could only be
   * made by createChip.
   */
  describe("set_chip_layout", () => {
    /**
     * One booking against the chip's own exposure, holding the minutes a window
     * froze off the layout's pattern area.
     *
     * The minutes are not a knob. `bookings_hold_matches_slot_insert` ties a
     * null to a slot that rations nothing, so a window booking reserving
     * nothing is a row the database refuses to hold.
     */
    function bookWindow(
      designer: ActiveCaller,
      operator: ActiveCaller,
      stepId: number | undefined,
    ): number {
      const slot = Number(
        fixture.db
          .prepare(
            `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na, requirement_set)
             VALUES (?, 'ebeam_litho', '2026-12-01', 120, 2, 'kanc_ebeam_v1')`,
          )
          .run(operator.userId).lastInsertRowid,
      );
      fixture.db
        .prepare(
          "INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 40)",
        )
        .run(stepId, slot, designer.userId);
      return slot;
    }

    it("attaches a layout to a chip that had none", () => {
      const designer = insertPerson("designer_one");
      const layoutId = insertLayoutOwnedBy(designer.userId);
      const chip = newChip(designer, "bare at first", null);

      expect(run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId }).chip.layoutId).toBe(
        layoutId,
      );
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBe(layoutId);
    });

    it("swaps one layout for another and unlinks it again", () => {
      const designer = insertPerson("designer_one");
      const first = insertLayoutOwnedBy(designer.userId);
      const second = insertLayoutOwnedBy(designer.userId, "mesa");
      const chip = newChip(designer, "swapped", first);

      run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId: second });
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBe(second);

      run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId: null });
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBeNull();
    });

    it("refuses a layout the caller does not own and leaves the link alone", () => {
      const designer = insertPerson("designer_one");
      const other = insertPerson("designer_two");
      const mine = insertLayoutOwnedBy(designer.userId);
      const theirs = insertLayoutOwnedBy(other.userId);
      const chip = newChip(designer, "mine", mine);

      expect(() =>
        run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId: theirs }),
      ).toThrow(expect.objectContaining({ code: "not_found" }));
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBe(mine);
    });

    it("refuses somebody else's chip", () => {
      const designer = insertPerson("designer_one");
      const other = insertPerson("designer_two");
      const chip = newChip(designer, "mine", null);
      const theirs = insertLayoutOwnedBy(other.userId);

      expect(() =>
        run(other, { type: "set_chip_layout", chipId: chip.id, layoutId: theirs }),
      ).toThrow(expect.objectContaining({ code: "not_found" }));
    });

    /**
     * The rule this command exists under. A window priced the exposure from the
     * pattern area measured on the layout and froze the minutes on the booking,
     * so the geometry cannot move out from under it. The refusal names the slot
     * because cancelling that booking is the remedy.
     */
    it("refuses a swap while a booking holds minutes priced off the layout", () => {
      const designer = insertPerson("designer_one");
      const operator = insertPerson("operator_one");
      const first = insertLayoutOwnedBy(designer.userId);
      const second = insertLayoutOwnedBy(designer.userId, "mesa");
      const chip = newChip(designer, "booked", first);
      const step = stepOfType(designer, chip.id, "ebeam_litho");
      const slot = bookWindow(designer, operator, step?.id);

      expect(() =>
        run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId: second }),
      ).toThrow(expect.objectContaining({ code: "chip_layout_booked", detail: { slotId: slot } }));
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBe(first);
    });

    /**
     * A booking into a date slot reserves nothing and its slot carries no
     * requirement set, so nothing about that commitment was read off the
     * layout and the chip's geometry is not frozen by it.
     */
    it("allows a swap while the only booking is a date that priced nothing", () => {
      const designer = insertPerson("designer_one");
      const operator = insertPerson("operator_one");
      const first = insertLayoutOwnedBy(designer.userId);
      const second = insertLayoutOwnedBy(designer.userId, "mesa");
      const chip = newChip(designer, "diced", first);
      const step = stepOfType(designer, chip.id, "dicing");
      const slot = Number(
        fixture.db
          .prepare("INSERT INTO slots (opened_by, step_type, on_date) VALUES (?, 'dicing', '2026-12-04')")
          .run(operator.userId).lastInsertRowid,
      );
      fixture.db
        .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by) VALUES (?, ?, ?)")
        .run(step?.id, slot, designer.userId);

      run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId: second });
      expect(mod.readChipFlow(designer, chip.id).chip.layoutId).toBe(second);
    });

    /**
     * Idempotent, which is what lets the browser resend one without reasoning
     * about what the first attempt did. The no-op is answered rather than
     * refused even on a chip whose booking would refuse a real change.
     */
    it("answers a no-op on a booked chip rather than refusing it", () => {
      const designer = insertPerson("designer_one");
      const operator = insertPerson("operator_one");
      const layoutId = insertLayoutOwnedBy(designer.userId);
      const chip = newChip(designer, "booked", layoutId);
      const step = stepOfType(designer, chip.id, "ebeam_litho");
      bookWindow(designer, operator, step?.id);

      expect(
        run(designer, { type: "set_chip_layout", chipId: chip.id, layoutId }).chip.layoutId,
      ).toBe(layoutId);
    });
  });

  it("trims the name and refuses a blank one", () => {
    const designer = insertPerson("designer_one");
    expect(newChip(designer, "  padded name  ").name).toBe("padded name");
    expect(() => newChip(designer, "   ")).toThrow();
  });

  it("is not visible to another designer, and not distinguishable from one that never existed", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const chip = newChip(designer);

    expect(mod.listChips(other)).toEqual([]);
    expect(() => mod.readChipFlow(other, chip.id)).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(() => mod.readChipFlow(other, (chip.id + 1000) as typeof chip.id)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
  });
});

describe("deleting a chip", () => {
  it("takes the chip and every record under it, and leaves the listing empty", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "run A3");
    addCommission(designer, chip.id);
    run(designer, { type: "add_step", chipId: chip.id, stepType: "cleaning", atPosition: 1 });

    run(designer, { type: "delete_chip", chipId: chip.id, confirmName: "run A3" });

    expect(mod.listChips(designer)).toEqual([]);
    expect(() => mod.readChipFlow(designer, chip.id)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(countIn("flow_steps", chip.id)).toBe(0);
    expect(countIn("commissions", chip.id)).toBe(0);
  });

  it("gives an operator's minutes back, because the booking cascades with the step", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const chip = newChip(designer, "run A3");
    const step = stepOfType(designer, chip.id, "ebeam_litho");
    const slot = Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
           VALUES (?, 'ebeam_litho', '2026-12-01', 120, 2)`,
        )
        .run(operator.userId).lastInsertRowid,
    );
    fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 40)")
      .run(step?.id, slot, designer.userId);

    run(designer, { type: "delete_chip", chipId: chip.id, confirmName: "run A3" });

    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?").get(slot) as { n: number }).n,
    ).toBe(0);
    // The window itself is somebody else's row and survives, which is the half
    // a cascade could get wrong.
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM slots WHERE id = ?").get(slot) as { n: number }).n,
    ).toBe(1);
  });

  it("refuses a name that is not the chip's, and deletes nothing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    run(designer, { type: "add_step", chipId: chip.id, stepType: "cleaning", atPosition: 1 });

    for (const sent of ["", "   ", "run A4", "run A", "run A3.", "Delete run A3.", "true", "confirm"]) {
      expect(() => run(designer, { type: "delete_chip", chipId: chip.id, confirmName: sent })).toThrow(
        expect.objectContaining({ code: "confirmation_name_mismatch" }),
      );
    }
    expect(mod.listChips(designer).map((row) => row.name)).toEqual(["run A3"]);
    expect(countIn("flow_steps", chip.id)).toBe(1);
  });

  it("will not parse a command with no name on it at all, so one stray request deletes nothing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");

    expect(mod.flowCommandSchema.safeParse({ type: "delete_chip", chipId: chip.id }).success).toBe(false);
    expect(mod.flowCommandSchema.safeParse({ type: "delete_chip", chipId: chip.id, confirmed: true }).success).toBe(
      false,
    );
    expect(mod.listChips(designer).map((row) => row.name)).toEqual(["run A3"]);
  });

  it("takes the stored name with surrounding space ignored, in either script", () => {
    const designer = insertPerson("designer_one");
    const korean = newChip(designer, "칩");
    const latin = newChip(designer, "run A3");

    run(designer, { type: "delete_chip", chipId: korean.id, confirmName: "  칩 " });
    run(designer, { type: "delete_chip", chipId: latin.id, confirmName: "run A3" });

    expect(mod.listChips(designer)).toEqual([]);
  });

  it("answers with the row as it last stood, because there is nothing left to read back", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");

    const answered = run(designer, {
      type: "delete_chip",
      chipId: chip.id,
      confirmName: "run A3",
    }).chip;

    expect(answered.id).toBe(chip.id);
    expect(answered.name).toBe("run A3");
  });
});

describe("moving a flow's frontier", () => {
  it("fills the prefix the designer pressed and clears everything after it", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    for (let position = 1; position <= 11; position += 1) {
      stepOfType(designer, chip.id, "cleaning", position);
    }

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 3 });

    expect(mod.listChips(designer)[0].steps.map((step) => step.done)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  /** The gesture that moves the marker forward is the gesture that moves it back. */
  it("retreats by one when the designer presses the step the flow is at", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    for (let position = 1; position <= 4; position += 1) {
      stepOfType(designer, chip.id, "cleaning", position);
    }
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 3 });

    const pressed = frontierAfterPress(3, 3);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: pressed });

    expect(pressed).toBe(2);
    expect(mod.listChips(designer)[0].steps.map((step) => step.done)).toEqual([true, true, false, false]);
  });

  it("clears the whole flow on a prefix of nothing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 0 });

    expect(stampsOf(chip.id)).toEqual([null, null]);
  });

  it("leaves every stamp where it was on a second identical press", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    for (let position = 1; position <= 4; position += 1) {
      stepOfType(designer, chip.id, "cleaning", position);
    }

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });
    const first = stampsOf(chip.id);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });

    expect(stampsOf(chip.id)).toEqual(first);
    expect(first.filter((stamp) => stamp !== null)).toHaveLength(2);
  });

  /**
   * The stamp is set by hand between the presses rather than compared across
   * two of them, because datetime('now') has one-second resolution and two
   * presses in the same second would agree whatever COALESCE did.
   */
  it("leaves an already-done step's moment alone when the prefix grows past it", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const first = stepOfType(designer, chip.id, "chip_prep", 1);
    for (let position = 2; position <= 4; position += 1) {
      stepOfType(designer, chip.id, "cleaning", position);
    }
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });
    fixture.db.prepare("UPDATE flow_steps SET completed_at = '2020-01-01 00:00:00' WHERE id = ?").run(first?.id);

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 4 });

    const stamps = stampsOf(chip.id);
    expect(stamps[0]).toBe("2020-01-01 00:00:00");
    for (const stamp of stamps.slice(1)) {
      expect(stamp).not.toBeNull();
      expect(stamp).not.toBe("2020-01-01 00:00:00");
    }
  });

  it("refuses a prefix past the end of the flow and leaves the marks alone", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });
    const before = stampsOf(chip.id);

    expect(() => run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 3 })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(stampsOf(chip.id)).toEqual(before);
  });

  /** The whole reason the mark is a column on the step rather than a cursor on the chip. */
  it("stays on the step it was put on when the flow is reordered", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const first = stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);
    stepOfType(designer, chip.id, "etch", 3);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    run(designer, { type: "move_block", stepId: first?.id, toPosition: 3 });

    const spine = mod.listChips(designer)[0].steps;
    expect(spine.map((step) => [step.position, step.stepType, step.done])).toEqual([
      [1, "cleaning", false],
      [2, "etch", false],
      [3, "chip_prep", true],
    ]);
  });

  it("is not copied onto a duplicate, because a copy is work nobody has done", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    run(designer, { type: "duplicate_step", stepId: step?.id });

    expect(mod.listChips(designer)[0].steps.map((step) => step.done)).toEqual([true, false]);
  });

  /**
   * Unlike every write that touches a step's parameters. A booking froze an
   * operator's minutes off those numbers and this writes none of them, so a
   * booked step is exactly a step whose designer will want to tick it off.
   */
  it("is allowed while a booking names a step in the prefix", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "ebeam_litho");
    const slot = Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
           VALUES (?, 'ebeam_litho', '2026-12-01', 120, 2)`,
        )
        .run(operator.userId).lastInsertRowid,
    );
    fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 40)")
      .run(step?.id, slot, designer.userId);

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    expect(completedAtOf(step?.id)).not.toBeNull();
  });
});

/**
 * Unit 137, 공정 최종 완료. The column is one value with two answers, so what is
 * pinned here is the pair: that it only goes on over a full spine, that it comes
 * back off by every route that can make the spine short again, and that nothing
 * about the flow under it changes either way.
 */
describe("closing a finished flow", () => {
  function fullFlow(designer: ActiveCaller, steps = 3) {
    const chip = newChip(designer);
    for (let position = 1; position <= steps; position += 1) {
      stepOfType(designer, chip.id, "cleaning", position);
    }
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: steps });
    return chip;
  }

  it("closes a flow whose every step carries a mark, and says when", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);

    const closed = run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true }).chip;

    expect(closed.completedAt).not.toBeNull();
    expect(readChipOf(designer, chip.id).completedAt).toBe(closed.completedAt);
    expect(mod.listChips(designer)[0].completedAt).toBe(closed.completedAt);
  });

  /** 척추를 끝까지 채우면 is the condition on the question, so it is the condition on the write. */
  it("refuses a flow with an unmarked step and leaves the chip open", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    expect(() => run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true })).toThrow(
      expect.objectContaining({ code: "flow_not_finished" }),
    );
    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  /** A chip with no steps has nothing to have finished, and the same clause refuses it. */
  it("refuses a flow with no steps at all", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);

    expect(() => run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true })).toThrow(
      expect.objectContaining({ code: "flow_not_finished" }),
    );
  });

  /**
   * The stamp is set by hand between the presses for the reason the frontier's
   * own case gives: datetime('now') has one-second resolution, so two presses in
   * the same second would agree whatever COALESCE did.
   */
  it("keeps the moment it was closed at on a second identical press", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });
    fixture.db.prepare("UPDATE chips SET completed_at = '2020-01-01 00:00:00' WHERE id = ?").run(chip.id);

    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    expect(readChipOf(designer, chip.id).completedAt).toBe("2020-01-01 00:00:00");
  });

  it("takes the closing back, leaving every step's mark where it was", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });
    const marks = stampsOf(chip.id);

    const reopened = run(designer, { type: "set_chip_completion", chipId: chip.id, completed: false }).chip;

    expect(reopened.completedAt).toBeNull();
    expect(stampsOf(chip.id)).toEqual(marks);
    expect(marks.filter((mark) => mark !== null)).toHaveLength(3);
  });

  /** Both directions state an end state, so neither depends on what the last press did. */
  it("takes a reopen of a flow that was never closed", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);

    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: false });

    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  it("reopens the flow when the frontier is pulled back off the end", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  /** A press that fills the spine again is not the designer closing it again. */
  it("stays open after the frontier is pushed back to the end", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 3 });

    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  /** A re-press of the same full frontier changes nothing, so it must not reopen one either. */
  it("stays closed when the frontier is written to the end it is already at", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 3 });

    expect(readChipOf(designer, chip.id).completedAt).not.toBeNull();
  });

  it("reopens the flow when a step is added to it", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    stepOfType(designer, chip.id, "etch", 4);

    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  it("reopens the flow when a step of it is duplicated", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    const steps = readStepsOf(designer, chip.id);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    run(designer, { type: "duplicate_step", stepId: steps[0].id });

    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  /**
   * A reorder and a delete cannot leave an unmarked step behind on a flow whose
   * every step was marked, so neither touches the stamp. The one that would have
   * been wrong to clear is the reorder: a designer rearranging a finished flow's
   * record has not unfinished it.
   */
  it("stays closed through a reorder and through a delete", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    const steps = readStepsOf(designer, chip.id);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    run(designer, { type: "move_block", stepId: steps[0].id, toPosition: 3 });
    expect(readChipOf(designer, chip.id).completedAt).not.toBeNull();

    run(designer, deleteStepWire(steps[1].id));
    expect(readChipOf(designer, chip.id).completedAt).not.toBeNull();
  });

  /** 편집을 막지 마라. The closing is a record and not a lock, so a step still saves. */
  it("leaves a closed flow's steps editable", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    const steps = readStepsOf(designer, chip.id);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    run(designer, {
      type: "set_step",
      stepId: steps[0].id,
      plannedParams: {},
      plannedMaterials: {},
      note: "끝난 뒤에 적은 메모",
    });

    expect(readStepsOf(designer, chip.id)[0].note).toBe("끝난 뒤에 적은 메모");
    expect(readChipOf(designer, chip.id).completedAt).not.toBeNull();
  });

  it("is not carried onto a copy of the flow", () => {
    const designer = insertPerson("designer_one");
    const chip = fullFlow(designer);
    run(designer, { type: "set_chip_completion", chipId: chip.id, completed: true });

    const copy = run(designer, { type: "duplicate_chip", chipId: chip.id, name: "복제한 플로우", layoutId: null }).chip;

    expect(copy.completedAt).toBeNull();
    expect(readChipOf(designer, chip.id).completedAt).not.toBeNull();
  });

  it("refuses a chip somebody else owns, in both directions", () => {
    const designer = insertPerson("designer_one");
    const stranger = insertPerson("designer_two");
    const chip = fullFlow(designer);

    for (const completed of [true, false]) {
      expect(() => run(stranger, { type: "set_chip_completion", chipId: chip.id, completed })).toThrow(
        expect.objectContaining({ code: "not_found" }),
      );
    }
    expect(readChipOf(designer, chip.id).completedAt).toBeNull();
  });

  it("opens a new chip with nothing closed", () => {
    const designer = insertPerson("designer_one");

    expect(newChip(designer).completedAt).toBeNull();
  });
});

describe("renaming a chip", () => {
  it("changes the name and leaves the flow under it alone", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    run(designer, { type: "add_step", chipId: chip.id, stepType: "cleaning", atPosition: 1 });

    const renamed = run(designer, { type: "rename_chip", chipId: chip.id, name: "  run A4  " }).chip;

    expect(renamed.name).toBe("run A4");
    expect(mod.listChips(designer).map((row) => row.name)).toEqual(["run A4"]);
    expect(mod.readChipFlow(designer, chip.id).steps).toHaveLength(1);
  });

  it("answers not_found on somebody else's chip, and writes nothing to it", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const chip = newChip(designer, "run A3");

    expect(() => run(other, { type: "rename_chip", chipId: chip.id, name: "mine now" })).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(mod.listChips(designer).map((row) => row.name)).toEqual(["run A3"]);
  });

  it("refuses a name that is nothing once trimmed, before any chip is read", () => {
    expect(mod.flowCommandSchema.safeParse({ type: "rename_chip", chipId: 1, name: "   " }).success).toBe(false);
  });
});

/**
 * The nineteen-step evidence. Three rows are not enough to catch a parking
 * offset that is too small or a sweep that collides with a row it has not
 * reached, so every case here runs against a flow of nineteen.
 */
describe("a nineteen step flow", () => {
  it("is built one step at a time and comes out 1..19", () => {
    const designer = insertPerson("designer_one");
    const { chipId } = nineteenStepFlow(designer);

    expect(positionsOf(chipId)).toEqual(contiguous(19));
    expect(mod.readChipFlow(designer, chipId).steps.map((step) => step.stepType)).toEqual([...NINETEEN_TYPES]);
  });

  it("keeps 1..19 after the first step is moved to last", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, { type: "move_block", stepId: ids[0], toPosition: 19 });

    expect(positionsOf(chipId)).toEqual(contiguous(19));
    expect(idOrderOf(chipId)).toEqual([...ids.slice(1), ids[0]]);
  });

  it("keeps 1..19 after the last step is moved to first", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, { type: "move_block", stepId: ids[18], toPosition: 1 });

    expect(positionsOf(chipId)).toEqual(contiguous(19));
    expect(idOrderOf(chipId)).toEqual([ids[18], ...ids.slice(0, 18)]);
  });

  it("keeps 1..19 after a middle step is moved to another middle position", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, { type: "move_block", stepId: ids[4], toPosition: 12 });

    expect(positionsOf(chipId)).toEqual(contiguous(19));
    expect(idOrderOf(chipId)).toEqual([
      ...ids.slice(0, 4),
      ...ids.slice(5, 12),
      ids[4],
      ...ids.slice(12),
    ]);
  });

  it("keeps 1..19 after a backwards move, which is the direction the naive sweep breaks on", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, { type: "move_block", stepId: ids[15], toPosition: 3 });

    expect(positionsOf(chipId)).toEqual(contiguous(19));
    expect(idOrderOf(chipId)).toEqual([
      ...ids.slice(0, 2),
      ids[15],
      ...ids.slice(2, 15),
      ...ids.slice(16),
    ]);
  });

  it("comes out 1..20 after a step is inserted in the middle", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    const added = run(designer, { type: "add_step", chipId, stepType: "cmp", atPosition: 8 }).step;

    expect(positionsOf(chipId)).toEqual(contiguous(20));
    expect(added?.position).toBe(8);
    expect(idOrderOf(chipId)).toEqual([...ids.slice(0, 7), added?.id, ...ids.slice(7)]);
  });

  it("comes out 1..20 after a middle step is duplicated, with the copy right after it", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);
    run(designer, {
      type: "set_step",
      plannedMaterials: {},
      stepId: ids[4],
      plannedParams: { durationS: 170 },
      note: "rib etch, 110 nm",
    });

    const copy = run(designer, { type: "duplicate_step", stepId: ids[4] }).step;

    expect(positionsOf(chipId)).toEqual(contiguous(20));
    expect(copy?.position).toBe(6);
    expect(idOrderOf(chipId)).toEqual([...ids.slice(0, 5), copy?.id, ...ids.slice(5)]);
    expect(copy?.plannedParams).toEqual({ durationS: 170 });
    expect(copy?.note).toBe("rib etch, 110 nm");
  });

  it("comes out 1..18 after a middle step is deleted, with no gap where it was", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, deleteStepWire(ids[9]));

    expect(positionsOf(chipId)).toEqual(contiguous(18));
    expect(idOrderOf(chipId)).toEqual([...ids.slice(0, 9), ...ids.slice(10)]);
  });

  it("comes out 1..19 again after the four orderings run one after another", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    run(designer, { type: "move_block", stepId: ids[0], toPosition: 19 });
    run(designer, { type: "add_step", chipId, stepType: "cmp", atPosition: 10 });
    run(designer, { type: "duplicate_step", stepId: ids[7] });
    run(designer, deleteStepWire(ids[3]));
    run(designer, deleteStepWire(ids[11]));

    expect(positionsOf(chipId)).toEqual(contiguous(19));
  });

  it("empties to nothing and leaves no parked position behind", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);

    for (const id of ids) run(designer, deleteStepWire(id));

    expect(positionsOf(chipId)).toEqual([]);
  });

  /**
   * The column exists to say that planned is not actual, so a flow that has only
   * been planned has to read back null on every step of it.
   */
  it("has a null actual on every step, because nothing has run", () => {
    const designer = insertPerson("designer_one");
    const { chipId, ids } = nineteenStepFlow(designer);
    run(designer, { type: "set_step", plannedMaterials: {}, stepId: ids[4], plannedParams: { durationS: 170 }, note: null });

    expect(mod.readChipFlow(designer, chipId).steps.map((step) => step.actualParams)).toEqual(
      Array.from({ length: 19 }, () => null),
    );
    expect(
      fixture.db
        .prepare("SELECT COUNT(*) AS n FROM flow_steps WHERE chip_id = ? AND actual_params IS NOT NULL")
        .get(chipId),
    ).toEqual({ n: 0 });
  });
});

describe("a step's parameters", () => {
  it("start empty, because a flow is laid out before it is costed", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);

    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 }).step;

    expect(step?.plannedParams).toEqual({});
    expect(step?.note).toBeNull();
  });

  it("take a partial fill and read back exactly what was stored", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 }).step;

    run(designer, { type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams: { durationS: 170 }, note: "  rib  " });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedParams).toEqual({ durationS: 170 });
    expect(stored.note).toBe("rib");
  });

  /**
   * Each coat with its own bake and its own target, which is the whole of what
   * the stage list bought: 여러 번 도포하는데 소프트 베이크 온도가 1개만 대응되는
   * 이상한 형태임. Read back through the row, so the figures survive both
   * schemas rather than only the write guard.
   */
  it("carry the coats of one coating step, each with its own bake, in order", () => {
    const designer = insertPerson("designer_one");
    const prime = addOption("resist", "prime-one");
    const resist = addOption("resist", "film-one");
    const chip = newChip(designer);
    const step = run(designer, {
      type: "add_step",
      chipId: chip.id,
      stepType: "resist_coating",
      atPosition: 1,
    }).step;

    const stages = [
      { resist: { kind: "listed", optionId: prime }, rpm: 3000, softBakeC: 150, softBakeS: 60 },
      {
        resist: { kind: "listed", optionId: resist },
        rpm: 5000,
        accelRpmPerS: 2000,
        softBakeC: 180,
        softBakeS: 90,
        thicknessNm: 300,
      },
    ];
    run(designer, {
      type: "set_step",
      plannedMaterials: {},
      stepId: step?.id,
      plannedParams: { stages },
      note: null,
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    // THE TWO PRE-TREATMENT ANSWERS COME BACK ANSWERED, which is not this test's
    // subject and is asserted so a reader does not take it for a stray write.
    // 기본은 "아니오": `STORED_STEP_PARAMS.resist_coating` catches both for a row
    // that says nothing, exactly as the photolitho's own PEB is caught.
    expect(stored.plannedParams).toEqual({
      stages,
      dehydrationBake: "no",
      rfAshing: "no",
    });
  });

  /**
   * Refused at the boundary and nothing stored, which is what makes the refusal
   * safe rather than merely visible. The row is read back after each one.
   */
  it("are refused and leave the row untouched when they do not fit the step type", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 }).step;
    run(designer, { type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams: { durationS: 170 }, note: "kept" });

    const refused = [
      { durationS: 999_999 },
      { durationS: "a while" },
      { doseUcCm2: 240 },
      { durationS: 170, spinRpm: 3000 },
      { durationS: -5 },
    ];
    for (const plannedParams of refused) {
      expect(() => run(designer, { type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams, note: null })).toThrow(
        expect.objectContaining({ code: "invalid_input" }),
      );
      expect(
        fixture.db.prepare("SELECT planned_params, note FROM flow_steps WHERE id = ?").get(step?.id),
      ).toEqual({ planned_params: '{"durationS":170}', note: "kept" });
    }
  });

  it("refuse a parameter object that is not an object at all, before any dispatch", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 }).step;

    for (const plannedParams of [[], "durationS=170", 170, null]) {
      expect(() =>
        mod.flowCommandSchema.parse({ type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams, note: null }),
      ).toThrow();
    }
  });

  it("replace the whole object rather than merging, so a field can be cleared", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    // A chip prep rather than an etch, which from unit E records its time and
    // nothing else: clearing a field needs a type with a second one to clear.
    // It stood on a polish until a polish became a sequence, and a polish's
    // figures now live inside a stage whose two materials are both required, so
    // the smallest storable polish is no longer two loose numbers.
    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "chip_prep", atPosition: 1 }).step;
    run(designer, {
      type: "set_step",
      plannedMaterials: {},
      stepId: step?.id,
      plannedParams: { chipWidthMm: 10, chipHeightMm: 8 },
      note: null,
    });

    run(designer, { type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams: { chipWidthMm: 10 }, note: null });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({ chipWidthMm: 10 });
  });
});

/**
 * The unit U3 left open. An admin adds a chemistry and a designer could see it
 * listed, but nothing could put it in a flow.
 *
 * Every case goes through flowCommandSchema and runFlowCommand, which is what
 * app/api/beta/flows/route.ts does, and reads the row back off disk. The one
 * rule being exercised is readStepMaterials: every key is a catalog this step
 * type draws on, and every value is an option a designer may pick right now.
 */
describe("a step's materials", () => {
  it("take the chemistry a designer picked and read it back", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedMaterials).toEqual(asChoices({
      cleaning_recipe: recipe,
    }));
  });

  /**
   * The same reasoning that made planned_params a partial. A designer lays the
   * steps down and fills them in, so a step with no chemistry is a step and not
   * a half-filled form.
   */
  it("are legal empty, and read back as a step naming nothing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: {},
      note: null,
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedMaterials).toEqual({});
    expect(materialsOf(step?.id)).toBe("{}");
  });

  it("refuse a catalog the step type does not draw on, and leave the row untouched", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const recipe = addOption("cleaning_recipe", "acetone");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: "kept",
    });

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: asChoices({ resist }),
        note: "overwritten",
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe(JSON.stringify(asChoices({ cleaning_recipe: recipe })));
    expect(mod.readChipFlow(designer, chip.id).steps[0].note).toBe("kept");
  });

  it("refuse an option id that belongs to another catalog, and leave the row untouched", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: asChoices({ cleaning_recipe: resist }),
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });

  /**
   * One rule, so this is the same refusal the wrong-catalog case gets. It is
   * here as its own case because it is a different thing to a person: the lab
   * stopped offering it, and a step may not start naming it now.
   */
  it("refuse an option the lab stopped offering, on a step that does not already name it", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const recipe = addOption("cleaning_recipe", "piranha");
    takeOffList(admin, recipe, "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: asChoices({ cleaning_recipe: recipe }),
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });

  /**
   * Measured against the rule as first written, which refused this: a designer
   * changing the seconds on a step that already names a retired chemistry was
   * told 400 and could only get past it by dropping the chemistry out of the
   * record. Keeping what you already have is what retiring instead of deleting
   * is for.
   */
  it("stay savable on a step that already names an option the lab stopped offering", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });
    takeOffList(admin, recipe, "piranha");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: "longer",
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedParams).toEqual({});
    expect(stored.note).toBe("longer");
    expect(stored.plannedMaterials).toEqual(asChoices({ cleaning_recipe: recipe }));
  });

  /**
   * THE SAVE ASKS WHETHER THE ENTRY IS OFFERED AND NEVER WHAT IT IS, which is
   * what makes narrowing a box safe over a catalog the lab is already using.
   *
   * 전자빔 레지스트로 설정된 레지스트들만 전자빔 공정에 뜨도록 함 narrows what a
   * lithography step's box OFFERS. A manager ticking the other exposure on an
   * entry a flow already names must not take the resist off that flow, so the
   * step stays savable and reads back naming the same resist. The designer's
   * half is MaterialPicker's kept value; this is the server's.
   *
   * An invented resist. The lab's own stock list is not a fixture.
   */
  it("stay savable on a photolithography step naming a resist the manager ticked for an e-beam", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "beam only resist", { coatClass: "resist", ebeamResist: true });
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "photolitho");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ resist }),
      note: null,
    });

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { exposureMjCm2: 120 },
      plannedMaterials: asChoices({ resist }),
      note: "unchanged resist",
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedMaterials).toEqual(asChoices({ resist }));
    expect(stored.note).toBe("unchanged resist");
  });

  /** Keeping what this step already names is not a licence to name it on the step beside it. */
  it("cannot be moved to another step once the lab stopped offering them", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const first = stepOfType(designer, chip.id, "cleaning", 1);
    const second = stepOfType(designer, chip.id, "cleaning", 2);
    run(designer, {
      type: "set_step",
      stepId: first?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });
    takeOffList(admin, recipe, "piranha");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: second?.id,
        plannedParams: {},
        plannedMaterials: asChoices({ cleaning_recipe: recipe }),
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(second?.id)).toBe("{}");
  });

  it("refuse a value that is not an option id at all", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    for (const plannedMaterials of [
      { cleaning_recipe: 0 },
      { cleaning_recipe: -3 },
      { cleaning_recipe: 1.5 },
      { cleaning_recipe: "piranha" },
      { cleaning_recipe: null },
      { cleaning_recipe: 987_654 },
    ]) {
      expect(() =>
        run(designer, {
          type: "set_step",
          stepId: step?.id,
          plannedParams: {},
          plannedMaterials,
          note: null,
        }),
      ).toThrow(expect.objectContaining({ code: "invalid_input" }));
      expect(materialsOf(step?.id)).toBe("{}");
    }
  });

  /**
   * The owner's call on unit 43. 모든 선택 항목에 "기타(직접입력)" 옵션이
   * 있어야 한다, so a material nobody published can still be named, and the
   * stored answer is one of the two things and never both.
   */
  it("take a name the designer typed, for a material nobody published", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: { cleaning_recipe: { kind: "typed", text: "  아세톤:IPA 1:1  " } },
      note: null,
    });

    expect(materialsOf(step?.id)).toBe(
      JSON.stringify({ cleaning_recipe: { kind: "typed", text: "아세톤:IPA 1:1" } }),
    );
    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedMaterials).toEqual({
      cleaning_recipe: { kind: "typed", text: "아세톤:IPA 1:1" },
    });
  });

  it("refuse an answer carrying both an id and a typed name, which is the state the owner ruled out", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: {
          cleaning_recipe: { kind: "listed", optionId: recipe, text: "피라냐" },
        },
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });

  it("refuse a typed name that is blank or longer than the box, and leave the row untouched", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    for (const text of ["", "   ", "x".repeat(81)]) {
      expect(() =>
        run(designer, {
          type: "set_step",
          stepId: step?.id,
          plannedParams: {},
          plannedMaterials: { cleaning_recipe: { kind: "typed", text } },
          note: null,
        }),
      ).toThrow(expect.objectContaining({ code: "invalid_input" }));
      expect(materialsOf(step?.id)).toBe("{}");
    }
  });

  it("refuse a typed name filed under a catalog the step type does not draw on", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: { resist: { kind: "typed", text: "AZ5214E" } },
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });

  it("refuse a bare id on the wire, because an id is no longer the whole answer", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: { cleaning_recipe: recipe },
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });

  /**
   * The owner's second call. Liftoff folded into metal deposition, so a
   * deposition names the solvent that lifts it off, and this lab's liftoff uses
   * the same solvents its cleaning steps draw on rather than a dedicated
   * stripper. The metal itself is inside the stages, because one pump-down can
   * put down several, so the materials map holds the solvent alone.
   */
  it("hold the solvent that lifts a deposition off, with the metals in its stages", () => {
    const designer = insertPerson("designer_one");
    const metal = addOption("metal", "au");
    const solvent = addOption("cleaning_chemistry", "nmp");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {
        kind: "liftoff",
        method: "ebeam",
        stages: [{ metal: { kind: "listed", optionId: metal }, thicknessNm: 120, rateAPerS: 2 }],
      },
      plannedMaterials: asChoices({ cleaning_chemistry: solvent }),
      note: null,
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedMaterials).toEqual(asChoices({ cleaning_chemistry: solvent }));
    expect(stored.plannedParams).toEqual({
      kind: "liftoff",
      method: "ebeam",
      stages: [{ metal: { kind: "listed", optionId: metal }, thicknessNm: 120, rateAPerS: 2 }],
    });
  });

  /**
   * A clean's solutions, which live inside its stages rather than in its
   * materials map, so readStepMaterials never sees one.
   *
   * The rule is the same rule: every answer has to be an option a designer may
   * pick right now, or one this step already names. Without the guard the
   * parameter schema proved a stage's solution was a positive integer and
   * nothing about whether it named a row, which would let a caller store a
   * resist's id as a cleaning solution and so make that resist undeletable.
   * That is the exact hole the layer guard was written to close, one parameter
   * over.
   */
  it("hold one solution per cleaning stage, in the step's own parameters", () => {
    const designer = insertPerson("designer_one");
    const piranha = addOption("cleaning_chemistry", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {
        stages: [
          { cleaning_chemistry: { kind: "listed", optionId: piranha }, temperatureC: 90, durationMin: 10 },
          { cleaning_chemistry: { kind: "typed", text: "DI 린스" }, durationMin: 3, ultrasonic: true },
        ],
      },
      plannedMaterials: {},
      note: null,
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedParams).toEqual({
      stages: [
        { cleaning_chemistry: { kind: "listed", optionId: piranha }, temperatureC: 90, durationMin: 10 },
        { cleaning_chemistry: { kind: "typed", text: "DI 린스" }, durationMin: 3, ultrasonic: true },
      ],
    });
    // The id is a use of that option, so a delete archives the row rather than
    // erasing it, which is what keeps the step readable afterwards.
    expect(mod.namedMaterials([stored]).get(piranha)?.label).toBe("piranha");
  });

  it("refuse a stage naming an id from another catalog, and leave the row untouched", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: { stages: [{ cleaning_chemistry: { kind: "listed", optionId: resist } }] },
        plannedMaterials: {},
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(paramsOf(step?.id)).toBe("{}");
  });

  it("check an etch step's target film like a stage's material: a film is kept and named, a resist is refused", () => {
    const designer = insertPerson("designer_one");
    const sin = addOption("film", "SiN");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "etch");
    const save = (targetFilm: unknown) =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: { durationS: 60, targetFilm },
        plannedMaterials: {},
        note: null,
      });

    expect(() => save({ kind: "listed", optionId: resist })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(() => save({ kind: "listed", optionId: 9999 })).toThrow(expect.objectContaining({ code: "invalid_input" }));
    save({ kind: "listed", optionId: sin });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedParams).toEqual({ durationS: 60, targetFilm: { kind: "listed", optionId: sin } });
    expect(mod.namedMaterials([stored]).get(sin)?.label).toBe("SiN");
  });

  it("refuse a stage naming an option the lab stopped offering, on a step that does not already name it", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const piranha = addOption("cleaning_chemistry", "piranha");
    takeOffList(admin, piranha, "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: { stages: [{ cleaning_chemistry: { kind: "listed", optionId: piranha } }] },
        plannedMaterials: {},
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(paramsOf(step?.id)).toBe("{}");
  });

  /**
   * Retire-never-delete read from the step's end. A designer changing one
   * stage's time on last year's clean must not be refused because the lab
   * withdrew the bottle since, which is the measured defect the materials map's
   * own version of this test records.
   */
  it("stay savable on a step whose stage already names an option the lab stopped offering", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const piranha = addOption("cleaning_chemistry", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {
        stages: [{ cleaning_chemistry: { kind: "listed", optionId: piranha }, durationMin: 10 }],
      },
      plannedMaterials: {},
      note: null,
    });
    takeOffList(admin, piranha, "piranha");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {
        stages: [{ cleaning_chemistry: { kind: "listed", optionId: piranha }, durationMin: 15 }],
      },
      plannedMaterials: {},
      note: "longer",
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      stages: [{ cleaning_chemistry: { kind: "listed", optionId: piranha }, durationMin: 15 }],
    });
  });

  /**
   * 스핀코팅처럼 한 번에 여러 금속을 증착하는 옵션. A Ti adhesion layer under a
   * thick Au is one deposition and two stages, and each carries its OWN rate,
   * which is the defect the stage list fixed: 여러 번 증착하는데 증착 속도 1개만
   * 대응되는 이상한 형태임.
   */
  it("hold several metals in one deposition, bottom to top, each with its own rate", () => {
    const designer = insertPerson("designer_one");
    const under = addOption("metal", "ti");
    const over = addOption("metal", "au");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {
        kind: "plain",
        method: "ebeam",
        stages: [
          { metal: { kind: "listed", optionId: under }, thicknessNm: 10, rateAPerS: 0.5 },
          { metal: { kind: "typed", text: "Au/Pd 80:20" }, thicknessNm: 100, rateAPerS: 5 },
        ],
      },
      plannedMaterials: {},
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      kind: "plain",
      method: "ebeam",
      stages: [
        { metal: { kind: "listed", optionId: under }, thicknessNm: 10, rateAPerS: 0.5 },
        { metal: { kind: "typed", text: "Au/Pd 80:20" }, thicknessNm: 100, rateAPerS: 5 },
      ],
    });
    expect(over).toBeGreaterThan(0);
  });

  it("refuse a deposition with no metal in a stage, and an answer that is not one of the two", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    for (const plannedParams of [
      { stages: [{ thicknessNm: 10 }] },
      { stages: [] },
      { kind: "sputtered" },
      { method: "thermal" },
    ]) {
      expect(() =>
        run(designer, {
          type: "set_step",
          stepId: step?.id,
          plannedParams,
          plannedMaterials: {},
          note: null,
        }),
      ).toThrow(expect.objectContaining({ code: "invalid_input" }));
      expect(paramsOf(step?.id)).toBe("{}");
    }
  });

  /**
   * The half a reviewer found. The parameter schema proves a stage's metal is a
   * positive integer and nothing about whether it names a row, so without the
   * second guard a caller could store a resist's id as a metal and
   * countOptionReferences would then count it, making that resist undeletable
   * by anybody. It was found on the per-layer metal this stage list replaces,
   * and the stage walk is the one guard now.
   */
  it("refuse a stage naming an id out of another catalog, or none at all", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    for (const optionId of [resist, 987_654]) {
      expect(() =>
        run(designer, {
          type: "set_step",
          stepId: step?.id,
          plannedParams: { stages: [{ metal: { kind: "listed", optionId }, thicknessNm: 10 }] },
          plannedMaterials: {},
          note: null,
        }),
      ).toThrow(expect.objectContaining({ code: "invalid_input" }));
      expect(paramsOf(step?.id)).toBe("{}");
    }
  });

  it("keep a stage savable once the lab stops offering the metal it names", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const metal = addOption("metal", "cr");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");
    const stages = [{ metal: { kind: "listed", optionId: metal }, thicknessNm: 5 }];
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { stages },
      plannedMaterials: {},
      note: null,
    });
    takeOffList(admin, metal, "cr");

    const faster = [{ ...stages[0], rateAPerS: 2 }];
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { stages: faster, method: "ebeam" },
      plannedMaterials: {},
      note: "더 두껍게",
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      stages: faster,
      method: "ebeam",
    });
  });

  it("refuse a withdrawn metal a stage did not already name", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const metal = addOption("metal", "cr");
    takeOffList(admin, metal, "cr");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: { stages: [{ metal: { kind: "listed", optionId: metal } }] },
        plannedMaterials: {},
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(paramsOf(step?.id)).toBe("{}");
  });

  it("take a typed metal in a stage, which is checked against no list", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { stages: [{ metal: { kind: "typed", text: "  Au/Pd 80:20  " } }] },
      plannedMaterials: {},
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      stages: [{ metal: { kind: "typed", text: "Au/Pd 80:20" } }],
    });
  });

  it("name every metal a deposition's stages hold, so a withdrawn one still reads", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("manager_one") as unknown as AdminCaller;
    const metal = addOption("metal", "cr");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "metal_deposition");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { stages: [{ metal: { kind: "listed", optionId: metal }, thicknessNm: 5 }] },
      plannedMaterials: {},
      note: null,
    });
    takeOffList(admin, metal, "cr");

    const named = mod.namedMaterials(mod.readChipFlow(designer, chip.id).steps);

    expect(named.get(metal)?.label).toBe("cr");
    expect(named.get(metal)?.retiredAt).not.toBeNull();
  });

  it("replace the whole map rather than merging, so a material can be cleared", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const developer = addOption("developer", "zedn50");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "ebeam_litho");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ resist, developer }),
      note: null,
    });

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ resist }),
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedMaterials).toEqual(asChoices({ resist }));
  });

  it("come along when a step is duplicated, because the copy is a second one like the first", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });

    run(designer, { type: "duplicate_step", stepId: step?.id });

    expect(mod.readChipFlow(designer, chip.id).steps.map((one) => one.plannedMaterials)).toEqual([
      asChoices({ cleaning_recipe: recipe }),
      asChoices({ cleaning_recipe: recipe }),
    ]);
  });
});

/**
 * The other half of retire-never-delete, from the reader's end. The catalog may
 * stop offering something; a step that already named it may not stop saying so.
 */
/**
 * The owner's first call, 2026-11-18. The registry names `resist` twice because
 * the dose that works is a property of the resist being exposed, so a flow can
 * coat one and expose another. That is a default, not a rule: nothing here may
 * refuse the mismatch, and every case below checks that the designer's own
 * answer wins.
 */
describe("the resist an exposure step starts with", () => {
  /**
   * A coat of one film, named inside its one stage.
   *
   * THE RESIST MOVED INTO THE STAGE, which is what this helper records: a coat
   * names one per stage and its materials map names none, so every case below
   * that used to write `plannedMaterials` now writes a stage and the inheritance
   * is read back out of the parameters.
   */
  function coatWith(caller: ActiveCaller, chipId: number, resist: CatalogOptionId | null, atPosition: number) {
    return coatStages(
      caller,
      chipId,
      atPosition,
      resist === null ? [] : [{ resist: { kind: "listed", optionId: resist } }],
    );
  }

  /** A coat of several films, bottom to top, exactly as given. */
  function coatStages(
    caller: ActiveCaller,
    chipId: number,
    atPosition: number,
    stages: readonly Record<string, unknown>[],
  ) {
    const step = stepOfType(caller, chipId, "resist_coating", atPosition);
    run(caller, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: stages.length === 0 ? {} : { stages },
      plannedMaterials: {},
      note: null,
    });
    return step;
  }

  it("is the nearest preceding coating step's resist", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    const expose = stepOfType(designer, chip.id, "ebeam_litho", 2);

    expect(expose?.plannedMaterials).toEqual(asChoices({ resist }));
    expect(mod.readChipFlow(designer, chip.id).steps[1].plannedMaterials).toEqual(asChoices({ resist }));
  });

  /** Keyed on the registry rather than a step type name, so the photo exposure gets it for the same reason. */
  it("is inherited by the photo exposure too, because it exposes a resist somebody spun", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "az5214e");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    expect(stepOfType(designer, chip.id, "photolitho", 2)?.plannedMaterials).toEqual(asChoices({ resist }));
  });

  it("is the nearest one, not the first, when a flow coats twice", () => {
    const designer = insertPerson("designer_one");
    const first = addOption("resist", "zep520a");
    const second = addOption("resist", "ma-n2403");
    const chip = newChip(designer);
    coatWith(designer, chip.id, first, 1);
    coatWith(designer, chip.id, second, 2);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 3)?.plannedMaterials).toEqual(asChoices({ resist: second }));
  });

  it("is nothing when the nearest preceding coating names no resist yet", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);
    coatWith(designer, chip.id, null, 2);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 3)?.plannedMaterials).toEqual({});
  });

  it("is nothing when the coating comes after, because a flow is read forwards", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 1)?.plannedMaterials).toEqual({});
  });

  /** A coating step spins what somebody chose for it, so it inherits from nothing. */
  it("is nothing for another coating step", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    expect(stepOfType(designer, chip.id, "resist_coating", 2)?.plannedMaterials).toEqual({});
  });

  it("is nothing for a step that names no resist at all", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    expect(
      stepOfType(designer, chip.id, "dicing", 2)?.plannedMaterials,
    ).toEqual({});
  });

  /**
   * THE ETCH INHERITS IT TOO, AND IT USED TO BE THIS BLOCK'S EXAMPLE OF A STEP
   * THAT DOES NOT. 여기에서 레지스트와 레지스트 두께를 입력함: an etch names the
   * resist masking it now, so the rule keyed on `catalogsOf(stepType)` reaches
   * it with no code of its own. That is the point of keying it on the registry
   * rather than on a list of step type names, and this is the first type to
   * arrive since.
   *
   * It is still a default and not a rule, which is what the block's own header
   * says: an etch may be masked by something other than the last thing coated,
   * and the designer changes the box.
   */
  it("is inherited by an etch too, because an etch is masked by a resist somebody spun", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);

    expect(stepOfType(designer, chip.id, "etch", 2)?.plannedMaterials).toEqual(
      asChoices({ resist }),
    );
  });

  /**
   * A resist the coating's designer typed is inherited as typed. Nothing
   * published it, so there is no list for it to have fallen off, and the
   * exposure is being run on whatever that coating actually put down.
   */
  it("is inherited as the typed name when the coating names one nobody published", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    coatStages(designer, chip.id, 1, [{ resist: { kind: "typed", text: "AZ5214E" } }]);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 2)?.plannedMaterials).toEqual({
      resist: { kind: "typed", text: "AZ5214E" },
    });
  });

  /**
   * THE TOPMOST FILM, because that is the one the exposure is written into. A
   * coat that primes and then spins a resist is the ordinary two-stage step, and
   * the exposure is of the resist rather than of the prime.
   */
  it("is the last stage's resist when one coating step spins two films", () => {
    const designer = insertPerson("designer_one");
    const under = addOption("resist", "film-under");
    const over = addOption("resist", "film-over");
    const chip = newChip(designer);
    coatStages(designer, chip.id, 1, [
      { resist: { kind: "listed", optionId: under } },
      { resist: { kind: "listed", optionId: over } },
    ]);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 2)?.plannedMaterials).toEqual(
      asChoices({ resist: over }),
    );
  });

  /**
   * 기타 보호제 IS STEPPED OVER, which is the one thing this walk reads a catalog
   * row for. A conductive top coat over the resist is the top film and is not
   * what the exposure writes into: 실제 패턴이 현상되지 않으므로. Inheriting it
   * would start the step naming a material it is not exposing.
   */
  it("steps over a protectant spun on top of the resist", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "film-two");
    const topCoat = addOption("resist", "top-coat", { coatClass: "protectant" });
    const chip = newChip(designer);
    coatStages(designer, chip.id, 1, [
      { resist: { kind: "listed", optionId: resist } },
      { resist: { kind: "listed", optionId: topCoat } },
    ]);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 2)?.plannedMaterials).toEqual(
      asChoices({ resist }),
    );
  });

  /** A coat of nothing but a prime leaves nothing to inherit, rather than reaching past it. */
  it("is nothing when every stage of the nearest coating is a protectant", () => {
    const designer = insertPerson("designer_one");
    const prime = addOption("resist", "prime-two", { coatClass: "protectant" });
    const chip = newChip(designer);
    coatStages(designer, chip.id, 1, [{ resist: { kind: "listed", optionId: prime } }]);

    expect(stepOfType(designer, chip.id, "ebeam_litho", 2)?.plannedMaterials).toEqual({});
  });

  /**
   * The whole of the owner's call in one case. A default that cannot be
   * overridden is a rule, and a flow that may not coat one resist and expose
   * another needs cross-step validation, which is the rules engine this unit
   * declined. So the step arrives with the coating's resist, the designer's own
   * answer replaces it, and the disagreement stands on disk.
   */
  it("is replaced by whatever the designer picks instead, and the disagreement stands", () => {
    const designer = insertPerson("designer_one");
    const coated = addOption("resist", "zep520a");
    const exposed = addOption("resist", "csar62");
    const chip = newChip(designer);
    coatWith(designer, chip.id, coated, 1);
    const expose = stepOfType(designer, chip.id, "ebeam_litho", 2);
    expect(expose?.plannedMaterials).toEqual(asChoices({ resist: coated }));

    run(designer, {
      type: "set_step",
      stepId: expose?.id,
      plannedParams: { exposures: [{ doseUcCm2: 240 }], beamCurrentNa: 1 },
      plannedMaterials: asChoices({ resist: exposed }),
      note: null,
    });

    const steps = mod.readChipFlow(designer, chip.id).steps;
    // The coat's own answer is in its stage, where the coat keeps it. Its
    // materials map is empty now, which is what makes the disagreement below
    // readable as two different facts rather than one key written twice.
    expect(steps[0].plannedParams).toEqual({
      stages: [{ resist: { kind: "listed", optionId: coated } }],
      dehydrationBake: "no",
      rfAshing: "no",
    });
    expect(steps[0].plannedMaterials).toEqual({});
    expect(steps[1].plannedMaterials).toEqual(asChoices({ resist: exposed }));
  });

  it("is not inherited once the lab stops offering it, because a default nobody can save is worse than none", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    coatWith(designer, chip.id, resist, 1);
    takeOffList(admin, resist, "zep520a");

    expect(stepOfType(designer, chip.id, "ebeam_litho", 2)?.plannedMaterials).toEqual({});
  });

  /** A default at creation, so reordering a flow afterwards is not a second chance to apply it. */
  it("is not applied again when a step is moved behind a coating step", () => {
    const designer = insertPerson("designer_one");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const expose = stepOfType(designer, chip.id, "ebeam_litho", 1);
    coatWith(designer, chip.id, resist, 2);

    run(designer, { type: "move_block", stepId: expose?.id, toPosition: 2 });

    expect(mod.readChipFlow(designer, chip.id).steps[1].plannedMaterials).toEqual({});
  });
});

/**
 * Unit 154 and 0046. The substrate stopped being a parameter of one step and
 * became a fact about the chip, so what these cases are about is the seam: the
 * chip holds the answer, the prep step holds a copy, and no route creates a prep
 * step without one.
 */
describe("the substrate a chip is made of", () => {
  /** The column as stored, which is what proves the answer landed on the chip rather than only on a step. */
  function substrateOf(chipId: number): unknown {
    const row = fixture.db.prepare("SELECT substrate FROM chips WHERE id = ?").get(chipId) as {
      substrate: string | null;
    };
    return row.substrate === null ? null : JSON.parse(row.substrate);
  }

  it("is stored on the chip by create_chip, before any step exists", () => {
    const designer = insertPerson("designer_one");
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });

    expect(substrateOf(chip.id)).toEqual({ kind: "listed", optionId: substrate });
    expect(mod.readChipFlow(designer, chip.id).steps).toEqual([]);
  });

  it("is refused by create_chip when the command names none, so no chip starts without one", () => {
    expect(
      mod.flowCommandSchema.safeParse({
        type: "create_chip",
        name: "run A3",
        layoutId: null,
        ebeamMode: "self_run",
      }).success,
    ).toBe(false);
  });

  it("is refused by create_chip when it names an entry the lab does not offer", () => {
    const designer = insertPerson("designer_one");

    expect(() =>
      newChip(designer, "run A3", null, "self_run", { kind: "listed", optionId: 987654 }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
  });

  it("is kept as the name a designer typed, because the lab may not have published their wafer", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "typed",
      text: "BF33 glass 2 mm",
    });

    expect(substrateOf(chip.id)).toEqual({ kind: "typed", text: "BF33 glass 2 mm" });
  });

  it("fills the chip prep step add_step writes, which is the owner's default-selected box", () => {
    const designer = insertPerson("designer_one");
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });

    expect(stepOfType(designer, chip.id, "chip_prep", 1)?.plannedMaterials).toEqual(
      asChoices({ substrate }),
    );
  });

  it("fills the chip prep step generate_flow writes, which is the route the rail offers", () => {
    const designer = insertPerson("designer_one");
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });

    run(designer, {
      type: "generate_flow",
      chipId: chip.id,
      answers: { patternings: 1, metal: false },
    });

    const steps = mod.readChipFlow(designer, chip.id).steps;
    expect(steps[0].stepType).toBe("chip_prep");
    expect(steps[0].plannedMaterials).toEqual(asChoices({ substrate }));
  });

  /** The seeding is keyed on the one step type that draws this catalog, not applied to everything. */
  it("fills no step of any other type", () => {
    const designer = insertPerson("designer_one");
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });

    expect(stepOfType(designer, chip.id, "cleaning", 1)?.plannedMaterials).toEqual({});
  });

  /**
   * NOT THE LINE `inheritedResist` DRAWS, which is F15. The resist the next coat
   * will spin is a decision being made now and may not start on a withdrawn
   * bottle. A chip's substrate is already what the piece of material is, so the
   * lab withdrawing it changes the list and not the chip.
   */
  it("fills a new prep step after the lab stops offering it, because the chip is still made of it", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });
    takeOffList(admin, substrate, "SiN300");

    expect(stepOfType(designer, chip.id, "chip_prep", 1)?.plannedMaterials).toEqual(
      asChoices({ substrate }),
    );
    expect(substrateOf(chip.id)).toEqual({ kind: "listed", optionId: substrate });
  });

  /**
   * The half the case above must not take with it. Carrying a settled fact onto
   * a step is not reviving the entry, so the one route a designer names a
   * substrate through still refuses it.
   */
  it("is still refused to a chip being created after the lab stops offering it", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const substrate = addOption("substrate", "SiN300");
    const held = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });
    takeOffList(admin, substrate, "SiN300");

    expect(() =>
      newChip(designer, "run A4", null, "self_run", { kind: "listed", optionId: substrate }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(stepOfType(designer, held.id, "chip_prep", 1)?.plannedMaterials).toEqual(
      asChoices({ substrate }),
    );
  });

  /**
   * The column is parsed and not trusted, which is what passing the chip's own
   * answer as the kept materials leaves `readStepMaterials` doing. A stored
   * typed name longer than `choiceSchema` accepts is the one case where
   * `readStoredChoice` and that schema disagree, so it is what proves the guard
   * is still there rather than retired along with the offered-list check.
   */
  it("fills no prep step from a column holding a name longer than a choice may be", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    fixture.db
      .prepare("UPDATE chips SET substrate = ? WHERE id = ?")
      .run(JSON.stringify({ kind: "typed", text: "B".repeat(MAX_TYPED_CHOICE + 1) }), chip.id);

    expect(stepOfType(designer, chip.id, "chip_prep", 1)?.plannedMaterials).toEqual({});
  });

  /** A copy is not a designer naming anything, so a withdrawn substrate travels rather than being refused. */
  it("travels to a duplicate as stored, including one the lab has withdrawn", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const substrate = addOption("substrate", "SiN300");
    const chip = newChip(designer, "run A3", null, "self_run", {
      kind: "listed",
      optionId: substrate,
    });
    takeOffList(admin, substrate, "SiN300");

    const copy = run(designer, { type: "duplicate_chip", chipId: chip.id, name: "run A4", layoutId: null }).chip;

    expect(substrateOf(copy.id)).toEqual({ kind: "listed", optionId: substrate });
  });

  /**
   * The state the two live chips are in, which 0046 refuses to backfill. It has
   * to keep reading, and a prep step born on such a chip is blank rather than
   * carrying something this code invented.
   */
  it("reads as nobody having been asked on a chip whose column is null", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    fixture.db.prepare("UPDATE chips SET substrate = NULL WHERE id = ?").run(chip.id);

    expect(substrateOf(chip.id)).toBeNull();
    expect(stepOfType(designer, chip.id, "chip_prep", 1)?.plannedMaterials).toEqual({});
  });
});

describe("the materials a flow names, read back", () => {
  it("still name a chemistry by name after the lab stopped offering it", () => {
    const designer = insertPerson("designer_one");
    const admin = insertPerson("admin_retirer") as unknown as AdminCaller;
    const recipe = addOption("cleaning_recipe", "piranha");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });

    takeOffList(admin, recipe, "piranha");

    const flow = mod.readChipFlow(designer, chip.id);
    const named = mod.namedMaterials(flow.steps);
    expect(named.get(recipe)?.label).toBe("piranha");
    expect(named.get(recipe)?.retiredAt).not.toBeNull();
    expect(flow.steps[0].plannedMaterials).toEqual(asChoices({ cleaning_recipe: recipe }));
    // Gone from what anybody may pick, which is the half that has to change.
    expect(mod.offeredOptions(designer).cleaning_recipe).toEqual([]);
  });

  /** The owner's own test at this layer: a chemistry on one step and a resist on another, both read back by name. */
  it("name every option the whole flow uses, not only the first step's", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("cleaning_recipe", "piranha");
    const resist = addOption("resist", "zep520a");
    const chip = newChip(designer);
    const clean = stepOfType(designer, chip.id, "cleaning", 1);
    const coat = stepOfType(designer, chip.id, "resist_coating", 2);
    run(designer, {
      type: "set_step",
      stepId: clean?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: recipe }),
      note: null,
    });
    run(designer, {
      type: "set_step",
      stepId: coat?.id,
      // Inside a stage, which is the only place a coat names a resist now, and
      // the reason this case is worth keeping: namedMaterials has to collect an
      // id out of a parameter as well as out of a materials map.
      plannedParams: { stages: [{ resist: { kind: "listed", optionId: resist } }] },
      plannedMaterials: {},
      note: null,
    });

    const named = mod.namedMaterials(mod.readChipFlow(designer, chip.id).steps);

    expect(named.get(recipe)?.label).toBe("piranha");
    expect(named.get(resist)?.label).toBe("zep520a");
  });

  /**
   * The state a JSON column cannot refuse, and the one the page must survive.
   * The id stays on the step, because dropping it would lose a recorded fact,
   * and the reader is what says it resolved to nothing.
   */
  it("leave an id that names no option off the map and still carry it on the step", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    fixture.db
      .prepare("UPDATE flow_steps SET planned_materials = '{\"cleaning_chemistry\":987654}' WHERE id = ?")
      .run(step?.id);

    const flow = mod.readChipFlow(designer, chip.id);

    expect(flow.steps[0].plannedMaterials).toEqual(asChoices({ cleaning_chemistry: 987_654 }));
    expect([...mod.namedMaterials(flow.steps).keys()]).toEqual([]);
  });

  /**
   * resolveOptions binds one SQL variable per id and throws past its cap rather
   * than answering short. Nothing in this unit can reach it, and this is the
   * arithmetic that says so, so raising MAX_FLOW_STEPS or giving a step type a
   * third catalog fails here instead of at a reader.
   */
  it("cannot ask resolveOptions for more ids than it accepts, however long a flow gets", () => {
    const widest = Math.max(...STEP_TYPES.map((stepType) => catalogsOf(stepType).length));

    expect(mod.MAX_FLOW_STEPS * widest).toBeLessThanOrEqual(mod.MAX_RESOLVE_IDS);
  });
});

/**
 * An id is not a row for good: a deleted row's id goes to the next one made, on
 * whichever chip that is. A page left open on the old row would then delete the
 * new one, so a delete says which row it was shown.
 */
describe("a write sent from a page that is out of date", () => {
  const STALE = expect.objectContaining({ code: "stale_state" });

  /** Rows are made within one second here, where a person's are minutes apart. */
  function ageRows(table: "flow_steps" | "commissions", chipId: number): void {
    fixture.db
      .prepare(`UPDATE ${table} SET created_at = datetime(created_at, '-10 minutes') WHERE chip_id = ?`)
      .run(chipId);
  }

  it("leaves alone the step of another chip that has taken the id", () => {
    const designer = insertPerson("designer_one");
    const shown = newChip(designer, "run A3");
    const other = newChip(designer, "run A4");
    const old = stepOfType(designer, shown.id, "cleaning");
    const pressed = deleteStepWire(old?.id);

    run(designer, pressed);
    const taken = stepOfType(designer, other.id, "cleaning");
    expect(taken?.id).toBe(old?.id);

    expect(() => run(designer, pressed)).toThrow(STALE);
    expect(idOrderOf(other.id)).toEqual([taken?.id]);
  });

  it.each([
    ["of the same kind made later", "cleaning"],
    ["of another kind", "cvd"],
  ])("leaves alone a step of the same chip %s", (_what, stepType) => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const old = stepOfType(designer, chip.id, "cleaning");
    if (stepType === "cleaning") ageRows("flow_steps", chip.id);
    const pressed = deleteStepWire(old?.id);

    run(designer, pressed);
    const taken = stepOfType(designer, chip.id, stepType);
    expect(taken?.id).toBe(old?.id);

    expect(() => run(designer, pressed)).toThrow(STALE);
    expect(typesOf(chip.id)).toEqual([stepType]);
  });

  it("leaves alone a commission that has taken the id, on another chip or on this one", () => {
    const designer = insertPerson("designer_one");
    const shown = newCommissionedChip(designer, "run A3");
    const other = newCommissionedChip(designer, "run A4");
    addCommission(designer, shown.id);
    const id = bodiesOf(shown.id)[0];
    ageRows("commissions", shown.id);
    const pressed = deleteBodyWire(id);
    run(designer, pressed);

    addCommission(designer, other.id);
    expect(bodiesOf(other.id)[0]).toBe(id);
    expect(() => run(designer, pressed)).toThrow(STALE);
    expect(typesOf(other.id)).toEqual([...COMMISSION_BODY]);

    run(designer, deleteBodyWire(id));
    addCommission(designer, shown.id);
    expect(() => run(designer, pressed)).toThrow(STALE);
    expect(typesOf(shown.id)).toEqual([...COMMISSION_BODY]);
  });

  it("saves nothing over the step of another chip that has taken the id", () => {
    const designer = insertPerson("designer_one");
    const shown = newChip(designer, "run A3");
    const other = newChip(designer, "run A4");
    const old = stepOfType(designer, shown.id, "cvd");
    const { seen } = deleteStepWire(old?.id);
    run(designer, deleteStepWire(old?.id));
    const taken = stepOfType(designer, other.id, "cvd");
    expect(taken?.id).toBe(old?.id);
    const save = { type: "set_step", stepId: old?.id, plannedParams: {}, plannedMaterials: {} };

    run(designer, { ...save, note: "theirs", seen: deleteStepWire(taken?.id).seen });
    expect(() => run(designer, { ...save, note: "late", seen })).toThrow(STALE);
    expect(readStepsOf(designer, other.id)[0].note).toBe("theirs");

    // A page from before the field says nothing, and is let through.
    run(designer, { ...save, note: "from an open page" });
    expect(readStepsOf(designer, other.id)[0].note).toBe("from an open page");
  });

  it("refuses one that does not say which row it was shown, which is a page from before the field", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    const step = stepOfType(designer, chip.id, "cleaning");
    addCommission(designer, chip.id, 2);

    expect(() => run(designer, { type: "delete_step", stepId: step?.id })).toThrow(STALE);
    expect(() =>
      run(designer, { type: "delete_commission", commissionId: bodiesOf(chip.id)[1] }),
    ).toThrow(STALE);
    expect(typesOf(chip.id)).toEqual(["cleaning", ...COMMISSION_BODY]);
  });

  /** Every way a row comes to be writes its own moment, or the comparison would pass a copy for its source. */
  it("can tell apart rows made by an add, a copy, a recipe and a copied chip", () => {
    const designer = insertPerson("designer_one");
    const source = newCommissionedChip(designer, "run A3");
    run(designer, { type: "generate_flow", chipId: source.id, answers: { patternings: 1, metal: false } });
    ageRows("flow_steps", source.id);
    ageRows("commissions", source.id);
    const createdIn = (table: "flow_steps" | "commissions", chipId: number) =>
      (
        fixture.db.prepare(`SELECT id, created_at AS at FROM ${table} WHERE chip_id = ?`).all(chipId) as {
          id: number;
          at: string;
        }[]
      ).map((row) => row.at);
    const old = createdIn("flow_steps", source.id)[0];
    const member = readStepsOf(designer, source.id).find((step) => step.commissionId !== null);

    run(designer, { type: "duplicate_step", stepId: member?.id });
    expect(createdIn("flow_steps", source.id).filter((at) => at > old)).toHaveLength(COMMISSION_BODY.length);
    expect(createdIn("commissions", source.id).filter((at) => at > old)).toHaveLength(1);

    const copy = run(designer, { type: "duplicate_chip", chipId: source.id, name: "run A4", layoutId: null }).chip;
    expect(createdIn("flow_steps", copy.id).every((at) => at > old)).toBe(true);
    expect(createdIn("commissions", copy.id).every((at) => at > old)).toBe(true);
  });
});

describe("the chip prep a refused booking adds", () => {
  it("keeps what is done done, stamps and all, and is what the exposure is read with", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    stepOfType(designer, chip.id, "cleaning", 1);
    addCommission(designer, chip.id, 2);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 });
    const longAgo = "2026-01-05 01:00:00";
    fixture.db
      .prepare("UPDATE flow_steps SET completed_at = ? WHERE chip_id = ? AND completed_at IS NOT NULL")
      .run(longAgo, chip.id);

    const flow = readStepsOf(designer, chip.id);
    const fix = bookingFixOf(
      { kind: "thickness_missing" },
      { flow, body: flow.filter((step) => step.commissionId !== null), openStepId: null },
    );
    if (fix?.kind !== "add_prep") throw new Error(`expected a prep to add, read ${fix?.kind}`);
    const prep = stepOfType(designer, chip.id, "chip_prep", fix.atPosition);

    expect(typesOf(chip.id)).toEqual(["cleaning", "chip_prep", ...COMMISSION_BODY]);
    expect(stampsOf(chip.id)).toEqual([longAgo, null, null, null, null]);
    expect(progressOf(readStepsOf(designer, chip.id)).doneThrough).toBe(1);

    // The press after it, which is the one that used to clear the record.
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });
    expect(stampsOf(chip.id)[0]).toBe(longAgo);

    const after = readStepsOf(designer, chip.id);
    const exposure = after.find((step) => step.stepType === "ebeam_litho");
    expect(prepBefore(after, exposure?.position ?? 0)?.id).toBe(prep?.id);
  });
});

describe("another designer's flow", () => {
  it("answers not_found to every step command, so nothing reveals that it exists", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const chip = newChip(designer);
    const step = run(designer, { type: "add_step", chipId: chip.id, stepType: "cleaning", atPosition: 1 }).step;

    const attempts = [
      { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 },
      { type: "delete_chip", chipId: chip.id, confirmName: "SiN300 rib, run A3" },
      { type: "set_flow_progress", chipId: chip.id, doneThrough: 1 },
      { type: "move_block", stepId: step?.id, toPosition: 1 },
      { type: "duplicate_step", stepId: step?.id },
      deleteStepWire(step?.id),
      { type: "set_step", plannedMaterials: {}, stepId: step?.id, plannedParams: { durationS: 60 }, note: "theirs" },
    ];
    for (const wire of attempts) {
      expect(() => run(other, wire)).toThrow(expect.objectContaining({ code: "not_found" }));
    }
    expect(positionsOf(chip.id)).toEqual([1]);
    expect(mod.readChipFlow(designer, chip.id).steps[0].note).toBeNull();
  });
});

describe("the length of a flow", () => {
  it("refuses a step past the cap and keeps the flow contiguous", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    const insert = fixture.db.prepare(
      "INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, ?, 'cleaning', '{}')",
    );
    for (let position = 1; position <= mod.MAX_FLOW_STEPS; position += 1) insert.run(chip.id, position);

    expect(() => run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 1 })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(positionsOf(chip.id)).toEqual(contiguous(mod.MAX_FLOW_STEPS));
  });

  it("refuses an insert position past the end of the flow", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);

    expect(() => run(designer, { type: "add_step", chipId: chip.id, stepType: "etch", atPosition: 2 })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(positionsOf(chip.id)).toEqual([]);
  });
});

/**
 * The commission: three steps as one body.
 *
 * `레지스트도포&전자빔노광&식각 이게 한몸으로 같이 생성되고 움직여야 하거든?`
 * Everything here goes through flowCommandSchema and runFlowCommand, which is
 * what the route does, and every claim about adjacency is checked against the
 * positions on disk rather than against what a module returned.
 */
describe("a commission", () => {
  it("creates three steps in body order in one action, all naming one body", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);

    const result = addCommission(designer, chip.id);

    expect(typesOf(chip.id)).toEqual(["resist_coating", "ebeam_litho", "etch"]);
    expect(positionsOf(chip.id)).toEqual(contiguous(3));
    const bodies = bodiesOf(chip.id);
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).not.toBeNull();
    // The exposure is what the editor opens, because from unit 42 that is the
    // step the designer pressed to get here. The rows are still written in body
    // order and the coating is still position 1.
    expect(result.step?.stepType).toBe("ebeam_litho");
    expect(result.step?.position).toBe(2);
  });

  /**
   * THE DEFECT THE OWNER REPORTED. Before this unit the surface decided a chip
   * was commissioned work because a GDS happened to be attached to it, and a
   * designer who owned a pattern and ran their own process was read as having
   * sent it away. The layout is attached here and changes nothing.
   */
  it("is refused on a self-run chip, however good its layout is", () => {
    const designer = insertPerson("designer_one");
    const layoutId = insertLayoutOwnedBy(designer.userId);
    const chip = newChip(designer, "내가 직접", layoutId, "self_run");

    expect(() => addCommission(designer, chip.id)).toThrow(
      expect.objectContaining({ code: "chip_not_commissioned" }),
    );
    expect(positionsOf(chip.id)).toEqual([]);
  });

  it("moves as one body, with the flow still 1..N and nothing between the three", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);
    addCommission(designer, chip.id, 3);
    const dicing = stepOfType(designer, chip.id, "dicing", 4);
    expect(typesOf(chip.id)).toEqual([
      "chip_prep",
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "dicing",
    ]);

    // The body to the front, named by its middle member, which is the case a
    // step-wise move would have got wrong.
    const exposure = readStepsOf(designer, chip.id).find((step) => step.stepType === "ebeam_litho");
    run(designer, { type: "move_block", stepId: exposure?.id, toPosition: 1 });

    expect(typesOf(chip.id)).toEqual([
      "resist_coating",
      "ebeam_litho",
      "etch",
      "chip_prep",
      "cleaning",
      "dicing",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(6));
    expect(bodiesOf(chip.id).slice(3).every((id) => id === null)).toBe(true);

    // And the standalone step past it, which must not land inside the body.
    run(designer, { type: "move_block", stepId: dicing?.id, toPosition: 1 });
    expect(typesOf(chip.id)).toEqual([
      "dicing",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "chip_prep",
      "cleaning",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(6));
  });

  it("cannot have a step inserted between its members, because the position is a block position", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id, 1);

    // Block 2 is past the body, which is the only thing position 2 can mean.
    stepOfType(designer, chip.id, "cleaning", 2);

    expect(typesOf(chip.id)).toEqual(["resist_coating", "ebeam_litho", "etch", "cleaning"]);
    expect(bodiesOf(chip.id)[3]).toBeNull();
    // And there is no third block to insert at, so a position past the end is
    // refused rather than clamped into the body.
    expect(() => stepOfType(designer, chip.id, "cleaning", 4)).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
  });

  it("is deleted whole, and the flow closes the gap the three left", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    addCommission(designer, chip.id, 2);
    stepOfType(designer, chip.id, "dicing", 3);

    const commissionId = bodiesOf(chip.id).find((id) => id !== null);
    run(designer, deleteBodyWire(commissionId));

    expect(typesOf(chip.id)).toEqual(["chip_prep", "dicing"]);
    expect(positionsOf(chip.id)).toEqual(contiguous(2));
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM commissions WHERE chip_id = ?").get(chip.id) as {
        n: number;
      }).n,
    ).toBe(0);
  });

  /**
   * The body cannot be broken apart, and the refusal says so by name rather
   * than the delete quietly widening to three rows. A control that took two
   * more steps than the designer pointed at would be a worse surprise than
   * being told to use the other one.
   */
  it("refuses a delete of one member and keeps all three", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);
    const etch = readStepsOf(designer, chip.id).find((step) => step.stepType === "etch");

    expect(() => run(designer, deleteStepWire(etch?.id))).toThrow(
      expect.objectContaining({ code: "commission_indivisible" }),
    );
    expect(typesOf(chip.id)).toEqual(["resist_coating", "ebeam_litho", "etch"]);
  });

  /**
   * A flow with two lithography levels is two bodies into two windows, so
   * duplicating a member copies the body rather than making a stray coating on
   * a commissioned chip.
   */
  it("duplicates as a second body directly after the first", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);
    stepOfType(designer, chip.id, "dicing", 2);
    const coating = readStepsOf(designer, chip.id).find((step) => step.stepType === "resist_coating");

    run(designer, { type: "duplicate_step", stepId: coating?.id });

    expect(typesOf(chip.id)).toEqual([
      "resist_coating",
      "ebeam_litho",
      "etch",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "dicing",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(7));
    const bodies = bodiesOf(chip.id);
    expect(new Set(bodies.slice(0, 3)).size).toBe(1);
    expect(new Set(bodies.slice(3, 6)).size).toBe(1);
    expect(bodies[0]).not.toBe(bodies[3]);
    expect(bodies[6]).toBeNull();
  });

  /**
   * Whether an exposure is aligned is the exposure member's own answer, typed on
   * the step with the marks an aligned one carries, and the body holds none of
   * it. 0060 took the column 0026 put on the body away.
   */
  describe("whether one commissioned exposure is aligned", () => {
    const MARKS = { Q: { xUm: 2500, yUm: 1500 }, S: { xUm: -2500, yUm: -1500 } };

    function exposureOf(caller: ActiveCaller, chipId: number, nth = 0) {
      const exposures = readStepsOf(caller, chipId).filter((step) => step.stepType === "ebeam_litho");
      return exposures[nth];
    }

    function align(caller: ActiveCaller, stepId: number | undefined, params: Record<string, unknown>) {
      return run(caller, { type: "set_step", stepId, plannedParams: params, plannedMaterials: {}, note: null });
    }

    it("adds a body without asking, and the body says nothing of the exposure", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);

      expect(mod.readChipFlow(designer, chip.id).commissions).toEqual([
        { id: bodiesOf(chip.id).find((id) => id !== null), createdAt: expect.any(String) },
      ]);
      const columns = fixture.db.prepare("PRAGMA table_info(commissions)").all() as { name: string }[];
      expect(columns.map((column) => column.name)).not.toContain("exposure_kind");
    });

    it("is a plain exposure until the designer says otherwise", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);

      expect(exposureOf(designer, chip.id)?.plannedParams).toEqual({ alignment: "plain" });
      expect(JSON.parse(paramsOf(exposureOf(designer, chip.id)?.id))).toEqual({});
    });

    it("stores 정렬 노광 and the marks typed for it on the exposure member", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);
      const exposure = exposureOf(designer, chip.id);

      align(designer, exposure?.id, { alignment: "aligned", alignMarks: MARKS });

      expect(JSON.parse(paramsOf(exposure?.id))).toEqual({ alignment: "aligned", alignMarks: MARKS });
      expect(exposureOf(designer, chip.id)?.plannedParams).toMatchObject({ alignment: "aligned", alignMarks: MARKS });
    });

    it("refuses a mark with one centre missing and a letter that is not one of the four", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);
      const exposure = exposureOf(designer, chip.id);

      expect(() => align(designer, exposure?.id, { alignment: "aligned", alignMarks: { P: { xUm: 1 } } })).toThrow(
        /invalid_input/,
      );
      expect(() =>
        align(designer, exposure?.id, { alignment: "aligned", alignMarks: { T: { xUm: 1, yUm: 1 } } }),
      ).toThrow(/invalid_input/);
      expect(JSON.parse(paramsOf(exposure?.id))).toEqual({});
    });

    it("keeps two bodies on one chip answering separately", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);
      addCommission(designer, chip.id, 2);
      align(designer, exposureOf(designer, chip.id, 1)?.id, { alignment: "aligned", alignMarks: MARKS });

      expect(
        readStepsOf(designer, chip.id)
          .filter((step) => step.stepType === "ebeam_litho")
          .map((step) => step.plannedParams.alignment),
      ).toEqual(["plain", "aligned"]);
    });

    it("travels with a duplicated body, marks and all", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);
      align(designer, exposureOf(designer, chip.id)?.id, { alignment: "aligned", alignMarks: MARKS });
      const coating = readStepsOf(designer, chip.id).find((step) => step.stepType === "resist_coating");

      run(designer, { type: "duplicate_step", stepId: coating?.id });

      expect(mod.readChipFlow(designer, chip.id).commissions).toHaveLength(2);
      expect(JSON.parse(paramsOf(exposureOf(designer, chip.id, 1)?.id))).toEqual({
        alignment: "aligned",
        alignMarks: MARKS,
      });
    });

    /**
     * The seat a loading gave a booked body is the one fact a re-price cannot
     * restate, so the answer that decides it stays while a window names the
     * body. The marks are conditions of the exposure and stay editable.
     */
    it("refuses a change of kind on a booked body and takes new marks on it", () => {
      const designer = insertPerson("designer_one");
      const operator = insertPerson("operator_one");
      const chip = newCommissionedChip(designer);
      addCommission(designer, chip.id, 1);
      const exposure = exposureOf(designer, chip.id);
      align(designer, exposure?.id, { alignment: "aligned", alignMarks: MARKS });
      const slotId = Number(
        fixture.db
          .prepare(
            `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
             VALUES (?, 'ebeam_litho', '2026-12-01', 120, 2)`,
          )
          .run(operator.userId).lastInsertRowid,
      );
      fixture.db
        .prepare("INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 60)")
        .run(exposure?.commissionId, slotId, designer.userId);

      expect(() => align(designer, exposure?.id, { alignment: "plain" })).toThrow(/commission_booked/);
      expect(() => align(designer, exposure?.id, { alignMarks: MARKS })).toThrow(/commission_booked/);
      align(designer, exposure?.id, { alignment: "aligned", alignMarks: { P: { xUm: 1, yUm: 1 }, R: { xUm: 2, yUm: 2 } } });

      expect(JSON.parse(paramsOf(exposure?.id))).toEqual({
        alignment: "aligned",
        alignMarks: { P: { xUm: 1, yUm: 1 }, R: { xUm: 2, yUm: 2 } },
      });
    });

    it("is answered by nobody when a flow is generated, so every generated body is plain", () => {
      const designer = insertPerson("designer_one");
      const chip = newCommissionedChip(designer);

      run(designer, { type: "generate_flow", chipId: chip.id, answers: { patternings: 2, metal: false } });

      expect(mod.readChipFlow(designer, chip.id).commissions).toHaveLength(2);
      expect(
        readStepsOf(designer, chip.id)
          .filter((step) => step.stepType === "ebeam_litho")
          .map((step) => step.plannedParams.alignment),
      ).toEqual(["plain", "plain"]);
    });
  });

  /**
   * Allowed, any number of them. Forbidding a second would invent a rule
   * nobody stated, and forbidding specifically a second *unslotted* one would
   * reinstate the gate the owner removed when he asked for a warning instead.
   */
  it("can sit beside other commissions on one chip, none of them booked", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id, 1);
    addCommission(designer, chip.id, 2);
    addCommission(designer, chip.id, 3);

    expect(new Set(bodiesOf(chip.id)).size).toBe(3);
    expect(positionsOf(chip.id)).toEqual(contiguous(9));
    // And the listing says so of all nine members at once, which is what the
    // owner reads: the warning is per step on the spine now rather than a pair
    // of counts on the row.
    expect(mod.listChips(designer)[0].steps.map((step) => step.standing)).toEqual(
      Array.from({ length: 9 }, () => ({ runBy: "lab", slot: { at: "unbooked" } })),
    );
  });

  it("counts against the cap as three steps rather than one", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    const insert = fixture.db.prepare(
      "INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, ?, 'cleaning', '{}')",
    );
    for (let position = 1; position <= mod.MAX_FLOW_STEPS - 2; position += 1) insert.run(chip.id, position);

    expect(() => addCommission(designer, chip.id, 1)).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(positionsOf(chip.id)).toEqual(contiguous(mod.MAX_FLOW_STEPS - 2));
  });
});

/**
 * Changing the answer. It governs one thing, which is whether a commission may
 * exist on this chip, so the predicate is one query and both directions get the
 * same answer.
 */
describe("changing a chip's answer about its electron beam", () => {
  it("is stored at creation and read back, never derived from the layout", () => {
    const designer = insertPerson("designer_one");
    const layoutId = insertLayoutOwnedBy(designer.userId);

    // A layout on a self-run chip and no layout on a commissioned one, which is
    // the pair the old inference got backwards in both directions.
    expect(newChip(designer, "직접", layoutId, "self_run").ebeamMode).toBe("self_run");
    expect(newChip(designer, "의뢰", null, "commissioned").ebeamMode).toBe("commissioned");
  });

  /**
   * The owner's own path through his lab: he does the chip prep and the clean
   * himself before he travels, then realises the exposure is going to the
   * facility. A rule that asked for an empty flow would have made him start
   * the chip again.
   */
  it("changes after a flow has been laid out, as long as no commission exists", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    stepOfType(designer, chip.id, "chip_prep", 1);
    stepOfType(designer, chip.id, "cleaning", 2);

    const flipped = run(designer, {
      type: "set_ebeam_mode",
      chipId: chip.id,
      ebeamMode: "commissioned",
    }).chip;

    expect(flipped.ebeamMode).toBe("commissioned");
    addCommission(designer, chip.id, 3);
    expect(typesOf(chip.id)).toEqual(["chip_prep", "cleaning", "resist_coating", "ebeam_litho", "etch"]);
  });

  /**
   * A standalone resist coating, exposure or etch stays legal on either kind of
   * chip, which is why flipping needs no conversion of anything. What such a
   * step does not have is anywhere to be booked, and that is the booking
   * boundary's business rather than a refusal here.
   */
  it("changes with standalone body-type steps in the flow, because those are legal either way", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer);
    stepOfType(designer, chip.id, "resist_coating", 1);
    stepOfType(designer, chip.id, "etch", 2);

    expect(
      run(designer, { type: "set_ebeam_mode", chipId: chip.id, ebeamMode: "commissioned" }).chip.ebeamMode,
    ).toBe("commissioned");
    expect(typesOf(chip.id)).toEqual(["resist_coating", "etch"]);
  });

  it("is refused while a commission exists, so no commission is ever orphaned on a self-run chip", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);

    expect(() =>
      run(designer, { type: "set_ebeam_mode", chipId: chip.id, ebeamMode: "self_run" }),
    ).toThrow(expect.objectContaining({ code: "chip_mode_locked" }));
    expect(readChipOf(designer, chip.id).ebeamMode).toBe("commissioned");
  });

  it("lets the designer go back once the commission is deleted", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);
    run(designer, deleteBodyWire(bodiesOf(chip.id)[0]));

    expect(
      run(designer, { type: "set_ebeam_mode", chipId: chip.id, ebeamMode: "self_run" }).chip.ebeamMode,
    ).toBe("self_run");
  });

  it("is refused on somebody else's chip, which answers not found like everything else here", () => {
    const designer = insertPerson("designer_one");
    const stranger = insertPerson("stranger");
    const chip = newChip(designer);

    expect(() =>
      run(stranger, { type: "set_ebeam_mode", chipId: chip.id, ebeamMode: "commissioned" }),
    ).toThrow(expect.objectContaining({ code: "not_found" }));
  });

  it("refuses a mode the registry does not name, at the wire boundary", () => {
    expect(
      mod.flowCommandSchema.safeParse({ type: "create_chip", name: "칩", layoutId: null, ebeamMode: "maybe" })
        .success,
    ).toBe(false);
    // And required rather than defaulted, because a default is this surface
    // guessing the answer again.
    expect(
      mod.flowCommandSchema.safeParse({ type: "create_chip", name: "칩", layoutId: null }).success,
    ).toBe(false);
  });
});

/**
 * What a commission member's parameters are after 0029, which is the same thing
 * every other step's are. While the condition library existed these three rows
 * had exactly one writer, the panel, and `set_step` refused anybody else. The
 * library is withdrawn, so the member's own boxes are the writer.
 */
describe("a commission member's own parameters", () => {
  /** The body's member of one type, read off the stored flow rather than added beside it. */
  function memberOfType(caller: ActiveCaller, chipId: number, stepType: string) {
    const member = readStepsOf(caller, chipId).find(
      (step) => step.commissionId !== null && step.stepType === stepType,
    );
    expect(member, stepType).toBeDefined();
    return member;
  }

  it("are written by set_step, like any other step's", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);
    const exposure = memberOfType(designer, chip.id, "ebeam_litho");

    run(designer, {
      type: "set_step",
      stepId: exposure?.id,
      plannedParams: { exposures: [{ doseUcCm2: 240 }], beamCurrentNa: 2 },
      plannedMaterials: {},
      note: "첫 노광",
    });

    expect(paramsOf(exposure?.id)).toBe(
      JSON.stringify({ exposures: [{ doseUcCm2: 240 }], beamCurrentNa: 2 }),
    );
    expect(readStepsOf(designer, chip.id).find((step) => step.id === exposure?.id)?.note).toBe("첫 노광");
  });

  it("are rewritten by a second save, so a designer can correct a number", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    addCommission(designer, chip.id);
    const etch = memberOfType(designer, chip.id, "etch");

    const write = (durationS: number) =>
      run(designer, {
        type: "set_step",
        stepId: etch?.id,
        plannedParams: { durationS },
        plannedMaterials: {},
        note: null,
      });
    write(170);
    write(420);

    expect(paramsOf(etch?.id)).toBe(JSON.stringify({ durationS: 420 }));
  });

  it("leaves a standalone step's own parameters alone, which is every step outside a commission", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer);
    const etch = stepOfType(designer, chip.id, "etch", 1);

    run(designer, {
      type: "set_step",
      stepId: etch?.id,
      plannedParams: { durationS: 420 },
      plannedMaterials: {},
      note: null,
    });

    expect(paramsOf(etch?.id)).toBe('{"durationS":420}');
  });
});

/**
 * The recommended flow, written down.
 *
 * lib/beta/recommended-flow.test.ts holds the recipe itself against the owner's
 * list. What is left for this file is what the database ends up holding. The
 * positions, the bodies, the refusal on a flow that has steps, and that a
 * refusal leaves nothing behind.
 */
describe("generating the recommended flow", () => {
  function generate(caller: ActiveCaller, chipId: number, patternings = 1, metal = false) {
    return run(caller, {
      type: "generate_flow",
      chipId,
      answers: { patternings, metal },
    });
  }

  it("writes the owner's eleven steps, contiguous, on a self-run chip", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "추천 공정");

    generate(designer, chip.id);

    expect(typesOf(chip.id)).toEqual([
      "chip_prep",
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "cleaning",
      "cvd",
      "cleaning",
      "cvd",
      "dicing",
      "cleaning",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(11));
    expect(bodiesOf(chip.id)).toEqual(Array.from({ length: 11 }, () => null));
  });

  it("opens the first step, which is the chip prep", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "추천 공정");

    const result = generate(designer, chip.id);

    expect(result.step?.position).toBe(1);
    expect(result.step?.stepType).toBe("chip_prep");
  });

  it("repeats the patterning cycle in place, with the films still after it", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "두 번 노광");

    generate(designer, chip.id, 2);

    expect(typesOf(chip.id)).toEqual([
      "chip_prep",
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "cleaning",
      "cvd",
      "cleaning",
      "cvd",
      "dicing",
      "cleaning",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(15));
  });

  it("puts the metal block between the last film and the dicing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "히터 라인");

    generate(designer, chip.id, 1, true);

    expect(typesOf(chip.id).slice(6)).toEqual([
      "cvd",
      "cleaning",
      "cvd",
      "cleaning",
      "resist_coating",
      "photolitho",
      "metal_deposition",
      "cleaning",
      "dicing",
      "cleaning",
    ]);
    expect(positionsOf(chip.id)).toEqual(contiguous(16));
  });

  /**
   * THE REASON THE GENERATOR AND UNIT 42 ARE ONE RULE. Three loose steps on a
   * commissioned chip look like a body and are not one, and the exposure among
   * them has nowhere to be booked.
   */
  it("makes each cycle one commission on a commissioned chip", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "의뢰 추천 공정");

    generate(designer, chip.id, 2);

    const bodies = bodiesOf(chip.id);
    expect(bodies).toEqual([null, null, 1, 1, 1, null, 2, 2, 2, null, null, null, null, null, null]);
    expect(countIn("commissions", chip.id)).toBe(2);
    expect(typesOf(chip.id).slice(2, 5)).toEqual(["resist_coating", "ebeam_litho", "etch"]);
    expect(positionsOf(chip.id)).toEqual(contiguous(15));
  });

  it("leaves the metal block's coat loose, because a photolithography is not an exposure", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "의뢰 + 금속");

    generate(designer, chip.id, 1, true);

    const types = typesOf(chip.id);
    const bodies = bodiesOf(chip.id);
    const metalCoat = types.lastIndexOf("resist_coating");
    expect(types[metalCoat + 1]).toBe("photolitho");
    expect(bodies[metalCoat]).toBeNull();
    expect(countIn("commissions", chip.id)).toBe(1);
  });

  it("draws the generated body as one block, in body order", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "의뢰 추천 공정");

    generate(designer, chip.id);
    const steps = readStepsOf(designer, chip.id);

    const members = steps.filter((step) => step.commissionId !== null);
    expect(members.map((step) => step.stepType)).toEqual(["resist_coating", "ebeam_litho", "etch"]);
    expect(members.map((step) => step.position)).toEqual([3, 4, 5]);
  });

  it("refuses a flow that already has one step, and writes nothing", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "이미 시작한 공정");
    stepOfType(designer, chip.id, "cmp");

    expect(() => generate(designer, chip.id)).toThrowError(/flow_not_empty/);

    expect(typesOf(chip.id)).toEqual(["cmp"]);
    expect(countIn("flow_steps", chip.id)).toBe(1);
    expect(countIn("commissions", chip.id)).toBe(0);
  });

  it("refuses a second generation, so a double press cannot write it twice", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "두 번 누름");

    generate(designer, chip.id);
    expect(() => generate(designer, chip.id)).toThrowError(/flow_not_empty/);

    expect(countIn("flow_steps", chip.id)).toBe(11);
    expect(countIn("commissions", chip.id)).toBe(1);
    expect(positionsOf(chip.id)).toEqual(contiguous(11));
  });

  it("refuses another designer's chip without reading its flow", () => {
    const owner = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const chip = newChip(owner, "남의 칩");

    expect(() => generate(other, chip.id)).toThrowError(/not_found/);
    expect(countIn("flow_steps", chip.id)).toBe(0);
  });

  it("refuses an answer outside the bounds at the wire, before anything is written", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "말도 안 되는 답");

    for (const patternings of [0, 1.5, 99]) {
      expect(() =>
        run(designer, {
          type: "generate_flow",
          chipId: chip.id,
          answers: { patternings, metal: false },
        }),
      ).toThrowError();
    }
    expect(() =>
      run(designer, {
        type: "generate_flow",
        chipId: chip.id,
        answers: { patternings: 1 },
      }),
    ).toThrowError();

    expect(countIn("flow_steps", chip.id)).toBe(0);
  });

  /**
   * The whole recipe is one transaction, which no count of rows can prove on
   * its own: a function that wrote each step in its own transaction would leave
   * the same eleven rows behind. So the write is broken part way through, by
   * capping the flow at a length the recipe overruns, and the chip has to come
   * out as empty as it went in.
   */
  it("leaves nothing behind when the write is refused part way through", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "중간에 막힌 공정");

    const cap = fixture.db.prepare(
      `CREATE TRIGGER no_eighth_step BEFORE INSERT ON flow_steps
       WHEN (SELECT COUNT(*) FROM flow_steps WHERE chip_id = NEW.chip_id) >= 7
       BEGIN SELECT RAISE(ABORT, 'capped'); END`,
    );
    cap.run();

    expect(() => generate(designer, chip.id)).toThrowError(/capped/);

    expect(countIn("flow_steps", chip.id)).toBe(0);
    expect(countIn("commissions", chip.id)).toBe(0);

    fixture.db.prepare("DROP TRIGGER no_eighth_step").run();
  });
});

/**
 * Copying a whole flow onto a new chip.
 *
 * `공정 복제 기능 추가. 기존 공정 스텝을 복제하여 생성. 진행도는 초기화되고 사용자는
 * 레이아웃 파일만 다시 고르면 됨.` Every claim about what the copy carries is
 * checked against the rows on disk, because what the copy is is what the
 * database holds under the new chip rather than what one call returned.
 */
describe("duplicating a whole chip", () => {
  /** Each step's stored plan in position order, which is what "verbatim" is a claim about. */
  function plansOf(chipId: number) {
    return fixture.db
      .prepare(
        `SELECT step_type, planned_params, planned_materials, note
           FROM flow_steps WHERE chip_id = ? ORDER BY position`,
      )
      .all(chipId);
  }

  /** Every reservation naming a step or a body of this chip, which is the count a copy has to leave at zero. */
  function bookingsUnder(chipId: number): number {
    return (
      fixture.db
        .prepare(
          `SELECT COUNT(*) AS n FROM bookings
            WHERE flow_step_id IN (SELECT id FROM flow_steps WHERE chip_id = ?)
               OR commission_id IN (SELECT id FROM commissions WHERE chip_id = ?)`,
        )
        .get(chipId, chipId) as { n: number }
    ).n;
  }

  function ebeamWindow(operator: ActiveCaller): number {
    return Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
           VALUES (?, 'ebeam_litho', '2026-12-01', 120, 2)`,
        )
        .run(operator.userId).lastInsertRowid,
    );
  }

  /**
   * A flow holding everything the copy has to carry and everything it must not:
   * standalone steps around one commission body, conditions, chemistry and a
   * note, a layout linked, a frontier pressed, and two reservations, one against
   * a standalone step and one against the body.
   */
  /** The body's exposure, aligned on two marks, so the copy has an answer of its own to carry. */
  const ALIGNED = {
    alignment: "aligned",
    alignMarks: { P: { xUm: -3000, yUm: 2000 }, R: { xUm: 3000, yUm: -2000 } },
  };

  function sourceFlow(designer: ActiveCaller, operator: ActiveCaller) {
    const layoutId = insertLayoutOwnedBy(designer.userId);
    const chip = newCommissionedChip(designer, "run A3", layoutId);
    stepOfType(designer, chip.id, "chip_prep", 1);
    const clean = stepOfType(designer, chip.id, "cleaning", 2);
    addCommission(designer, chip.id, 3);
    const dicing = stepOfType(designer, chip.id, "dicing", 4);
    const exposure = readStepsOf(designer, chip.id).find((step) => step.stepType === "ebeam_litho");
    const etch = readStepsOf(designer, chip.id).find(
      (step) => step.commissionId !== null && step.stepType === "etch",
    );

    run(designer, {
      type: "set_step",
      stepId: clean?.id,
      plannedParams: {},
      plannedMaterials: asChoices({ cleaning_recipe: addOption("cleaning_recipe", "piranha") }),
      note: "피라냐 먼저",
    });
    run(designer, {
      type: "set_step",
      stepId: etch?.id,
      plannedParams: { durationS: 170 },
      plannedMaterials: {},
      note: "rib etch, 110 nm",
    });
    run(designer, {
      type: "set_step",
      stepId: exposure?.id,
      plannedParams: ALIGNED,
      plannedMaterials: {},
      note: null,
    });
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });

    fixture.db
      .prepare(
        "INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 60)",
      )
      .run(bodiesOf(chip.id).find((id) => id !== null), ebeamWindow(operator), designer.userId);
    const dicingSlot = Number(
      fixture.db
        .prepare("INSERT INTO slots (opened_by, step_type, on_date) VALUES (?, 'dicing', '2026-12-04')")
        .run(operator.userId).lastInsertRowid,
    );
    fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by) VALUES (?, ?, ?)")
      .run(dicing?.id, dicingSlot, designer.userId);

    return { chip, layoutId, etch, dicing };
  }

  function duplicate(designer: ActiveCaller, chipId: number, name = "run A4", layoutId: number | null = null) {
    return run(designer, { type: "duplicate_chip", chipId, name, layoutId }).chip;
  }

  const SIX_TYPES = ["chip_prep", "cleaning", "resist_coating", "ebeam_litho", "etch", "dicing"];

  it("carries the step types in the same order, with the copy 1..N", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(copy.id).not.toBe(chip.id);
    expect(copy.name).toBe("run A4");
    expect(typesOf(copy.id)).toEqual(SIX_TYPES);
    expect(positionsOf(copy.id)).toEqual(contiguous(6));
    expect(typesOf(chip.id)).toEqual(SIX_TYPES);
  });

  it("carries each step's conditions, chemistry and note verbatim", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(plansOf(copy.id)).toEqual(plansOf(chip.id));
  });

  /**
   * `진행도는 초기화되고`, and not by clearing anything: appendStep's INSERT names
   * no completed_at, so every copied row takes the column's default.
   */
  it("starts with no progress at all, and leaves the source's frontier where it was", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(stampsOf(copy.id)).toEqual(Array.from({ length: 6 }, () => null));
    expect(stampsOf(chip.id).map((stamp) => stamp !== null)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  /**
   * The omission that matters most. A copied reservation would be a window the
   * facility holds against a promise nobody made, and a copy that moved the
   * source's reservations onto itself would be worse still, so both halves are
   * asserted.
   */
  it("holds no reservation, and takes none of the source's", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(bookingsUnder(copy.id)).toBe(0);
    expect(bookingsUnder(chip.id)).toBe(2);
  });

  it("names no layout when given none, with the source still naming its own", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip, layoutId } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(copy.layoutId).toBeNull();
    expect(readChipOf(designer, copy.id).layoutId).toBeNull();
    expect(readChipOf(designer, chip.id).layoutId).toBe(layoutId);
  });

  /** `아예 여기 팝업에서 레이아웃 고르게 하는걸로 하자`: the copy is born on the layout picked in the popup. */
  it("names the layout it was given, with the source still naming its own", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip, layoutId } = sourceFlow(designer, operator);
    const other = insertLayoutOwnedBy(designer.userId, "mesa");

    const copy = duplicate(designer, chip.id, "run A4", other);

    expect(copy.layoutId).toBe(other);
    expect(readChipOf(designer, copy.id).layoutId).toBe(other);
    expect(readChipOf(designer, chip.id).layoutId).toBe(layoutId);
  });

  it("answers not_found on a layout somebody else owns, and writes no chip, step or body", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const stranger = insertPerson("designer_two");
    const { chip } = sourceFlow(designer, operator);
    const theirs = insertLayoutOwnedBy(stranger.userId);
    const counts = () =>
      ["chips", "flow_steps", "commissions"].map(
        (table) => (fixture.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
      );
    const before = counts();

    expect(() => duplicate(designer, chip.id, "run A4", theirs)).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(counts()).toEqual(before);
  });

  it("refuses a command that does not say which layout, rather than defaulting one", () => {
    expect(
      mod.flowCommandSchema.safeParse({ type: "duplicate_chip", chipId: 1, name: "run A4" }).success,
    ).toBe(false);
  });

  it("groups its steps the same way, under a new body asking for the same exposure", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    const copied = bodiesOf(copy.id);
    expect(copied.map((id) => id === null)).toEqual([true, true, false, false, false, true]);
    expect(new Set(copied.slice(2, 5)).size).toBe(1);
    expect(countIn("commissions", copy.id)).toBe(1);
    expect(countIn("commissions", chip.id)).toBe(1);
    // New rows and not the source's: one body named by two chips would be one
    // window over two flows.
    expect(copied[2]).not.toBe(bodiesOf(chip.id)[2]);
    const copiedExposure = readStepsOf(designer, copy.id).find((step) => step.stepType === "ebeam_litho");
    expect(copiedExposure?.plannedParams).toMatchObject({ alignment: "aligned", alignMarks: ALIGNED.alignMarks });
  });

  /**
   * The source's measurement is set by hand rather than through set_step, which
   * would have to restate the source's whole plan to carry it. The column is the
   * one place a copy could pass a measurement off as a plan.
   */
  it("has a null actual on every step, however full the source's was", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip, etch } = sourceFlow(designer, operator);
    fixture.db
      .prepare(`UPDATE flow_steps SET actual_params = '{"durationS":182}' WHERE id = ?`)
      .run(etch?.id);

    const copy = duplicate(designer, chip.id);

    expect(
      (
        fixture.db
          .prepare("SELECT COUNT(*) AS n FROM flow_steps WHERE chip_id = ? AND actual_params IS NOT NULL")
          .get(copy.id) as { n: number }
      ).n,
    ).toBe(0);
    expect(readStepsOf(designer, copy.id).every((step) => step.actualParams === null)).toBe(true);
  });

  /**
   * The mode is carried, which is what keeps the copy a chip a commission may
   * live on. Dropping it would have left the copied bodies in the exact state
   * addCommission and setEbeamMode exist to refuse.
   */
  it("keeps the chip's answer about its electron beam, so the copy still takes a commission", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const copy = duplicate(designer, chip.id);

    expect(copy.ebeamMode).toBe("commissioned");
    addCommission(designer, copy.id, 4);
    expect(countIn("commissions", copy.id)).toBe(2);
  });

  /** chips.name carries no UNIQUE and each call reads the source fresh, so the second copy is simply a third chip. */
  it("can be done twice, giving two independent copies", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip } = sourceFlow(designer, operator);

    const first = duplicate(designer, chip.id, "run A4");
    const second = duplicate(designer, chip.id, "run A4");

    expect(second.id).not.toBe(first.id);
    expect(typesOf(first.id)).toEqual(SIX_TYPES);
    expect(typesOf(second.id)).toEqual(SIX_TYPES);

    run(designer, deleteStepWire(idOrderOf(first.id)[0]));
    expect(positionsOf(first.id)).toEqual(contiguous(5));
    expect(positionsOf(second.id)).toEqual(contiguous(6));
  });

  it("answers not_found on somebody else's chip, and copies nothing", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const other = insertPerson("designer_two");
    const { chip } = sourceFlow(designer, operator);

    expect(() => duplicate(other, chip.id, "mine now")).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(mod.listChips(other)).toEqual([]);
  });

  /** A dicing sheet is a document about one chip's cuts, and it is keyed on the step it was uploaded against. */
  it("carries no uploaded request document", () => {
    const designer = insertPerson("designer_one");
    const operator = insertPerson("operator_one");
    const { chip, dicing } = sourceFlow(designer, operator);
    fixture.db
      .prepare(
        `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                                 original_filename, owner_user_id, uploaded_by_user_id)
         VALUES (?, 'steps/cuts.pdf', 2048, ?, 'application/pdf', 'cuts.pdf', ?, ?)`,
      )
      .run(dicing?.id, "a".repeat(64), designer.userId, designer.userId);

    const copy = duplicate(designer, chip.id);

    expect(
      (
        fixture.db
          .prepare(
            `SELECT COUNT(*) AS n FROM step_files
              WHERE flow_step_id IN (SELECT id FROM flow_steps WHERE chip_id = ?)`,
          )
          .get(copy.id) as { n: number }
      ).n,
    ).toBe(0);
  });
});

/**
 * The two exposure recipes through the real write guard, which is the one thing
 * a reader of `recipeSeedOf`'s unit tests cannot learn from them.
 *
 * Those tests say what the seed bag is. This says the server stores it: an
 * exposure step names a THIRD catalog now, so `readStepMaterials` has to accept
 * `ebeam_recipe` as a key that step type draws on, and the develop time and the
 * bake have to survive `PLANNED_STEP_PARAMS`. Every case goes through
 * `flowCommandSchema` and `runFlowCommand` and reads the row back off disk,
 * which is what the rest of this file does and why.
 *
 * The names and figures are made up. This lab's own resists and its own
 * measured conditions stay out of a public repository's tests.
 */
describe("an exposure step's recipe", () => {
  it("stores the recipe beside the resist and developer it fills in", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("ebeam_recipe", "fine grating A");
    const resist = addOption("resist", "resist A", { coatClass: "resist" });
    const developer = addOption("developer", "developer A");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "ebeam_litho");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      // What `recipeSeedOf` hands the pane for this recipe, which on this
      // step type is the develop time and never the dose.
      plannedParams: { developS: 90 },
      plannedMaterials: asChoices({ ebeam_recipe: recipe, resist, developer }),
      note: null,
    });

    const stored = mod.readChipFlow(designer, chip.id).steps[0];
    expect(stored.plannedMaterials).toEqual(asChoices({ ebeam_recipe: recipe, resist, developer }));
    // 일반 노광 is what a row saying nothing reads as.
    expect(stored.plannedParams).toEqual({ developS: 90, alignment: "plain" });
  });

  /**
   * The dose stays inside the exposure it belongs to, which is what makes the
   * recipe's own figure a default on the add rather than a value the pick
   * writes: 새로 레이어를 추가할 때 디폴트로 설정되는 도즈값.
   */
  it("keeps each dose inside its own exposure, with no dose on the step", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("ebeam_recipe", "fine grating A");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "ebeam_litho");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { exposures: [{ doseUcCm2: 200 }], developS: 90 },
      plannedMaterials: asChoices({ ebeam_recipe: recipe }),
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      exposures: [{ doseUcCm2: 200 }],
      developS: 90,
      alignment: "plain",
    });
    // The dose is a key of the exposure and of nothing above it, which is the
    // claim worth asserting on the row rather than through the reader.
    expect(Object.keys(JSON.parse(paramsOf(step?.id)) as object).sort()).toEqual([
      "developS",
      "exposures",
    ]);
  });

  /** The photolithography recipe's own three, which is the half the e-beam step has no box for. */
  it("stores the bake a photolithography recipe seeds", () => {
    const designer = insertPerson("designer_one");
    const recipe = addOption("photo_recipe", "contact A");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "photolitho");

    run(designer, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: { exposureMjCm2: 180, developS: 45, peb: "yes", pebC: 110, pebS: 90 },
      plannedMaterials: asChoices({ photo_recipe: recipe }),
      note: null,
    });

    expect(mod.readChipFlow(designer, chip.id).steps[0].plannedParams).toEqual({
      exposureMjCm2: 180,
      developS: 45,
      peb: "yes",
      pebC: 110,
      pebS: 90,
    });
  });

  /**
   * A recipe is a catalog like any other, so the one rule `readStepMaterials`
   * keeps reaches it: an exposure step may not name the other lithography's
   * recipe, because that is a box it does not draw.
   */
  it("refuses the other lithography's recipe, and leaves the row untouched", () => {
    const designer = insertPerson("designer_one");
    const photo = addOption("photo_recipe", "contact A");
    const chip = newChip(designer);
    const step = stepOfType(designer, chip.id, "ebeam_litho");

    expect(() =>
      run(designer, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: {},
        plannedMaterials: asChoices({ photo_recipe: photo }),
        note: null,
      }),
    ).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(materialsOf(step?.id)).toBe("{}");
  });
});

/**
 * F5. A delete that drops a step drops its dicing request sheet's bytes too.
 *
 * It is the half of 0047 that a migration could not carry. 0020's CASCADE takes
 * the step_files row off a deleted step, so the usage SUM behind the 3.00 GiB
 * figure on /account drops, and until this unit the file stayed on disk:
 * upload, delete the step, repeat, and the allowance is empty every time while
 * the disk fills. So every case here reads the figure and the directory
 * together, because those are the two things the pair can disagree about, and
 * the repeated round is the one that says the bound is a bound.
 */
describe("the bytes a delete takes with it", () => {
  function pdf(bytes = 4096): Buffer {
    const header = Buffer.from("%PDF-1.7\n", "latin1");
    return Buffer.concat([header, Buffer.alloc(bytes - header.byteLength, 0x20)]);
  }

  /** The flat root itself, because a sheet's stored name is the only record of where its bytes are. */
  function sheetsOnDisk(): string[] {
    const dir = path.join(fixture.dataRoot, "step-requests");
    return existsSync(dir) ? readdirSync(dir).sort() : [];
  }

  function usedBytes(caller: ActiveCaller): number {
    return mod.getStorageUsage(caller).usedBytes;
  }

  /** A dicing step with a sheet on it, added and uploaded the way a designer does both. */
  function dicingWithSheet(caller: ActiveCaller, chipId: number, atPosition: number, bytes = 4096): number {
    const step = stepOfType(caller, chipId, "dicing", atPosition);
    mod.storeStepRequestDocument(caller, step?.id as never, "다이싱 의뢰서.pdf", pdf(bytes));
    return step?.id as number;
  }

  it("is a sheet dicing can hold and no commission member can, which is what makes the third path a guard", () => {
    expect(STEP_TYPES.filter(carriesRequestDocument)).toEqual(["dicing"]);
    expect(COMMISSION_BODY.filter(carriesRequestDocument)).toEqual([]);
  });

  it("unlinks the sheet when the step it hangs on is deleted", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    const step = dicingWithSheet(designer, chip.id, 1);
    expect(sheetsOnDisk()).toHaveLength(1);
    expect(usedBytes(designer)).toBe(4096);

    run(designer, deleteStepWire(step));

    expect(usedBytes(designer)).toBe(0);
    expect(sheetsOnDisk()).toEqual([]);
  });

  it("empties the allowance and the root together over three upload-and-delete rounds", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");

    for (const round of [1, 2, 3]) {
      const step = dicingWithSheet(designer, chip.id, 1, 4096 * round);
      expect(usedBytes(designer)).toBe(4096 * round);
      expect(sheetsOnDisk()).toHaveLength(1);

      run(designer, deleteStepWire(step));

      expect(usedBytes(designer)).toBe(0);
      expect(sheetsOnDisk()).toEqual([]);
    }
  });

  it("unlinks every sheet on a chip when the chip is deleted", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    dicingWithSheet(designer, chip.id, 1, 2048);
    dicingWithSheet(designer, chip.id, 2, 8192);
    expect(sheetsOnDisk()).toHaveLength(2);
    expect(usedBytes(designer)).toBe(10_240);

    run(designer, { type: "delete_chip", chipId: chip.id, confirmName: "run A3" });

    expect(usedBytes(designer)).toBe(0);
    expect(sheetsOnDisk()).toEqual([]);
  });

  /**
   * The precondition is written with SQL because no command can build it: the
   * only writers of a non-null commission_id are appendCommission, which writes
   * COMMISSION_BODY, and duplicateStep, which copies what is already there. The
   * first case above pins that intersection empty; this one pins what
   * deleteCommission does on the day somebody adds a document-carrying type to
   * the body, which is a one-line edit in a file that has no reason to mention
   * this one.
   */
  it("unlinks a member's sheet when the body is deleted, for the body a later list could make", () => {
    const designer = insertPerson("designer_one");
    const chip = newCommissionedChip(designer, "run A3");
    addCommission(designer, chip.id);
    const commissionId = bodiesOf(chip.id)[0] as number;
    // A block position, so the body's three members are position 1 and the
    // dicing step goes after them as the second block.
    const step = dicingWithSheet(designer, chip.id, 2);
    fixture.db.prepare("UPDATE flow_steps SET commission_id = ? WHERE id = ?").run(commissionId, step);
    expect(sheetsOnDisk()).toHaveLength(1);

    run(designer, deleteBodyWire(commissionId));

    expect(usedBytes(designer)).toBe(0);
    expect(sheetsOnDisk()).toEqual([]);
  });

  it("leaves the sheets on the steps, chips and people it was not aimed at", () => {
    const designer = insertPerson("designer_one");
    const bystander = insertPerson("designer_two");
    const doomedChip = newChip(designer, "run A3");
    const keptChip = newChip(designer, "run A4");
    const bystanderChip = newChip(bystander, "run B1");

    dicingWithSheet(designer, doomedChip.id, 1, 2048);
    const keptStep = dicingWithSheet(designer, keptChip.id, 1, 4096);
    const keptSibling = dicingWithSheet(designer, keptChip.id, 2, 8192);
    dicingWithSheet(bystander, bystanderChip.id, 1, 16_384);
    expect(sheetsOnDisk()).toHaveLength(4);

    run(designer, { type: "delete_chip", chipId: doomedChip.id, confirmName: "run A3" });
    run(designer, deleteStepWire(keptSibling));

    expect(usedBytes(designer)).toBe(4096);
    expect(usedBytes(bystander)).toBe(16_384);
    expect(sheetsOnDisk()).toHaveLength(2);
    expect(
      (
        fixture.db.prepare("SELECT COUNT(*) AS n FROM step_files WHERE flow_step_id = ?").get(keptStep) as {
          n: number;
        }
      ).n,
    ).toBe(1);
  });
});
