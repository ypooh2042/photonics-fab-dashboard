import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearEquipmentOwner,
  clearEquipmentOwnerships,
  defaultInChargeFor,
  equipmentOf,
  listEquipmentOwners,
  nameEquipmentOwner,
  ownersFor,
  type EquipmentOwner,
} from "./equipment-owners";
import type { UserId } from "./ids";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The 담당자 roster, and the one thing about it that is worth more than every
 * case below put together: it hands out nothing.
 */

let fixture: MigratedDb;

function insertPerson(username: string, status = "active"): UserId {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', ?)`,
      )
      .run(
        status === "deleted" ? null : username,
        `이름 ${username}`,
        `Person ${username}`,
        `${username}@lab.example`,
        status,
      ).lastInsertRowid,
  ) as UserId;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the roster", () => {
  /**
   * The exact object matters, and the field that is not in it matters most.
   * This list is handed to a client component, so every row of it reaches the
   * browser of every reader of the slots page. An address here would be one
   * for everybody the lab has ever named, shown to nobody.
   */
  it("gives each person their machines in registry order, and carries no address", () => {
    const owner = insertPerson("owner_one");
    nameEquipmentOwner(fixture.db, "dicing", owner, owner);
    nameEquipmentOwner(fixture.db, "ebeam_litho", owner, owner);

    expect(listEquipmentOwners(fixture.db)).toEqual([
      {
        userId: owner,
        displayName: "이름 owner_one",
        displayNameEn: "Person owner_one",
        equipment: ["ebeam_litho", "dicing"],
      },
    ]);
  });

  it("is empty until the admin names somebody", () => {
    insertPerson("designer_one");

    expect(listEquipmentOwners(fixture.db)).toEqual([]);
  });

  /**
   * Not the attribution join 0002 governs, and the distinction is the whole
   * reason this case exists. A retired person keeps their name on the slot they
   * were named on; what they stop being is somebody the lab can name today.
   */
  it("leaves a retired account out, where a slot's own owner join keeps it", () => {
    const owner = insertPerson("owner_one");
    nameEquipmentOwner(fixture.db, "cvd", owner, owner);
    clearEquipmentOwnerships(fixture.db, owner);
    fixture.db
      .prepare(
        `UPDATE users SET username = NULL, password_hash = NULL, status = 'deleted',
                          deleted_at = datetime('now') WHERE id = ?`,
      )
      .run(owner);

    expect(listEquipmentOwners(fixture.db)).toEqual([]);
    expect(
      fixture.db.prepare("SELECT display_name, email FROM users WHERE id = ?").get(owner),
    ).toEqual({ display_name: "이름 owner_one", email: "owner_one@lab.example" });
  });

  it("keeps a suspended account, because a suspension is not a departure", () => {
    const owner = insertPerson("owner_one", "suspended");
    nameEquipmentOwner(fixture.db, "cvd", owner, owner);

    expect(listEquipmentOwners(fixture.db).map((row) => row.userId)).toEqual([owner]);
  });

  it("drops every machine at once when an account is retired", () => {
    const owner = insertPerson("owner_one");
    nameEquipmentOwner(fixture.db, "cvd", owner, owner);
    nameEquipmentOwner(fixture.db, "ebeam_litho", owner, owner);

    clearEquipmentOwnerships(fixture.db, owner);

    expect(
      fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_owners").get(),
    ).toEqual({ n: 0 });
  });

  it("takes one machine off somebody and leaves their others alone", () => {
    const owner = insertPerson("owner_one");
    nameEquipmentOwner(fixture.db, "cvd", owner, owner);
    nameEquipmentOwner(fixture.db, "ebeam_litho", owner, owner);

    clearEquipmentOwner(fixture.db, "cvd", owner);

    expect(equipmentOf(listEquipmentOwners(fixture.db), owner)).toEqual(["ebeam_litho"]);
  });
});

const ROSTER: readonly EquipmentOwner[] = [
  {
    userId: 1 as UserId,
    displayName: "하나",
    displayNameEn: null,
    equipment: ["cvd"],
  },
  {
    userId: 2 as UserId,
    displayName: "둘",
    displayNameEn: null,
    equipment: ["ebeam_litho"],
  },
  {
    userId: 3 as UserId,
    displayName: "셋",
    displayNameEn: null,
    equipment: ["ebeam_litho", "dicing"],
  },
];

describe("who a new slot names", () => {
  it("names the one person a sole-owner machine holds", () => {
    expect(defaultInChargeFor(ROSTER, "cvd")).toBe(1);
    expect(defaultInChargeFor(ROSTER, "dicing")).toBe(3);
  });

  /**
   * `이빔 공정의 경우는 여러 명 지정이 가능.` Two named people is two answers,
   * so the rule has none and the slot opens with nobody on it. Picking the first
   * would be the form inventing a decision the lab did not make.
   */
  it("names nobody on a machine two people are named for", () => {
    expect(defaultInChargeFor(ROSTER, "ebeam_litho")).toBeNull();
  });

  /**
   * THE CASE UNIT 203 TURNED OVER, AND THE ONE WORTH READING THE OLD ONE
   * AGAINST. This file used to assert that `ebeam_litho` answers null off a
   * roster shaped exactly like this one, because the step type is allowed
   * several owners. Being allowed several is a rule about what the admin may
   * write; one written name is still one answer. The old reading left every
   * placed e-beam window with nobody named while one person stood behind the
   * machine, and nobody named is what the per-row read proof turns on, so a
   * booked window could not be read by the person who owns the equipment.
   */
  it("names the one person a several-owner machine actually holds", () => {
    const one = ROSTER.filter((row) => row.userId !== 3);

    expect(defaultInChargeFor(one, "ebeam_litho")).toBe(2);
  });

  it("names nobody on a machine the lab has named nobody for", () => {
    expect(defaultInChargeFor([], "cvd")).toBeNull();
    expect(defaultInChargeFor([], "ebeam_litho")).toBeNull();
  });

  it("splits the roster into this machine's people and everybody else", () => {
    expect(ownersFor(ROSTER, "ebeam_litho").map((row) => row.userId)).toEqual([2, 3]);
    expect(ownersFor(ROSTER, "cvd").map((row) => row.userId)).toEqual([1]);
  });
});

/**
 * THE ONE THIS UNIT COULD BREAK SILENTLY.
 *
 * `특별히 슬롯 권한이 있는 것은 아니므로 권한 변경은 불필요.` Naming somebody
 * for every machine the lab owns is an attribution and a contact, and a person
 * holding all three still cannot open or edit a 공정 슬롯. Driven through the
 * real write path rather than asserted, because the refusal has to come from
 * the code a request actually reaches.
 */
describe("what the roster confers", () => {
  it("leaves somebody named for every machine unable to open or edit a slot", async () => {
    process.env.DB_PATH = fixture.dbPath;
    vi.resetModules();
    const slots = await import("./slots");

    const person = insertPerson("owner_one");
    for (const stepType of ["ebeam_litho", "cvd", "dicing"] as const) {
      nameEquipmentOwner(fixture.db, stepType, person, person);
    }
    const caller = {
      userId: person,
      username: "owner_one",
      displayName: "이름 owner_one",
      displayNameEn: "Person owner_one",
      status: "active",
      office: "none",
      // What the roster did not change, and the only thing either call below reads.
      isSlotOperator: false,
    } as unknown as ActiveCaller;

    expect(() =>
      slots.runSlotCommand(caller, {
        type: "open",
        stepType: "cvd",
        schedule: { kind: "unrationed", onDate: "2026-11-24" },
        beamCurrentNa: null,
        ebeamLoadingCount: null,
        operatorMemo: null,
        requirementSet: null,
        inChargeUserId: person,
      }),
    ).toThrow(/forbidden/);

    const operator = insertPerson("op_one");
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(
      operator,
      operator,
    );
    const slotId = Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date,
                              beam_current_na, requirement_set)
           VALUES (?, 'cvd', NULL, '2026-11-24', NULL, NULL)`,
        )
        .run(operator).lastInsertRowid,
    );

    expect(() =>
      slots.runSlotCommand(caller, {
        type: "edit",
        slotId: slotId as never,
        stepType: "cvd",
        schedule: { kind: "unrationed", onDate: "2026-11-25" },
        beamCurrentNa: null,
        ebeamLoadingCount: null,
        operatorMemo: null,
        requirementSet: null,
        inChargeUserId: null,
      }),
    ).toThrow(/forbidden/);

    expect(
      fixture.db.prepare("SELECT on_date FROM slots WHERE id = ?").get(slotId),
    ).toEqual({ on_date: "2026-11-24" });
    delete process.env.DB_PATH;
  });

  /**
   * The structural half, which no behavioural case can reach. session.ts is
   * where a request becomes a caller, and every capability on this surface is a
   * field it puts there. A table it never reads cannot become one by accident,
   * so this is the check that stops the next unit from adding the field that
   * would make every case above meaningless.
   */
  it("is invisible to the module that decides what a caller may do", () => {
    const session = readFileSync(path.join(import.meta.dirname, "session.ts"), "utf8");

    expect(session).not.toMatch(/equipment_owners|equipment-owners/);
    expect(session).toContain("slot_operator_grants");
  });
});
