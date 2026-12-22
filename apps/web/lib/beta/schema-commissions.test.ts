import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDbAtVersion,
  createMigratedDb,
  type MigratedDb,
  type PartialDb,
} from "./testing/migrated-db";

/**
 * 0010 against a database built the way a fresh install is built. Every case
 * here goes through SQL rather than through lib/beta/flows.ts, for the reason
 * schema-flows.test.ts gives: the point of a constraint is that it holds when a
 * route forgets, so routing every insert through the module that remembers
 * would prove the wrong thing.
 */

let fixture: MigratedDb;

function insertPerson(username = "designer_one"): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

/** ebeam_mode is named only when a case states it, so every other case exercises the column default. */
function insertChip(owner: number, ebeamMode?: string): number {
  if (ebeamMode === undefined) {
    return Number(
      fixture.db
        .prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'SiN300 rib, run A3')")
        .run(owner).lastInsertRowid,
    );
  }
  return Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, 'SiN300 rib, run A3', ?)")
      .run(owner, ebeamMode).lastInsertRowid,
  );
}

function insertCommission(chipId: number): number {
  return Number(
    fixture.db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId).lastInsertRowid,
  );
}

function insertStep(
  chipId: number,
  position: number,
  stepType: string,
  commissionId: number | null = null,
): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params)
         VALUES (?, ?, ?, ?, '{}')`,
      )
      .run(chipId, commissionId, position, stepType).lastInsertRowid,
  );
}

function insertSlot(openedBy: number): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
         VALUES (?, 'ebeam_litho', '2026-12-01', 240, 5)`,
      )
      .run(openedBy).lastInsertRowid,
  );
}

function insertBooking(row: {
  flowStepId?: number | null;
  commissionId?: number | null;
  slotId: number;
  bookedBy: number;
}) {
  return fixture.db
    .prepare(
      `INSERT INTO bookings (flow_step_id, commission_id, slot_id, booked_by, reserved_minutes)
       VALUES (?, ?, ?, ?, 21)`,
    )
    .run(row.flowStepId ?? null, row.commissionId ?? null, row.slotId, row.bookedBy);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the chip's answer about its electron beam", () => {
  /**
   * The answer every chip written before 0010 gets, which is the migration's
   * one real decision. Self-run work is bound by none of this surface's rules,
   * so it is what "nobody was asked" has to become: marking an existing chip
   * commissioned would hand it a constraint its designer never saw, and would
   * be a second guess of exactly the kind this column exists to delete.
   */
  it("defaults to self_run, which is the answer a chip that predates the question gets", () => {
    const chipId = insertChip(insertPerson());

    expect(
      (fixture.db.prepare("SELECT ebeam_mode AS m FROM chips WHERE id = ?").get(chipId) as { m: string }).m,
    ).toBe("self_run");
  });

  it("holds either answer", () => {
    const owner = insertPerson();
    for (const mode of ["self_run", "commissioned"]) {
      const chipId = insertChip(owner, mode);
      expect(
        (fixture.db.prepare("SELECT ebeam_mode AS m FROM chips WHERE id = ?").get(chipId) as { m: string }).m,
      ).toBe(mode);
    }
  });

  /**
   * No CHECK, deliberately, which is the choice 0007 made for step_type and
   * 0006 for requirement_set. SQLite can neither drop nor widen a CHECK, so
   * pinning the list in SQL would price a third answer at a rebuild of the
   * table that holds every chip in the lab. commissions.ts is the authority and
   * the parse at the read boundary is what enforces it.
   */
  it("names no modes in SQL, leaving the registry as the authority", () => {
    const sql = (
      fixture.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'chips'").get() as { sql: string }
    ).sql;

    expect(sql).toContain("ebeam_mode");
    expect(sql).not.toContain("'commissioned'");
  });

  it("cannot be null", () => {
    const chipId = insertChip(insertPerson());
    expect(() => fixture.db.prepare("UPDATE chips SET ebeam_mode = NULL WHERE id = ?").run(chipId)).toThrow(
      /NOT NULL/,
    );
  });
});

/**
 * 0060, which took 0026's answer off the body: whether an exposure is aligned
 * is the e-beam step's own parameter now, so a commission row is its chip.
 */
describe("a commission's own row", () => {
  it("is written naming its chip and nothing else", () => {
    const chipId = insertChip(insertPerson(), "commissioned");

    insertCommission(chipId);

    const columns = fixture.db.prepare("PRAGMA table_info(commissions)").all() as { name: string }[];
    expect(columns.map((column) => column.name)).toEqual(["id", "chip_id", "created_at"]);
  });

  /**
   * The rebuild dropped and renamed a table that two others reference, so the
   * references have to have survived it. The migration runner's own
   * foreign_key_check runs with the pragma off inside each file's transaction;
   * this asks the question on a connection that has it on.
   *
   * It inserts a booking and not only a step, because both columns that
   * reference `commissions` had to come through the rebuild and only one of
   * them is on `flow_steps`. An earlier version of this case named bookings and
   * never wrote one.
   */
  it("is still what flow_steps and bookings reference after both migrations", () => {
    const owner = insertPerson();
    const chipId = insertChip(owner, "commissioned");
    const commissionId = insertCommission(chipId);
    insertStep(chipId, 1, "etch", commissionId);
    const slotId = insertSlot(owner);
    insertBooking({ commissionId, slotId, bookedBy: owner });

    fixture.db.pragma("foreign_keys = ON");
    expect(fixture.db.pragma("foreign_key_check") as unknown[]).toEqual([]);
    expect(() => insertStep(chipId, 2, "etch", commissionId + 9000)).toThrow(/FOREIGN KEY/);
    expect(() =>
      insertBooking({ commissionId: commissionId + 9000, slotId, bookedBy: owner }),
    ).toThrow(/FOREIGN KEY/);
  });
});

describe("a commission", () => {
  it("holds at most one step of each body type, so a body with two etches is unrepresentable", () => {
    const chipId = insertChip(insertPerson(), "commissioned");
    const commissionId = insertCommission(chipId);
    insertStep(chipId, 1, "etch", commissionId);

    expect(() => insertStep(chipId, 2, "etch", commissionId)).toThrow(/UNIQUE/);
  });

  it("leaves standalone steps alone, so a flow with four etches is still four legal rows", () => {
    const chipId = insertChip(insertPerson());

    for (let position = 1; position <= 4; position += 1) insertStep(chipId, position, "etch");

    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM flow_steps WHERE chip_id = ?").get(chipId) as {
        n: number;
      }).n,
    ).toBe(4);
  });

  it("takes its members with it, so deleting the body cannot leave a stray coating behind", () => {
    const chipId = insertChip(insertPerson(), "commissioned");
    const commissionId = insertCommission(chipId);
    insertStep(chipId, 1, "resist_coating", commissionId);
    insertStep(chipId, 2, "ebeam_litho", commissionId);
    insertStep(chipId, 3, "etch", commissionId);

    fixture.db.prepare("DELETE FROM commissions WHERE id = ?").run(commissionId);

    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM flow_steps WHERE chip_id = ?").get(chipId) as {
        n: number;
      }).n,
    ).toBe(0);
  });

  it("goes with its chip, which is the one path that will ever delete a chip for real", () => {
    const chipId = insertChip(insertPerson(), "commissioned");
    insertCommission(chipId);

    fixture.db.prepare("DELETE FROM chips WHERE id = ?").run(chipId);

    expect((fixture.db.prepare("SELECT COUNT(*) AS n FROM commissions").get() as { n: number }).n).toBe(0);
  });

  it("refuses a member naming a commission that does not exist", () => {
    const chipId = insertChip(insertPerson(), "commissioned");
    expect(() => insertStep(chipId, 1, "etch", 9999)).toThrow(/FOREIGN KEY/);
  });
});

/**
 * Where the booking's uniqueness lives after 0010, which is the schema change
 * this unit is really about. 0009 put it on flow_step_id because a booking was
 * one step; a commission is three steps in one window, so one booking per
 * commission is the rule that matters and the three members are not separately
 * bookable at all.
 */
describe("what a booking names", () => {
  function scene() {
    const owner = insertPerson();
    const chipId = insertChip(owner, "commissioned");
    const commissionId = insertCommission(chipId);
    const stepId = insertStep(chipId, 1, "cvd");
    const slotId = insertSlot(owner);
    return { owner, chipId, commissionId, stepId, slotId };
  }

  it("takes a standalone step on its own", () => {
    const { stepId, slotId, owner } = scene();
    insertBooking({ flowStepId: stepId, slotId, bookedBy: owner });

    expect((fixture.db.prepare("SELECT COUNT(*) AS n FROM bookings").get() as { n: number }).n).toBe(1);
  });

  it("takes a commission on its own", () => {
    const { commissionId, slotId, owner } = scene();
    insertBooking({ commissionId, slotId, bookedBy: owner });

    expect((fixture.db.prepare("SELECT COUNT(*) AS n FROM bookings").get() as { n: number }).n).toBe(1);
  });

  it("refuses a booking that names both, which would freeze two different pieces of work", () => {
    const { stepId, commissionId, slotId, owner } = scene();

    expect(() => insertBooking({ flowStepId: stepId, commissionId, slotId, bookedBy: owner })).toThrow(
      /CHECK/,
    );
  });

  it("refuses a booking that names neither, which would consume a window on behalf of nothing", () => {
    const { slotId, owner } = scene();

    expect(() => insertBooking({ slotId, bookedBy: owner })).toThrow(/CHECK/);
  });

  it("refuses a second booking of one commission", () => {
    const { commissionId, slotId, owner } = scene();
    insertBooking({ commissionId, slotId, bookedBy: owner });

    expect(() => insertBooking({ commissionId, slotId, bookedBy: owner })).toThrow(/UNIQUE/);
  });

  /** 0009's rule, carried through the rebuild untouched. */
  it("refuses a second booking of one standalone step", () => {
    const { stepId, slotId, owner } = scene();
    insertBooking({ flowStepId: stepId, slotId, bookedBy: owner });

    expect(() => insertBooking({ flowStepId: stepId, slotId, bookedBy: owner })).toThrow(/UNIQUE/);
  });

  /**
   * The reason the pair needs no partial index. SQLite counts rows with a NULL
   * in a unique column as distinct, so every commission booking leaving
   * flow_step_id NULL costs nothing, and the same the other way.
   */
  it("admits many bookings with the column it does not name left null", () => {
    const { chipId, slotId, owner } = scene();
    for (const id of [insertCommission(chipId), insertCommission(chipId)]) {
      insertBooking({ commissionId: id, slotId, bookedBy: owner });
    }
    for (const position of [4, 5]) {
      insertBooking({ flowStepId: insertStep(chipId, position, "dicing"), slotId, bookedBy: owner });
    }

    expect((fixture.db.prepare("SELECT COUNT(*) AS n FROM bookings").get() as { n: number }).n).toBe(4);
  });

  it("keeps 0009's slot reference restricting, so closing is still the only way a window retires", () => {
    const { commissionId, slotId, owner } = scene();
    insertBooking({ commissionId, slotId, bookedBy: owner });

    expect(() => fixture.db.prepare("DELETE FROM slots WHERE id = ?").run(slotId)).toThrow(/FOREIGN KEY/);
  });

  it("keeps the sum index the remaining-minutes read uses", () => {
    const names = (
      fixture.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'bookings'")
        .all() as { name: string }[]
    ).map((row) => row.name);

    expect(names).toContain("idx_bookings_slot");
  });
});

describe("the migrated database itself", () => {
  it("passes integrity_check and has no dangling foreign key after the bookings rebuild", () => {
    expect(fixture.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });
});

/**
 * 0026 against a database that already holds commissions, which is the one
 * branch of that file no other case reaches.
 *
 * createMigratedDb builds from an empty baseline, so the `INSERT ... SELECT`
 * that carries existing rows across the rebuild runs over zero rows there and
 * could drop, duplicate or renumber every one of them without failing a thing.
 * This stops at 0025, writes the rows the old way, then runs the rest, which is
 * what createDbAtVersion's own comment says it exists for.
 */
describe("0026 against a database that was already in use", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(25);
  });

  afterEach(() => {
    old.close();
  });

  function seed(): { commissionIds: number[]; stepIds: number[]; bookingId: number } {
    const ownerId = Number(
      old.db
        .prepare(
          `INSERT INTO users (username, display_name, email, password_hash, status)
           VALUES ('designer_old', 'Designer', 'designer.old@lab.example', 'not-a-real-hash', 'active')`,
        )
        .run().lastInsertRowid,
    );
    const chipId = Number(
      old.db
        .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, '칩', 'commissioned')")
        .run(ownerId).lastInsertRowid,
    );
    // Two bodies, because one chip holding two lithography levels is the shape
    // the live database was actually in when this migration was written.
    //
    // THE IDS ARE WRITTEN OUT AND THEY ARE NOT 1 AND 2, which is the whole of
    // what makes these cases able to fail. The rebuild copies rows into a fresh
    // table, and on a fresh table an auto-assigned rowid starts at 1, so a
    // backfill that renumbered every row would hand back exactly the ids a
    // sequential seed had. Measured: with the migration's SELECT changed to
    // write NULL into `id`, a seed of 1 and 2 passed all three cases below and
    // a seed of 7 and 9 fails two of them.
    const commissionIds = [7, 9];
    for (const id of commissionIds) {
      old.db.prepare("INSERT INTO commissions (id, chip_id) VALUES (?, ?)").run(id, chipId);
    }
    const stepIds = commissionIds.flatMap((commissionId, body) =>
      ["resist_coating", "ebeam_litho", "etch"].map((stepType, within) =>
        Number(
          old.db
            .prepare(
              `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params, planned_materials)
               VALUES (?, ?, ?, ?, '{}', '{}')`,
            )
            .run(chipId, commissionId, body * 3 + within + 1, stepType).lastInsertRowid,
        ),
      ),
    );
    const slotId = Number(
      old.db
        .prepare(
          // Version 25's own columns, where an e-beam slot was a start instant.
          `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, beam_current_na)
           VALUES (?, 'ebeam_litho', '2026-12-01 05:00:00', 240, 5)`,
        )
        .run(ownerId).lastInsertRowid,
    );
    const bookingId = Number(
      old.db
        .prepare(
          `INSERT INTO bookings (flow_step_id, commission_id, slot_id, booked_by, reserved_minutes)
           VALUES (NULL, ?, ?, ?, 21)`,
        )
        .run(commissionIds[0], slotId, ownerId).lastInsertRowid,
    );
    return { commissionIds, stepIds, bookingId };
  }

  it("keeps every row that predates the column, by its id", async () => {
    const { commissionIds } = seed();

    await old.applyRest();

    expect(old.db.prepare("SELECT id FROM commissions ORDER BY id").all()).toEqual(
      commissionIds.map((id) => ({ id })),
    );
  });

  /**
   * The rebuild drops a table that two others reference, and both name it by
   * id, so a renumbering or a dropped row shows up here as a member belonging
   * to nothing or a booking covering nothing.
   */
  it("carries the members and the booking across the rebuild", async () => {
    const { commissionIds, stepIds, bookingId } = seed();

    await old.applyRest();

    expect(old.db.prepare("SELECT id, commission_id FROM flow_steps ORDER BY id").all()).toEqual(
      stepIds.map((id, index) => ({ id, commission_id: commissionIds[Math.floor(index / 3)] })),
    );
    expect(old.db.prepare("SELECT id, commission_id FROM bookings ORDER BY id").all()).toEqual([
      { id: bookingId, commission_id: commissionIds[0] },
    ]);
    expect(old.db.pragma("foreign_key_check")).toEqual([]);
  });
});

/**
 * 0060 against a database whose bodies still say which kind they asked for,
 * aligned and plain both, with members and a booking pointing at them.
 *
 * A plain DROP COLUMN, so the rows keep their ids by construction; what can go
 * wrong is SQLite refusing the drop because something names the column, and
 * that refusal would roll the file back and fail this case.
 */
describe("0060 against a database that was already in use", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(59);
  });

  afterEach(() => {
    old.close();
  });

  function seed() {
    const ownerId = Number(
      old.db
        .prepare(
          `INSERT INTO users (username, display_name, email, password_hash, status)
           VALUES ('designer_old', 'Designer', 'designer.old@lab.example', 'not-a-real-hash', 'active')`,
        )
        .run().lastInsertRowid,
    );
    const chipId = Number(
      old.db
        .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, '칩', 'commissioned')")
        .run(ownerId).lastInsertRowid,
    );
    const bodies = [
      { id: 7, kind: "aligned" },
      { id: 9, kind: "plain" },
    ];
    for (const body of bodies) {
      old.db
        .prepare("INSERT INTO commissions (id, chip_id, exposure_kind) VALUES (?, ?, ?)")
        .run(body.id, chipId, body.kind);
    }
    const stepIds = bodies.flatMap((body, at) =>
      ["resist_coating", "ebeam_litho", "etch"].map((stepType, within) =>
        Number(
          old.db
            .prepare(
              `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params, planned_materials)
               VALUES (?, ?, ?, ?, '{}', '{}')`,
            )
            .run(chipId, body.id, at * 3 + within + 1, stepType).lastInsertRowid,
        ),
      ),
    );
    const slotId = Number(
      old.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na)
           VALUES (?, 'ebeam_litho', '2026-12-01', 240, 5)`,
        )
        .run(ownerId).lastInsertRowid,
    );
    const bookingId = Number(
      old.db
        .prepare(
          `INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes)
           VALUES (?, ?, ?, 21)`,
        )
        .run(bodies[0].id, slotId, ownerId).lastInsertRowid,
    );
    return { bodies, stepIds, bookingId };
  }

  it("takes the column away and keeps every body, its members and its booking", async () => {
    const { bodies, stepIds, bookingId } = seed();

    await old.applyRest();

    const columns = old.db.prepare("PRAGMA table_info(commissions)").all() as { name: string }[];
    expect(columns.map((column) => column.name)).not.toContain("exposure_kind");
    expect(old.db.prepare("SELECT id FROM commissions ORDER BY id").all()).toEqual(
      bodies.map((body) => ({ id: body.id })),
    );
    expect(old.db.prepare("SELECT id, commission_id FROM flow_steps ORDER BY id").all()).toEqual(
      stepIds.map((id, index) => ({ id, commission_id: bodies[Math.floor(index / 3)].id })),
    );
    expect(old.db.prepare("SELECT id, commission_id FROM bookings").all()).toEqual([
      { id: bookingId, commission_id: bodies[0].id },
    ]);
    expect(old.db.pragma("foreign_key_check")).toEqual([]);
    expect(old.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});
