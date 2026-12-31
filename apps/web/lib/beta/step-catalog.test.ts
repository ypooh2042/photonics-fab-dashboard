import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { ActiveCaller, CatalogEditorCaller } from "./session";
import { CATALOG_KEYS, type CatalogOptionId } from "./step-registry";
import { seenNow, type SeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The option rows against a real migrated database, because the two partial
 * unique indexes and the spin curve CHECK are the behavior under test and a
 * hand-built table would not carry them.
 *
 * The claim these cases exist to defend is that the lab's process history
 * survives everything the process manager can do to the list. An entry a step
 * names is never erased however the manager asks for it to go, it still says
 * what it was called years later, and registering its name again brings back
 * the row the steps point at rather than a second one beside it.
 */

type Modules = {
  addCatalogOption: typeof import("./step-catalog").addCatalogOption;
  deleteCatalogOption: SeenNow["deleteCatalogOption"];
  renameCatalogOption: SeenNow["renameCatalogOption"];
  countOptionReferences: typeof import("./step-catalog").countOptionReferences;
  setDeveloperResists: typeof import("./step-catalog").setDeveloperResists;
  storeCatalogImage: SeenNow["storeCatalogImage"];
  offeredOptions: typeof import("./step-catalog").offeredOptions;
  resolveOptions: typeof import("./step-catalog").resolveOptions;
  newCatalogOptionSchema: typeof import("./step-catalog").newCatalogOptionSchema;
  renameCatalogOptionSchema: typeof import("./step-catalog").renameCatalogOptionSchema;
};

let fixture: MigratedDb;
let mod: Modules;
let admin: CatalogEditorCaller;
let designer: ActiveCaller;

function insertUser(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function caller(username: string, office: "admin" | "none") {
  return {
    userId: insertUser(username),
    username,
    displayName: `Person ${username}`,
    displayNameEn: null,
    status: "active",
    office,
    isSlotOperator: false,
  };
}

function labelsOffered(key: "cleaning_chemistry" | "resist"): string[] {
  return mod.offeredOptions(designer)[key].map((item) => item.label);
}

function rowCount(): number {
  return (fixture.db.prepare("SELECT COUNT(*) AS n FROM step_catalog_options").get() as { n: number }).n;
}

function add(label: string, overrides: Record<string, unknown> = {}) {
  return mod.addCatalogOption(
    admin,
    mod.newCatalogOptionSchema.parse({ catalogKey: "cleaning_chemistry", label, ...overrides }),
  ).option;
}

/**
 * One stored step that names one option, which is what makes an entry's row
 * worth keeping.
 *
 * Written straight into the table rather than through flows.ts, because what is
 * under test is which rows a delete may take and a step is scene-setting here.
 * OPTION_REFERENCE_SOURCES names this column, and
 * schema-catalog-delete.test.ts is what fails if a later materials column goes
 * uncounted.
 *
 * It was a published condition until 0029 withdrew that table. A step is the
 * same fact for this module: a record naming an option, counted through the
 * same json_tree scan.
 */
let recordsWritten = 0;

function recordNaming(optionId: CatalogOptionId): void {
  recordsWritten += 1;
  fixture.db
    .prepare(
      `INSERT INTO chips (id, owner_user_id, name, ebeam_mode)
       VALUES (?, ?, ?, 'self_run')`,
    )
    .run(recordsWritten, admin.userId, `칩 ${recordsWritten}`);
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
       VALUES (?, 1, 'cleaning', '{"durationS":60}', json_object('cleaning_chemistry', ?))`,
    )
    .run(recordsWritten, optionId);
}

/**
 * One chip whose substrate column names one option, which is the record 0046
 * made and no step has to carry.
 */
function chipMadeOf(optionId: CatalogOptionId): void {
  recordsWritten += 1;
  fixture.db
    .prepare(
      `INSERT INTO chips (id, owner_user_id, name, ebeam_mode, substrate)
       VALUES (?, ?, ?, 'self_run', json_object('kind', 'listed', 'optionId', ?))`,
    )
    .run(recordsWritten, admin.userId, `칩 ${recordsWritten}`, optionId);
}

function rename(
  id: CatalogOptionId,
  label: string,
  labelEn?: string,
  details?: Record<string, unknown>,
) {
  return mod.renameCatalogOption(
    admin,
    id,
    mod.renameCatalogOptionSchema.parse({ label, labelEn, details }),
  );
}

/** The delete as the page sends it: the entry's own name off the row. */
function deleteEntry(option: { id: CatalogOptionId; label: string }) {
  return mod.deleteCatalogOption(admin, option.id, option.label);
}

/**
 * The code, not the class. vi.resetModules gives the module under test its own
 * copy of errors.ts, so an instanceof check compares two different AccountError
 * constructors and fails on a refusal that is working. The code is what callers
 * and STATUS_FOR branch on, so it is the contract worth asserting anyway.
 */
function expectRefusal(act: () => unknown, code: AccountErrorCode): void {
  try {
    act();
  } catch (error) {
    expect((error as { code: AccountErrorCode }).code).toBe(code);
    return;
  }
  expect.unreachable(`expected a ${code} refusal`);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const catalog = await import("./step-catalog");
  mod = {
    addCatalogOption: catalog.addCatalogOption,
    ...seenNow(fixture.db, catalog, await import("./catalog-files")),
    countOptionReferences: catalog.countOptionReferences,
    setDeveloperResists: catalog.setDeveloperResists,
    offeredOptions: catalog.offeredOptions,
    resolveOptions: catalog.resolveOptions,
    newCatalogOptionSchema: catalog.newCatalogOptionSchema,
    renameCatalogOptionSchema: catalog.renameCatalogOptionSchema,
  };
  recordsWritten = 0;
  admin = caller("verify_admin", "admin") as unknown as CatalogEditorCaller;
  designer = caller("verify_designer", "none") as unknown as ActiveCaller;
});

afterEach(() => {
  fixture.close();
});

describe("adding an entry", () => {
  it("puts it in the designer's choices with no deploy, which is the whole point", () => {
    expect(labelsOffered("cleaning_chemistry")).toEqual([]);

    add("피라냐", { labelEn: "Piranha" });

    expect(labelsOffered("cleaning_chemistry")).toEqual(["피라냐"]);
  });

  it("stores a blank English name as no English name, so absent has one spelling", () => {
    expect(add("아세톤", { labelEn: "   " }).labelEn).toBeNull();
  });

  it("trims what the manager typed, so a stray space cannot make a second entry", () => {
    expect(add("  NMP  ").label).toBe("NMP");
  });

  it("records who added it, as the person rather than the account", () => {
    const option = add("피라냐");

    const row = fixture.db
      .prepare("SELECT created_by_user_id AS id FROM step_catalog_options WHERE id = ?")
      .get(option.id) as { id: number };
    expect(row.id).toBe(admin.userId);
  });
});

describe("the list the page renders", () => {
  it("offers every catalog, including the ones nobody has filled yet", () => {
    const listing = mod.offeredOptions(admin);

    expect(Object.keys(listing).sort()).toEqual([...CATALOG_KEYS].sort());
    expect(listing.slurry).toEqual([]);
  });
});

describe("two entries that would read the same", () => {
  it("refuses a second listed entry with the same name in the same catalog", () => {
    add("피라냐");

    expectRefusal(() => add("피라냐"), "catalog_option_exists");
    expect(rowCount()).toBe(1);
  });

  it("refuses one whose English name collides with a listed English name, ignoring case", () => {
    add("피라냐", { labelEn: "Piranha" });

    expectRefusal(() => add("피라냐2", { labelEn: "piranha" }), "catalog_option_exists");
  });

  it("refuses one whose primary name collides with a listed English name, which is what the fallback makes equal", () => {
    add("피라냐", { labelEn: "Piranha" });

    expectRefusal(() => add("Piranha"), "catalog_option_exists");
  });

  it("allows the same name in a different catalog, because the catalogs are different questions", () => {
    add("피라냐");

    expect(() =>
      mod.addCatalogOption(
        admin,
        mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "피라냐" }),
      ),
    ).not.toThrow();
  });
});

describe("deleting an entry nothing has used", () => {
  it("takes the row with it, because there is no record to keep", () => {
    const option = add("피라냐", { labelEn: "Piranha" });

    expect(deleteEntry(option).outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });
    expect(labelsOffered("cleaning_chemistry")).toEqual([]);
    expect(rowCount()).toBe(0);
  });

  /**
   * The id is free to be handed out again, because an erase only happens when
   * nothing holds it. That is the whole weight OPTION_REFERENCE_SOURCES
   * carries: a column that records a use and is not counted there would let one
   * id come to mean two materials.
   */
  it("frees the name completely, so the next add is a fresh entry rather than a revival", () => {
    deleteEntry(add("피라냐"));

    const again = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "cleaning_chemistry", label: "피라냐" }),
    );

    expect(again.revived).toBe(false);
    expect(rowCount()).toBe(1);
  });
});

describe("deleting an entry a record names", () => {
  it("keeps the row and only takes it off the list", () => {
    const option = add("피라냐", { labelEn: "Piranha" });
    recordNaming(option.id);

    expect(deleteEntry(option).outcome).toEqual({ kind: "archived", referenceCount: 1, stranded: [] });
    expect(labelsOffered("cleaning_chemistry")).toEqual([]);
    expect(rowCount()).toBe(1);
  });

  it("still says what the entry was called, which is what a recorded step needs", () => {
    const option = add("피라냐", { labelEn: "Piranha" });
    recordNaming(option.id);
    deleteEntry(option);

    const resolved = mod.resolveOptions([option.id]).get(option.id);

    expect(resolved?.label).toBe("피라냐");
    expect(resolved?.labelEn).toBe("Piranha");
    expect(resolved?.retiredAt).not.toBeNull();
  });

  it("answers for more ids than one statement binds, whichever run each is in", () => {
    const insert = fixture.db.prepare(
      "INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id) VALUES ('metal', ?, '{}', ?)",
    );
    const ids = Array.from({ length: 1801 }, (_, index) => Number(insert.run(`금속 ${index}`, admin.userId).lastInsertRowid));
    const resolved = mod.resolveOptions([...ids, 987_654] as never);
    expect(resolved.size).toBe(1801);
    expect([0, 899, 900, 1800].map((at) => resolved.get(ids[at] as never)?.label)).toEqual(
      ["금속 0", "금속 899", "금속 900", "금속 1800"],
    );
    expect(mod.resolveOptions([]).size).toBe(0);
  });

  /**
   * THE CHIP NAMES ITS SUBSTRATE AND NO STEP HAS TO. 0046 moved the substrate
   * off the prep step and onto the chip, because `기판 없는 칩은 없다` and a
   * flow is born empty, so the only record of what a chip is made of can be
   * `chips.substrate`. A delete that counts steps and not chips therefore
   * erases the row out from under the one column that holds the answer, and the
   * chip's substrate box is left naming an id no row carries.
   *
   * Reached by the ordinary route and not by a contrived one. Every chip
   * created through `create_chip` fills this column, and a chip whose flow has
   * no prep step yet is the state every chip is in for its first minutes.
   */
  it("keeps the row a chip names as its substrate, with no step naming it", () => {
    const option = add("BF33", { catalogKey: "substrate", labelEn: "BF33" });
    chipMadeOf(option.id);

    expect(mod.countOptionReferences(fixture.db, option.id)).toBe(1);
    expect(deleteEntry(option).outcome).toEqual({ kind: "archived", referenceCount: 1, stranded: [] });
    expect(rowCount()).toBe(1);
  });

  /**
   * The typed arm of the same column, which names no row and so holds nothing
   * back. `offersTypedChoice("substrate")` is true, so this is a value the box
   * really carries, and counting it would report an entry as used by a chip
   * that named a word instead.
   */
  it("counts nothing for a substrate a designer typed into the chip", () => {
    const option = add("BF33", { catalogKey: "substrate" });
    fixture.db
      .prepare(
        `INSERT INTO chips (id, owner_user_id, name, ebeam_mode, substrate)
         VALUES (900, ?, '타이핑한 칩', 'self_run', json_object('kind', 'typed', 'text', 'BF33'))`,
      )
      .run(admin.userId);

    expect(mod.countOptionReferences(fixture.db, option.id)).toBe(0);
  });

  it("records who took it off the list", () => {
    const option = add("피라냐");
    recordNaming(option.id);
    deleteEntry(option);

    const row = fixture.db
      .prepare("SELECT retired_by_user_id AS id FROM step_catalog_options WHERE id = ?")
      .get(option.id) as { id: number };
    expect(row.id).toBe(admin.userId);
  });

  it("counts nothing for a name a designer typed, because it names no row at all", () => {
    const option = add("피라냐", { labelEn: "Piranha" });
    fixture.db
      .prepare(
        `INSERT INTO chips (id, owner_user_id, name, ebeam_mode) VALUES (99, ?, '칩 99', 'self_run')`,
      )
      .run(admin.userId);
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
         VALUES (99, 1, 'cleaning', '{}', ?)`,
      )
      .run(JSON.stringify({ cleaning_chemistry: { kind: "typed", text: "피라냐" } }));

    expect(mod.countOptionReferences(fixture.db, option.id)).toBe(0);
    expect(deleteEntry(option).outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });
  });

  it("counts every record that names it, across both columns that can", () => {
    const option = add("피라냐");
    recordNaming(option.id);
    recordNaming(option.id);

    expect(mod.countOptionReferences(fixture.db, option.id)).toBe(2);
    expect(deleteEntry(option).outcome).toEqual({ kind: "archived", referenceCount: 2, stranded: [] });
  });
});

describe("what a delete refuses", () => {
  it("refuses a name that is not the entry's, and leaves the entry on the list", () => {
    const option = add("피라냐");

    for (const sent of ["", "   ", "삭제합니다.", "Delete 피라냐.", "피라냐 2", "피라", "true", "confirm"]) {
      expectRefusal(() => mod.deleteCatalogOption(admin, option.id, sent), "confirmation_name_mismatch");
    }
    expect(labelsOffered("cleaning_chemistry")).toEqual(["피라냐"]);
  });

  it("accepts either stored name, because the manager may be reading either", () => {
    const sentEnglish = add("피라냐", { labelEn: "Piranha" });
    expect(mod.deleteCatalogOption(admin, sentEnglish.id, "Piranha").outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });

    const sentKorean = add("피라냐", { labelEn: "Piranha" });
    expect(mod.deleteCatalogOption(admin, sentKorean.id, "피라냐").outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });
  });

  it("answers an id that names no entry as an entry that moved", () => {
    expectRefusal(
      () => mod.deleteCatalogOption(admin, 9999 as CatalogOptionId, "x"),
      "catalog_entry_changed",
    );
  });

  it("answers not found for an entry already off the list, which no page offers", () => {
    const option = add("피라냐");
    recordNaming(option.id);
    deleteEntry(option);

    expectRefusal(() => deleteEntry(option), "not_found");
  });
});

describe("registering a name that an archived entry holds", () => {
  it("brings that row back rather than making a second one, so the records stay joined", () => {
    const first = add("피라냐", { labelEn: "Piranha" });
    recordNaming(first.id);
    deleteEntry(first);

    const again = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "cleaning_chemistry", label: "피라냐" }),
    );

    expect(again.revived).toBe(true);
    expect(again.option.id).toBe(first.id);
    expect(again.option.retiredAt).toBeNull();
    expect(labelsOffered("cleaning_chemistry")).toEqual(["피라냐"]);
    expect(rowCount()).toBe(1);
  });

  it("clears who took it off along with the date, which the table requires", () => {
    const option = add("피라냐");
    recordNaming(option.id);
    deleteEntry(option);

    add("피라냐");

    const row = fixture.db
      .prepare("SELECT retired_by_user_id AS id FROM step_catalog_options WHERE id = ?")
      .get(option.id) as { id: number | null };
    expect(row.id).toBeNull();
  });

  it("takes the English name the manager typed this time", () => {
    const option = add("피라냐", { labelEn: "Piranha" });
    recordNaming(option.id);
    deleteEntry(option);

    const again = add("피라냐", { labelEn: "Piranha mix" });

    expect(again.id).toBe(option.id);
    expect(again.labelEn).toBe("Piranha mix");
  });

  it("drops the English name when the manager leaves the box blank, because a name is what they typed", () => {
    const option = add("피라냐", { labelEn: "Piranha" });
    recordNaming(option.id);
    deleteEntry(option);

    expect(add("피라냐").labelEn).toBeNull();
  });

  /**
   * The other half of that split. A curve is a measurement rather than an
   * identity, and a manager registering a name to bring a resist back is not
   * retyping one, so a blank box must not erase what somebody spun.
   */
  it("keeps a measured spin curve the registration did not carry", () => {
    const resist = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({
        catalogKey: "resist",
        label: "ZEP520A",
        spinCurve: [
          { rpm: 2000, thicknessNm: 450 },
          { rpm: 4000, thicknessNm: 300 },
        ],
      }),
    ).option;
    recordNaming(resist.id);
    mod.deleteCatalogOption(admin, resist.id, "ZEP520A");

    const again = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "ZEP520A" }),
    ).option;

    expect(again.id).toBe(resist.id);
    expect(again.spinCurve).toHaveLength(2);
  });

  /**
   * Two archived rows can hold one name, and this is the path that makes it:
   * a listed entry is renamed onto an archived one's name and then deleted
   * itself. The newest archiving is the one that comes back.
   */
  it("brings back the newest of two archived rows holding one name", () => {
    const first = add("피라냐");
    recordNaming(first.id);
    deleteEntry(first);
    const second = add("아세톤");
    rename(second.id, "피라냐");
    recordNaming(second.id);
    deleteEntry({ id: second.id, label: "피라냐" });

    const again = add("피라냐");

    expect(again.id).toBe(second.id);
    expect(rowCount()).toBe(2);
  });

  it("is a plain add for a name only a listed entry in another catalog holds", () => {
    const added = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "피라냐" }),
    );

    expect(added.revived).toBe(false);
  });
});

describe("renaming an entry", () => {
  it("changes what it is called on the row the records point at", () => {
    const option = add("피라냐", { labelEn: "Piranha" });

    const renamed = rename(option.id, "피라냐 3:1", "Piranha 3:1");

    expect(renamed.id).toBe(option.id);
    expect(labelsOffered("cleaning_chemistry")).toEqual(["피라냐 3:1"]);
    expect(mod.resolveOptions([option.id]).get(option.id)?.labelEn).toBe("Piranha 3:1");
  });

  it("clears the English name when the box is emptied, so absent keeps one spelling", () => {
    const option = add("피라냐", { labelEn: "Piranha" });

    expect(rename(option.id, "피라냐", "  ").labelEn).toBeNull();
  });

  it("is refused when another listed entry already reads that way", () => {
    add("피라냐");
    const other = add("아세톤");

    expectRefusal(() => rename(other.id, "피라냐"), "catalog_option_exists");
    expect(labelsOffered("cleaning_chemistry")).toEqual(["아세톤", "피라냐"]);
  });

  /**
   * The archived half is unconstrained on purpose, so this is legal and the two
   * coexist. The archived row is still what that name brings back, which is
   * what the next case pins.
   */
  it("is allowed onto an archived entry's name, leaving both rows", () => {
    const archived = add("피라냐");
    recordNaming(archived.id);
    deleteEntry(archived);
    const other = add("아세톤");

    expect(() => rename(other.id, "피라냐")).not.toThrow();
    expect(rowCount()).toBe(2);
  });

  it("does not make that name bring back the renamed entry instead of the archived one", () => {
    const archived = add("피라냐");
    recordNaming(archived.id);
    deleteEntry(archived);
    const other = add("아세톤");
    rename(other.id, "피라냐 2");
    recordNaming(other.id);
    mod.deleteCatalogOption(admin, other.id, "피라냐 2");

    const again = add("피라냐");

    expect(again.id).toBe(archived.id);
  });

  /**
   * The only way a manager can correct a number they typed. Without it an etch
   * rate with a digit missing could only be fixed by deleting the entry and
   * adding it back, which is a different row whenever nothing had used it yet.
   */
  it("writes the fields the manager edited, and clears a box they emptied", () => {
    const mask = mod.addCatalogOption(admin, mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "AZ5214" })).option;
    const recipe = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({
        catalogKey: "etch_chemistry",
        label: "SiN_DH",
        details: { etches: "SiN", selectivities: [{ resist: { kind: "listed", optionId: mask.id } }], rfPowerW: 50 },
      }),
    ).option;

    const edited = mod.renameCatalogOption(
      admin,
      recipe.id,
      mod.renameCatalogOptionSchema.parse({
        label: "SiN_DH",
        details: { etches: "SiN", selectivities: [{ resist: { kind: "typed", text: "AZ5214" }, ratio: 2 }] },
      }),
    );

    expect(edited.details).toEqual({
      etches: "SiN",
      selectivities: [{ resist: { kind: "typed", text: "AZ5214" }, ratio: 2 }],
    });
  });

  it("refuses a field that belongs to another catalog, read off the row rather than the request", () => {
    const recipe = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "etch_chemistry", label: "SiN_DH" }),
    ).option;

    expectRefusal(() => rename(recipe.id, "SiN_DH", undefined, { fixedThicknessNm: 300 }), "invalid_input");
    expect(mod.resolveOptions([recipe.id]).get(recipe.id)?.label).toBe("SiN_DH");
  });

  it("answers not found for an entry that is off the list", () => {
    const option = add("피라냐");
    recordNaming(option.id);
    deleteEntry(option);

    expectRefusal(() => rename(option.id, "피라냐 3:1"), "not_found");
  });
});

describe("which resists a developer develops", () => {
  function addIn(catalogKey: "resist" | "developer", label: string) {
    return mod.addCatalogOption(admin, mod.newCatalogOptionSchema.parse({ catalogKey, label })).option;
  }

  function pair(developerId: CatalogOptionId, resistIds: CatalogOptionId[]) {
    return mod.setDeveloperResists(admin, developerId, { resistIds });
  }

  function pairedOf(id: CatalogOptionId): readonly number[] {
    return mod.offeredOptions(designer).developer.find((option) => option.id === id)?.pairedResistIds ?? [];
  }

  it("comes back on the entry, which is what narrows an exposure step's box", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");

    pair(developer.id, [zep.id]);

    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });

  it("is empty until somebody states it, which every reader takes as every resist", () => {
    expect(pairedOf(addIn("developer", "ZED-N50").id)).toEqual([]);
  });

  it("replaces the set rather than adding to it, because the manager is answering one question", () => {
    const zep = addIn("resist", "ZEP520A");
    const pmma = addIn("resist", "PMMA A4");
    const developer = addIn("developer", "ZED-N50");
    pair(developer.id, [zep.id, pmma.id]);

    pair(developer.id, [pmma.id]);

    expect(pairedOf(developer.id)).toEqual([pmma.id]);
  });

  it("ignores a resist named twice, so a double tick is one row", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");

    expect(pair(developer.id, [zep.id, zep.id])).toEqual([zep.id]);
    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });

  it("refuses an id out of a catalog that is not resist, which no foreign key could", () => {
    const chemistry = add("피라냐");
    const developer = addIn("developer", "ZED-N50");

    expectRefusal(() => pair(developer.id, [chemistry.id]), "catalog_choice_unlisted");
    expect(pairedOf(developer.id)).toEqual([]);
  });

  it("refuses to state a pairing on an entry that is not a developer", () => {
    const zep = addIn("resist", "ZEP520A");

    expectRefusal(() => pair(zep.id, [zep.id]), "not_found");
  });

  /**
   * A pairing is configuration rather than a record of use, which is the whole
   * reason OPTION_REFERENCE_SOURCES leaves this table out. A resist that only a
   * pairing names is a resist nothing has been run with, so it goes, and the
   * statement about it goes with it.
   */
  it("does not keep a resist's row alive, and goes with the resist when it is erased", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    pair(developer.id, [zep.id]);

    expect(mod.deleteCatalogOption(admin, zep.id, "ZEP520A").outcome).toEqual({
      kind: "erased",
      unpaired: [{ label: "ZED-N50", labelEn: null }],
      stranded: [],
    });
    expect(pairedOf(developer.id)).toEqual([]);
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM developer_resists").get() as { n: number }).n,
    ).toBe(0);
  });

  /**
   * D21. Erasing a resist empties the pairing of any developer that named only
   * it, and an empty pairing is read by developersFor as every resist, so that
   * developer silently reopens to the whole list. The manager was told
   * `<resist> · 삭제했습니다.` and nothing else. These four say who the outcome
   * names, and the test above says the name reaches the one case the ledger
   * reproduced.
   *
   * It is the names and not a count, because the manager's next question is
   * which developer to go and re-pair and a figure does not answer it.
   */
  it("names every developer the erase leaves with nothing, in label order", () => {
    const az = addIn("resist", "AZ5214E");
    const second = addIn("developer", "AZ400K");
    const first = addIn("developer", "AZ351");
    pair(second.id, [az.id]);
    pair(first.id, [az.id]);

    expect(mod.deleteCatalogOption(admin, az.id, "AZ5214E").outcome).toEqual({
      kind: "erased",
      unpaired: [
        { label: "AZ351", labelEn: null },
        { label: "AZ400K", labelEn: null },
      ],
      // Both are reopened rather than stranded, and the subtraction in
      // catalog-lifecycle.ts is what keeps them out of the second sentence.
      stranded: [],
    });
  });

  it("leaves out a developer that still has another resist, whose box only narrows", () => {
    const az = addIn("resist", "AZ5214E");
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    pair(developer.id, [az.id, zep.id]);

    expect(mod.deleteCatalogOption(admin, az.id, "AZ5214E").outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });
    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });

  /**
   * D194, WHICH IS D21 READ OFF THE OTHER ARM. An archived resist keeps its
   * pairing rows, which setDeveloperResists says why, so nothing reopens; what
   * happens instead is that the rows point at a resist no new step can choose,
   * and the developer is offered against nothing. The pairing is untouched,
   * which is the half that is correct and is asserted here beside the report.
   */
  it("names the developer an archive leaves reachable from no resist anybody can pick", () => {
    const az = addIn("resist", "AZ5214E");
    const developer = addIn("developer", "AZ400K");
    pair(developer.id, [az.id]);
    recordNaming(az.id);

    expect(mod.deleteCatalogOption(admin, az.id, "AZ5214E").outcome).toEqual({
      kind: "archived",
      referenceCount: 1,
      stranded: [{ label: "AZ400K", labelEn: null }],
    });
    expect(pairedOf(developer.id)).toEqual([az.id]);
  });

  /**
   * The join is what this needs and `developersLeftUnpaired` does not have.
   * This developer has a second pairing, so it is not unpaired by anything;
   * that second resist left the list last month, so the delete still strands
   * it. A query asking only whether another pairing exists reports nobody.
   */
  it("names a developer whose other resist had already left the list", () => {
    const old = addIn("resist", "AZ5214E");
    const current = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "AZ400K");
    pair(developer.id, [old.id, current.id]);
    recordNaming(old.id);
    recordNaming(current.id);
    mod.deleteCatalogOption(admin, old.id, "AZ5214E");

    expect(mod.deleteCatalogOption(admin, current.id, "ZEP520A").outcome).toEqual({
      kind: "archived",
      referenceCount: 1,
      stranded: [{ label: "AZ400K", labelEn: null }],
    });
  });

  /**
   * D194 ON THE ERASED ARM, AND THE FIRST SHAPE OF THIS WAVE DROPPED IT. Two
   * independent readers built this and measured it against the real columns:
   * the developer is paired with a resist archived last month and with one
   * nothing names. Erasing the second cascades that pairing away, the first
   * survives, so the developer is NOT unpaired and every pairing it keeps
   * points off the list. The manager used to read `ZEP520A \u00b7 \uc0ad\uc81c\ud588\uc2b5\ub2c8\ub2e4.`
   * and nothing more.
   */
  it("names a developer an erase stranded, which no unpaired query can see", () => {
    const archived = addIn("resist", "AZ5214E");
    const erasing = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "AZ400K");
    pair(developer.id, [archived.id, erasing.id]);
    recordNaming(archived.id);
    mod.deleteCatalogOption(admin, archived.id, "AZ5214E");

    expect(mod.deleteCatalogOption(admin, erasing.id, "ZEP520A").outcome).toEqual({
      kind: "erased",
      unpaired: [],
      stranded: [{ label: "AZ400K", labelEn: null }],
    });
    expect(pairedOf(developer.id)).toEqual([archived.id]);
  });

  /**
   * And the case that must stay quiet, which is the whole value of the join
   * running the other way: a developer with a resist still on the list is
   * narrowed rather than stranded, and telling the manager about it would send
   * them to repair something that works.
   */
  it("names nobody when the developer still has a listed resist", () => {
    const az = addIn("resist", "AZ5214E");
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "AZ400K");
    pair(developer.id, [az.id, zep.id]);
    recordNaming(az.id);

    expect(mod.deleteCatalogOption(admin, az.id, "AZ5214E").outcome).toEqual({
      kind: "archived",
      referenceCount: 1,
      stranded: [],
    });
  });

  /**
   * A retired developer is not on the offered list, so no exposure step can
   * reach it and nothing reopens for a designer to see. Telling the manager
   * about it would be telling them to go and re-pair a row the page does not
   * draw.
   */
  it("leaves out a developer that is itself off the list", () => {
    const az = addIn("resist", "AZ5214E");
    const gone = addIn("developer", "AZ400K");
    pair(gone.id, [az.id]);
    recordNaming(gone.id);
    mod.deleteCatalogOption(admin, gone.id, "AZ400K");

    expect(mod.deleteCatalogOption(admin, az.id, "AZ5214E").outcome).toEqual({ kind: "erased", unpaired: [], stranded: [] });
  });

  it("keeps the statement when the resist's row is kept, so the pairing comes back with it", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    pair(developer.id, [zep.id]);
    recordNaming(zep.id);
    mod.deleteCatalogOption(admin, zep.id, "ZEP520A");

    expect(pairedOf(developer.id)).toEqual([zep.id]);
    addIn("resist", "ZEP520A");
    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });
});

describe("the fields an entry carries", () => {
  function addEtchRecipe(label: string, details: Record<string, unknown>) {
    return mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "etch_chemistry", label, details }),
    ).option;
  }

  it("stores what the manager wrote and reads it back on the offered list", () => {
    addEtchRecipe("SiN_DH", {
      etches: "SiN",
      selectivities: [{ resist: { kind: "typed", text: "AZ5214" }, ratio: 2 }],
      etchRateNmPerMin: 60,
      gases: [{ gas: "CHF3", flowSccm: 40 }, { gas: "O2", flowSccm: 5 }],
    });

    expect(mod.offeredOptions(designer).etch_chemistry[0].details).toEqual({
      etches: "SiN",
      selectivities: [{ resist: { kind: "typed", text: "AZ5214" }, ratio: 2 }],
      etchRateNmPerMin: 60,
      gases: [{ gas: "CHF3", flowSccm: 40 }, { gas: "O2", flowSccm: 5 }],
    });
  });

  /** The route parses with this schema before the handler runs, so a refusal here is the 400 a manager would get. */
  it("refuses a field that belongs to a different catalog", () => {
    expect(
      mod.newCatalogOptionSchema.safeParse({
        catalogKey: "etch_chemistry",
        label: "SiN_DH",
        details: { fixedThicknessNm: 300 },
      }).success,
    ).toBe(false);
  });

  /**
   * The same refusal for a caller that put the fields at the top level instead
   * of under `details`, which is the shape that used to answer 200 and publish
   * an entry holding nothing.
   */
  it("refuses a flattened payload rather than dropping what it carried", () => {
    const flattened = mod.newCatalogOptionSchema.safeParse({
      catalogKey: "etch_chemistry",
      label: "SiN_DH",
      etches: "SiN",
      etchRateNmPerMin: 60,
    });
    expect(flattened.success).toBe(false);
    expect(addEtchRecipe("SiN_DH", { etches: "SiN", etchRateNmPerMin: 60 }).details).toEqual({
      etches: "SiN",
      etchRateNmPerMin: 60,
    });
  });

  it("keeps a field the registration did not carry, the way it keeps a measured curve", () => {
    const recipe = addEtchRecipe("SiN_DH", { etches: "SiN", etchRateNmPerMin: 60 });
    recordNaming(recipe.id);
    mod.deleteCatalogOption(admin, recipe.id, "SiN_DH");

    const again = addEtchRecipe("SiN_DH", { etchRateNmPerMin: 90 });

    expect(again.id).toBe(recipe.id);
    expect(again.details).toEqual({ etches: "SiN", etchRateNmPerMin: 90 });
  });
});

describe("the picture an entry carries", () => {
  const png = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);

  function addResistWithImage(label: string) {
    const resist = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label }),
    ).option;
    const file = mod.storeCatalogImage(admin, resist.id, "curve.png", png);
    return { resist, file };
  }

  function storedPath(relativePath: string): string {
    return path.join(path.dirname(fixture.dbPath), "catalog", relativePath);
  }

  it("comes back on the entry as the id the download route serves", () => {
    const { resist, file } = addResistWithImage("ZEP520A");

    expect(mod.offeredOptions(designer).resist[0].imageFileId).toBe(file.id);
    expect(mod.resolveOptions([resist.id]).get(resist.id)?.imageFileId).toBe(file.id);
    expect(existsSync(storedPath(file.relativePath))).toBe(true);
  });

  /**
   * The row is read first for one reason: without it an id naming nothing wrote
   * the bytes, died on the foreign key, answered 500 and left the file behind.
   */
  it("writes nothing for an id that names no entry", () => {
    expectRefusal(() => mod.storeCatalogImage(admin, 9999 as CatalogOptionId, "curve.png", png), "catalog_entry_changed");
    expect(existsSync(path.join(path.dirname(fixture.dbPath), "catalog"))).toBe(false);
  });

  it("writes nothing for a catalog whose entries carry no picture", () => {
    const chemistry = add("피라냐");

    expectRefusal(() => mod.storeCatalogImage(admin, chemistry.id, "curve.png", png), "invalid_input");
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM catalog_files").get() as { n: number }).n,
    ).toBe(0);
  });

  it("writes nothing for an entry that is off the list", () => {
    const resist = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "ZEP520A" }),
    ).option;
    recordNaming(resist.id);
    mod.deleteCatalogOption(admin, resist.id, "ZEP520A");

    expectRefusal(() => mod.storeCatalogImage(admin, resist.id, "curve.png", png), "not_found");
  });

  it("goes with the row when the entry is erased, bytes and all", () => {
    const { resist, file } = addResistWithImage("ZEP520A");

    mod.deleteCatalogOption(admin, resist.id, "ZEP520A");

    expect(existsSync(storedPath(file.relativePath))).toBe(false);
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM catalog_files").get() as { n: number }).n,
    ).toBe(0);
  });

  /** The row is kept because a condition names it, so the picture it shows has to be kept too. */
  it("survives the delete when the row does, and comes back with the entry", () => {
    const { resist, file } = addResistWithImage("ZEP520A");
    recordNaming(resist.id);
    mod.deleteCatalogOption(admin, resist.id, "ZEP520A");

    expect(existsSync(storedPath(file.relativePath))).toBe(true);
    expect(
      mod.addCatalogOption(admin, mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label: "ZEP520A" }))
        .option.imageFileId,
    ).toBe(file.id);
  });
});

describe("a resist's spin curve", () => {
  const curve = [
    { rpm: 3000, thicknessNm: 300 },
    { rpm: 1000, thicknessNm: 520 },
  ];

  function addResist(label: string, overrides: Record<string, unknown> = {}) {
    return mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({ catalogKey: "resist", label, ...overrides }),
    ).option;
  }

  it("comes back sorted by rpm, whatever order it was typed in", () => {
    const resist = addResist("ZEP520A", { spinCurve: curve });

    expect(mod.offeredOptions(designer).resist[0].spinCurve).toEqual([
      { rpm: 1000, thicknessNm: 520 },
      { rpm: 3000, thicknessNm: 300 },
    ]);
    expect(resist.spinCurve).toHaveLength(2);
  });

  it("is null for a resist nobody measured, so the page has nothing to draw rather than an empty axis", () => {
    addResist("PMMA");

    expect(mod.offeredOptions(designer).resist[0].spinCurve).toBeNull();
  });

  it("survives the delete with the row, because a past step spun against it", () => {
    const resist = addResist("ZEP520A", { spinCurve: curve });
    recordNaming(resist.id);
    mod.deleteCatalogOption(admin, resist.id, "ZEP520A");

    expect(mod.resolveOptions([resist.id]).get(resist.id)?.spinCurve).toHaveLength(2);
  });

  it("is refused on anything that is not a resist", () => {
    expect(
      mod.newCatalogOptionSchema.safeParse({
        catalogKey: "cleaning_chemistry",
        label: "NMP",
        spinCurve: curve,
      }).success,
    ).toBe(false);
  });
});

/**
 * The pen saves everything it holds in one command.
 *
 * Which is the whole point of folding the pairing and the curve into the edit:
 * a 취소 that leaves half of what is on screen written is not a 취소, and two
 * requests behind one button is a save that can land one of them. Every case
 * below is about that one claim.
 */
describe("the pen, which stores the whole entry at once", () => {
  function addIn(catalogKey: "resist" | "developer", label: string) {
    return mod.addCatalogOption(admin, mod.newCatalogOptionSchema.parse({ catalogKey, label })).option;
  }

  function save(id: CatalogOptionId, body: Record<string, unknown>) {
    return mod.renameCatalogOption(admin, id, mod.renameCatalogOptionSchema.parse(body));
  }

  function pairedOf(id: CatalogOptionId): readonly number[] {
    return mod.offeredOptions(designer).developer.find((option) => option.id === id)?.pairedResistIds ?? [];
  }

  it("writes a developer's names and its pairing in the one save", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");

    const saved = save(developer.id, {
      label: "ZED-N50 (희석)",
      labelEn: "ZED-N50 diluted",
      resistIds: [zep.id],
    });

    expect(saved.label).toBe("ZED-N50 (희석)");
    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });

  it("takes the names back out when the pairing is refused, so no half of the pen lands", () => {
    const solvent = add("피라냐");
    const developer = addIn("developer", "ZED-N50");

    expectRefusal(() => save(developer.id, { label: "틀린 이름", resistIds: [solvent.id] }), "catalog_choice_unlisted");

    expect(mod.resolveOptions([developer.id]).get(developer.id)?.label).toBe("ZED-N50");
    expect(pairedOf(developer.id)).toEqual([]);
  });

  it("clears a pairing when the manager unticks every box", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    save(developer.id, { label: "ZED-N50", resistIds: [zep.id] });

    save(developer.id, { label: "ZED-N50", resistIds: [] });

    expect(pairedOf(developer.id)).toEqual([]);
  });

  it("writes a curve onto a resist that had none, which was unreachable before", () => {
    const resist = addIn("resist", "ZEP520A");

    const saved = save(resist.id, {
      label: "ZEP520A",
      spinCurve: [
        { rpm: 3000, thicknessNm: 300 },
        { rpm: 1000, thicknessNm: 520 },
      ],
    });

    expect(saved.spinCurve).toEqual([
      { rpm: 1000, thicknessNm: 520 },
      { rpm: 3000, thicknessNm: 300 },
    ]);
  });

  /**
   * The form shows the box holding what the row holds, so an emptied box is a
   * measurement the manager took out. This is also why the pen fills that box
   * from the stored curve rather than opening it empty.
   */
  it("clears a curve the manager emptied, and reads an omitted one the same way", () => {
    const resist = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({
        catalogKey: "resist",
        label: "ZEP520A",
        spinCurve: [
          { rpm: 1000, thicknessNm: 520 },
          { rpm: 3000, thicknessNm: 300 },
        ],
      }),
    ).option;

    expect(save(resist.id, { label: "ZEP520A", spinCurve: null }).spinCurve).toBeNull();
    expect(save(resist.id, { label: "ZEP520A" }).spinCurve).toBeNull();
  });

  it("refuses a curve on an entry whose catalog cannot carry one", () => {
    const solvent = add("피라냐");

    expectRefusal(
      () =>
        save(solvent.id, {
          label: "피라냐",
          spinCurve: [
            { rpm: 1000, thicknessNm: 520 },
            { rpm: 3000, thicknessNm: 300 },
          ],
        }),
      "invalid_input",
    );
  });

  it("refuses a pairing on an entry that is not a developer", () => {
    const zep = addIn("resist", "ZEP520A");

    expectRefusal(() => save(zep.id, { label: "ZEP520A", resistIds: [zep.id] }), "invalid_input");
  });

  /**
   * The case the fold broke and nothing caught. A resist a flow step has used
   * is archived rather than erased and its pairing survives deliberately, so
   * the pen seeds a set holding an id it has no box for and resends it on every
   * save. Refusing that id locked the developer out of being edited at all,
   * and dropping it would have changed what an old step offers.
   */
  it("carries a pairing with a resist that has left the list, so the developer can still be edited", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    save(developer.id, { label: "ZED-N50", resistIds: [zep.id] });
    recordNaming(zep.id);
    expect(mod.deleteCatalogOption(admin, zep.id, "ZEP520A").outcome.kind).toBe("archived");

    const saved = save(developer.id, { label: "ZED-N50 (희석)", resistIds: [zep.id] });

    expect(saved.label).toBe("ZED-N50 (희석)");
    expect(pairedOf(developer.id)).toEqual([zep.id]);
  });

  it("still refuses a pairing newly stated against a resist that is off the list", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    recordNaming(zep.id);
    mod.deleteCatalogOption(admin, zep.id, "ZEP520A");

    expectRefusal(() => save(developer.id, { label: "ZED-N50", resistIds: [zep.id] }), "catalog_choice_unlisted");
    expect(pairedOf(developer.id)).toEqual([]);
  });

  it("lets the manager drop a carried pairing by sending the set without it", () => {
    const zep = addIn("resist", "ZEP520A");
    const developer = addIn("developer", "ZED-N50");
    save(developer.id, { label: "ZED-N50", resistIds: [zep.id] });
    recordNaming(zep.id);
    mod.deleteCatalogOption(admin, zep.id, "ZEP520A");

    save(developer.id, { label: "ZED-N50", resistIds: [] });

    expect(pairedOf(developer.id)).toEqual([]);
  });

  /** The gas list goes through the same whole-replacement save as every other field. */
  it("rewrites an etch recipe's gas list, and clears it when the last row goes", () => {
    const recipe = mod.addCatalogOption(
      admin,
      mod.newCatalogOptionSchema.parse({
        catalogKey: "etch_chemistry",
        label: "SiN 식각",
        details: { gases: [{ gas: "CHF3", flowSccm: 40 }, { gas: "O2", flowSccm: 5 }] },
      }),
    ).option;

    expect(
      save(recipe.id, { label: "SiN 식각", details: { gases: [{ gas: "CHF3", flowSccm: 45 }] } }).details,
    ).toEqual({ gases: [{ gas: "CHF3", flowSccm: 45 }] });
    expect(save(recipe.id, { label: "SiN 식각", details: {} }).details).toEqual({});
  });
});
