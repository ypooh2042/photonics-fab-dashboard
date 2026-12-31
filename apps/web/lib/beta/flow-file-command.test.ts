import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listedChoice, typedChoice, type Choice } from "./choice";
import { MAX_FLOW_NAME, MAX_STEP_NOTE, paramEntriesOf } from "./flow-file-format";
import { fullSteps } from "./flow-file-testing";
import type { ActiveCaller, CatalogEditorCaller } from "./session";
import { STEP_TYPES, type CatalogKey } from "./step-registry";
import { seenNow, type WithSeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * A flow out to a file and back in, against a real migrated database and
 * through the two doors the site uses: `flowFileOf` is what the download route
 * answers with and `create_chip_from_file` is the command the dialog posts.
 */

type Modules = typeof import("./flows") &
  WithSeenNow<typeof import("./step-catalog")> &
  typeof import("./flow-file-store") &
  typeof import("./flow-file-read") &
  typeof import("./flow-file-fingerprint") &
  typeof import("./flow-file-lists");

let fixture: MigratedDb;
let mod: Modules;
let designer: ActiveCaller;
let admin: CatalogEditorCaller;

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return { userId: id, username, status: "active", office: "none", isSlotOperator: false } as unknown as ActiveCaller;
}

function insertLayoutOwnedBy(owner: number, stem: string): number {
  const fileId = fixture.db
    .prepare(
      `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
       VALUES (?, ?, 2048, 'not-a-real-digest', 'gds')`,
    )
    .run(owner, `abc_${stem}.gds`).lastInsertRowid;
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

function option(catalogKey: CatalogKey, label: string, details?: Readonly<Record<string, unknown>>, labelEn?: string): number {
  return mod.addCatalogOption(
    admin,
    mod.newCatalogOptionSchema.parse({
      catalogKey,
      label,
      ...(labelEn === undefined ? {} : { labelEn }),
      ...(details === undefined ? {} : { details }),
    }),
  ).option.id;
}

function machine(group: string, name: string, institution: string | null = null): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO equipment (group_key, name, institution, created_by_user_id) VALUES (?, ?, ?, ?)")
      .run(group, name, institution, admin.userId).lastInsertRowid,
  );
}

function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

function textOf(file: unknown): string {
  return typeof file === "string" ? file : JSON.stringify(file);
}

/** What the check answers for a file now, or a word that is no plan's for one it refuses. */
function fingerprintOf(caller: ActiveCaller, file: unknown): string {
  const lists = mod.flowFileListsFor(caller, mod.listChipTags(caller));
  const read = mod.checkFlowFile(textOf(file), lists, "en");
  return read.ok ? mod.planFingerprint(read, lists) : "none";
}

function fromFile(
  caller: ActiveCaller,
  file: unknown,
  name = "다시 넣은 플로우",
  layoutId: number | null = null,
  fingerprint = fingerprintOf(caller, file),
) {
  return run(caller, { type: "create_chip_from_file", text: textOf(file), name, layoutId, fingerprint }).chip;
}

function fileWith(steps: readonly unknown[], more: Readonly<Record<string, unknown>> = {}) {
  return { format: "fab-flow", version: 1, name: "보기 플로우", ebeam: "self_run", substrate: "없는 기판", steps, ...more };
}

/** The plan as every page reads it (an unasked yes-or-no is its default there), each body called by its place and not its id. */
function planOf(chipId: number, whose: ActiveCaller = designer) {
  const { chip, steps } = mod.readChipFlow(whose, chipId as never);
  const bodies = [...new Set(steps.flatMap((step) => step.commissionId ?? []))];
  return {
    ebeamMode: chip.ebeamMode,
    tags: chip.tags,
    substrate: mod.ownChipSubstrate(whose, chip.id),
    steps: steps.map((step) => ({
      type: step.stepType,
      params: step.plannedParams,
      materials: step.plannedMaterials,
      note: step.note,
      machine: step.equipmentId,
      body: step.commissionId === null ? null : bodies.indexOf(step.commissionId),
    })),
  };
}

function save(stepId: number, params: object, materials: object, note: string | null = null, equipmentId: number | null = null) {
  run(designer, { type: "set_step", stepId, plannedParams: params, plannedMaterials: materials, note, equipmentId });
}

/** One entry of every list a step draws on. */
function publishEverything(): Readonly<Record<CatalogKey, number>> {
  const plain = (key: CatalogKey) => option(key, `목록 ${key}`, undefined, `Listed ${key}`);
  const ids = {
    substrate: option("substrate", "목록 기판", { subMaterial: "Si", topMaterial: "SiN" }, "Listed substrate"),
    cleaning_chemistry: plain("cleaning_chemistry"),
    resist: plain("resist"),
    developer: plain("developer"),
    film: option("film", "목록 박막", { hardMask: true }, "Listed film"),
    metal: plain("metal"),
    slurry: plain("slurry"),
    polish_pad: plain("polish_pad"),
    etch_chemistry: plain("etch_chemistry"),
    unit: 0,
    cleaning_recipe: 0,
    coating_recipe: 0,
    ebeam_recipe: 0,
    photo_recipe: 0,
    deposition_recipe: 0,
    polish_recipe: 0,
  };
  return ids;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const catalog = await import("./step-catalog");
  mod = {
    ...(await import("./flows")),
    ...catalog,
    ...seenNow(fixture.db, catalog),
    ...(await import("./flow-file-store")),
    ...(await import("./flow-file-read")),
    ...(await import("./flow-file-fingerprint")),
    ...(await import("./flow-file-lists")),
  };
  designer = insertPerson("designer_one");
  admin = insertPerson("admin_one") as unknown as CatalogEditorCaller;
});

afterEach(() => fixture.close());

describe("a flow downloaded and put back in", () => {
  function newChip(ebeamMode: "self_run" | "commissioned", substrate: Choice): number {
    return run(designer, { type: "create_chip", name: "원래 플로우", layoutId: null, ebeamMode, substrate }).chip.id;
  }

  it.each(["ko", "en"] as const)("holds the same plan for every step type with every box filled (%s)", (lang) => {
    const ids = publishEverything();
    const cvd = machine("cvd", "증착기 하나");
    machine("etch", "식각기", "가 기관");
    const etcher = machine("etch", "식각기", "나 기관");
    const chipId = newChip("commissioned", listedChoice(ids.substrate));
    run(designer, { type: "set_chip_tags", chipId, tags: ["과제 하나", "과제 둘"] });
    const steps = fullSteps(ids);
    steps.forEach(({ stepType, params, materials }, index) => {
      const step = run(designer, { type: "add_step", chipId, stepType, atPosition: index + 1 }).step;
      const picked = stepType === "cvd" ? cvd : stepType === "etch" ? etcher : null;
      save(step?.id ?? 0, params, materials, index % 2 === 0 ? `메모 ${index}\n둘째 줄` : null, picked);
    });
    run(designer, { type: "add_commission", chipId, atPosition: 3 });
    run(designer, { type: "add_commission", chipId, atPosition: 4 });

    const { text } = mod.flowFileOf(designer, chipId as never, lang);
    const copy = fromFile(designer, text);

    expect(planOf(copy.id)).toEqual(planOf(chipId));
    expect(new Set(planOf(copy.id).steps.map((step) => step.type))).toEqual(new Set(STEP_TYPES));
    expect(planOf(copy.id).steps.filter((step) => step.body !== null)).toHaveLength(6);
    // Said in the file too, so the two halves cannot agree by both forgetting a key.
    for (const entry of STEP_TYPES.flatMap((stepType) => paramEntriesOf(stepType))) {
      expect(text).toContain(`"${entry.key}":`);
    }
    expect(text).not.toMatch(/optionId|"kind": "(listed|typed)"/);
  });

  it("keeps an untouched step and an empty box empty", () => {
    const chemistry = option("cleaning_chemistry", "보기 용액");
    const recipe = option("cleaning_recipe", "보기 세정", { stages: [{ cleaning_chemistry: listedChoice(chemistry) }] });
    const chipId = newChip("self_run", typedChoice("보기 기판"));
    const bare = run(designer, { type: "add_step", chipId, stepType: "etch", atPosition: 1 }).step?.id ?? 0;
    const named = run(designer, { type: "add_step", chipId, stepType: "cleaning", atPosition: 2 }).step?.id ?? 0;
    save(bare, {}, {});
    save(named, {}, { cleaning_recipe: listedChoice(recipe) });

    const { text } = mod.flowFileOf(designer, chipId as never, "ko");
    const file = JSON.parse(text) as { steps: Record<string, unknown>[] };

    expect(file.steps[0]).toEqual({ type: "etch" });
    // The one place a file says `null`: leaving it out would fill the stages in.
    expect(file.steps[1].params).toEqual({ stages: null });
    const copy = planOf(fromFile(designer, text).id);
    expect(copy.steps[0]).toMatchObject({ params: {}, materials: {}, machine: null });
    expect(copy.steps[1].params).toEqual({});
  });

  it("writes a material the lab has since withdrawn by its name, and takes it back as typed", () => {
    const metal = option("metal", "거둔 금속");
    const substrate = option("substrate", "거둔 기판");
    const chipId = newChip("self_run", listedChoice(substrate));
    const step = run(designer, { type: "add_step", chipId, stepType: "metal_deposition", atPosition: 1 }).step?.id ?? 0;
    save(step, { stages: [{ metal: listedChoice(metal) }] }, {});
    mod.deleteCatalogOption(admin, metal as never, "거둔 금속");
    mod.deleteCatalogOption(admin, substrate as never, "거둔 기판");

    const { text } = mod.flowFileOf(designer, chipId as never, "ko");
    expect(JSON.parse(text)).toMatchObject({
      substrate: "거둔 기판",
      steps: [{ params: { stages: [{ metal: "거둔 금속" }] } }],
    });

    const copy = planOf(fromFile(designer, text).id);
    expect(copy.substrate).toEqual(typedChoice("거둔 기판"));
    expect(copy.steps[0].params).toMatchObject({ stages: [{ metal: typedChoice("거둔 금속") }] });
  });

  it("leaves out what the screen does not show, and says nothing of it", () => {
    const metal = option("metal", "보기 금속");
    const chipId = newChip("self_run", typedChoice("보기 기판"));
    const etch = run(designer, { type: "add_step", chipId, stepType: "etch", atPosition: 1 }).step?.id ?? 0;
    const coat = run(designer, { type: "add_step", chipId, stepType: "metal_deposition", atPosition: 2 }).step?.id ?? 0;
    save(etch, { maskType: "hardmask", durationS: 30, resistThicknessNm: 500 }, {});
    save(coat, { method: "ebeam", stages: [{ metal: listedChoice(metal), thicknessNm: 5, powerW: 100 }] }, {});

    const { text, notices } = mod.flowFileOf(designer, chipId as never, "ko");
    expect(JSON.parse(text).steps).toEqual([
      { type: "etch", params: { maskType: "hardmask", durationS: 30 } },
      { type: "metal_deposition", params: { method: "ebeam", stages: [{ metal: "보기 금속", thicknessNm: 5 }] } },
    ]);
    expect(notices).toEqual([]);
    expect(fromFile(designer, text).id).toBeGreaterThan(chipId);
  });

  it("leaves out what the flow has been through and whose it is", () => {
    const chipId = newChip("self_run", typedChoice("보기 기판"));
    run(designer, { type: "add_step", chipId, stepType: "dicing", atPosition: 1 });
    run(designer, { type: "set_flow_progress", chipId, doneThrough: 1 });

    const { text } = mod.flowFileOf(designer, chipId as never, "ko");

    expect(JSON.parse(text)).toEqual({
      format: "fab-flow",
      version: 1,
      name: "원래 플로우",
      ebeam: "self_run",
      substrate: { typed: "보기 기판" },
      steps: [{ type: "dicing" }],
    });
    const done = fixture.db
      .prepare("SELECT COUNT(*) AS n FROM flow_steps WHERE completed_at IS NOT NULL AND chip_id = ?")
      .get(fromFile(designer, text).id);
    expect(done).toEqual({ n: 0 });
  });

  it("is not somebody else's to download", () => {
    const chipId = newChip("self_run", typedChoice("보기 기판"));
    expect(() => mod.flowFileOf(insertPerson("designer_two"), chipId as never, "ko")).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
  });
});

describe("a flow of more materials than one statement binds", () => {
  it("is made, listed, opened and downloaded like any other", () => {
    const insert = fixture.db.prepare(
      "INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id) VALUES ('cleaning_chemistry', ?, '{}', ?)",
    );
    const names = Array.from({ length: 901 }, (_, index) => `용액 ${index}`);
    for (const name of names) insert.run(name, admin.userId);
    const steps = Array.from({ length: Math.ceil(names.length / 8) }, (_, at) => ({
      type: "cleaning",
      params: { stages: names.slice(at * 8, (at + 1) * 8).map((cleaning_chemistry) => ({ cleaning_chemistry })) },
    }));
    const made = fromFile(designer, fileWith(steps));

    expect(mod.namedMaterials(mod.readChipFlow(designer, made.id).steps).size).toBe(901);
    const { text } = mod.flowFileOf(designer, made.id, "ko");
    expect(JSON.parse(text).steps).toEqual(steps);
  });
});

describe("a file as large as goes in", () => {
  it("comes out small enough to go in again", () => {
    const bytes = (text: string) => new TextEncoder().encode(text).length;
    const quantities = Array.from({ length: 8 }, (_, index) => ({
      name: `${"약".repeat(79)}${index}`,
      value: 123456.789012,
      unit: "단".repeat(16),
      prefix: "k",
    }));
    const file = fileWith(
      Array.from({ length: 200 }, () => ({ type: "custom", note: "가".repeat(500), params: { name: "이름", quantities } })),
    );
    // In at the size it was typed, and past the limit once it is laid out to be read.
    expect(bytes(JSON.stringify(file))).toBeLessThan(1_000_000);
    expect(bytes(JSON.stringify(file, null, 2))).toBeGreaterThan(1_000_000);
    const made = fromFile(designer, file);
    const { text, notices } = mod.flowFileOf(designer, made.id, "ko");
    expect(bytes(text)).toBeLessThanOrEqual(1_000_000);
    expect(notices).toEqual([]);
    expect(planOf(fromFile(designer, text).id)).toEqual(planOf(made.id));
  });
});

describe("what a file cannot make", () => {
  const BODY = [{ type: "resist_coating" }, { type: "ebeam_litho" }, { type: "etch" }];

  function chipCount(): number {
    return (fixture.db.prepare("SELECT COUNT(*) AS n FROM chips").get() as { n: number }).n;
  }

  function refuses(file: unknown, code = "flow_file_invalid", layoutId: number | null = null): void {
    expect(() => fromFile(designer, file, "이름", layoutId)).toThrow(expect.objectContaining({ code }));
    expect(chipCount()).toBe(0);
  }

  it("a commission in a flow whose e-beam its designer runs", () => {
    const commission = { type: "commission", steps: BODY };
    refuses(fileWith([commission]));
    expect(planOf(fromFile(designer, fileWith([commission], { ebeam: "commissioned" })).id).steps).toHaveLength(3);
  });

  it("another plan than the one that was seen, which a recipe corrected since makes of the same text", () => {
    const wash = option("cleaning_chemistry", "보기 용액");
    const stages = (temperatureC: number) => ({ stages: [{ cleaning_chemistry: listedChoice(wash), temperatureC }] });
    const recipe = option("cleaning_recipe", "보기 세정", stages(92));
    const file = fileWith([{ type: "cleaning", materials: { cleaning_recipe: "보기 세정" } }]);
    const seen = fingerprintOf(designer, file);
    fixture.db
      .prepare("UPDATE step_catalog_options SET details_json = ? WHERE id = ?")
      .run(JSON.stringify(stages(135)), recipe);

    expect(() => fromFile(designer, file, "이름", null, seen)).toThrow(expect.objectContaining({ code: "flow_file_changed" }));
    expect(chipCount()).toBe(0);
    expect(planOf(fromFile(designer, file).id).steps[0].params).toMatchObject({ stages: [{ temperatureC: 135 }] });
  });

  it("the same plan under a name that was not the one seen", () => {
    const wash = option("cleaning_chemistry", "보기 용액");
    option("cleaning_recipe", "보기 세정", { stages: [{ cleaning_chemistry: listedChoice(wash), temperatureC: 90 }] });
    const file = fileWith([{ type: "cleaning", materials: { cleaning_recipe: "보기 세정" } }]);
    const seen = fingerprintOf(designer, file);
    fixture.db.prepare("UPDATE step_catalog_options SET label = '다른 용액' WHERE id = ?").run(wash);
    expect(() => fromFile(designer, file, "이름", null, seen)).toThrow(expect.objectContaining({ code: "flow_file_changed" }));
    expect(chipCount()).toBe(0);
  });

  it("an etch the editor would now fill in with something else", () => {
    const bake = (hardBakeC: number) => ({ hardBake: "yes", hardBakeC, hardBakeS: 60 });
    const resist = option("resist", "보기 레지스트", bake(110));
    const stages = (thicknessNm: number) => ({ stages: [{ resist: listedChoice(resist), thicknessNm }] });
    const recipe = option("coating_recipe", "보기 도포", stages(300));
    const file = fileWith([
      { type: "resist_coating", materials: { coating_recipe: "보기 도포" } },
      { type: "etch", materials: { resist: "보기 레지스트" } },
    ]);
    const correct = (id: number, details: object) =>
      fixture.db.prepare("UPDATE step_catalog_options SET details_json = ? WHERE id = ?").run(JSON.stringify(details), id);
    for (const change of [() => correct(resist, bake(120)), () => correct(recipe, stages(420))]) {
      const seen = fingerprintOf(designer, file);
      change();
      expect(() => fromFile(designer, file, "이름", null, seen)).toThrow(expect.objectContaining({ code: "flow_file_changed" }));
      expect(chipCount()).toBe(0);
    }
    // Shown and not written: the row stays as the file has it.
    const made = fromFile(designer, file);
    const stored = fixture.db.prepare("SELECT planned_params AS params FROM flow_steps WHERE chip_id = ? AND step_type = 'etch'").get(made.id);
    expect(stored).toEqual({ params: "{}" });
  });

  it("an exposure in a resist that was made a protectant since, which its recipe still fills in", () => {
    const resist = option("resist", "보기 레지스트");
    option("photo_recipe", "보기 포토", { resist: listedChoice(resist), exposureMjCm2: 120 });
    option("ebeam_recipe", "보기 빔", { resist: listedChoice(resist), developS: 50 });
    const files = [
      fileWith([{ type: "photolitho", materials: { photo_recipe: "보기 포토" } }]),
      fileWith([{ type: "ebeam_litho", materials: { ebeam_recipe: "보기 빔" }, params: { exposures: [{ doseUcCm2: 190 }] } }]),
    ];
    const seen = files.map((file) => fingerprintOf(designer, file));
    expect(seen).not.toContain("none");
    fixture.db.prepare("UPDATE step_catalog_options SET details_json = ? WHERE id = ?").run('{"coatClass":"protectant"}', resist);
    files.forEach((file, index) => {
      expect(() => fromFile(designer, file, "이름", null, seen[index])).toThrow(expect.objectContaining({ code: "flow_file_invalid" }));
    });
    expect(chipCount()).toBe(0);
  });

  it("a command that says nothing of what was seen", () => {
    const wire = { type: "create_chip_from_file", text: textOf(fileWith([])), name: "이름", layoutId: null };
    expect(mod.flowCommandSchema.safeParse(wire).success).toBe(false);
    expect(mod.flowCommandSchema.safeParse({ ...wire, fingerprint: "" }).success).toBe(false);
  });

  it("anything while another write waits: a text that is refused never takes the write lock", () => {
    const other = new Database(process.env.DB_PATH ?? "");
    other.exec("BEGIN IMMEDIATE");
    try {
      expect(() => fromFile(designer, "안녕하세요")).toThrow(expect.objectContaining({ code: "flow_file_invalid" }));
      expect(() => fromFile(designer, fileWith([]), "이름", null, "다른 계획")).toThrow(
        expect.objectContaining({ code: "flow_file_changed" }),
      );
    } finally {
      other.exec("ROLLBACK");
      other.close();
    }
  });

  it("a flow on somebody else's layout", () => {
    const theirs = insertLayoutOwnedBy(insertPerson("designer_two").userId, "theirs");
    refuses(fileWith([]), "not_found", theirs);
    // Named in the file, it is only a name that matches none of theirs.
    expect(fromFile(designer, fileWith([], { layout: "theirs.gds" })).layoutId).toBeNull();
  });

  it("a step holding an entry the lab has withdrawn, as an entry", () => {
    const resist = option("resist", "거둔 레지스트");
    const recipe = option("photo_recipe", "거둔 레시피");
    const holder = run(designer, {
      type: "create_chip",
      name: "쓰는 플로우",
      layoutId: null,
      ebeamMode: "self_run",
      substrate: typedChoice("보기 기판"),
    }).chip.id;
    const step = run(designer, { type: "add_step", chipId: holder, stepType: "photolitho", atPosition: 1 }).step?.id ?? 0;
    save(step, {}, { resist: listedChoice(resist), photo_recipe: listedChoice(recipe) });
    mod.deleteCatalogOption(admin, resist as never, "거둔 레지스트");
    mod.deleteCatalogOption(admin, recipe as never, "거둔 레시피");

    const made = fromFile(designer, fileWith([{ type: "photolitho", materials: { resist: "거둔 레지스트" } }]));
    expect(planOf(made.id).steps[0].materials).toEqual({ resist: typedChoice("거둔 레지스트") });
    expect(() =>
      fromFile(designer, fileWith([{ type: "photolitho", materials: { photo_recipe: "거둔 레시피" } }])),
    ).toThrow(expect.objectContaining({ code: "flow_file_invalid" }));
  });

  it("half a flow, where a later step is wrong", () => {
    refuses(fileWith([{ type: "dicing" }, { type: "cvd", params: { thicknessNm: -1 } }]));
  });

  it("a longer flow than the editor can, and one of exactly that length", () => {
    const steps = (count: number) => Array.from({ length: count }, () => ({ type: "dicing" }));
    refuses(fileWith(steps(201)));
    expect(planOf(fromFile(designer, fileWith(steps(200))).id).steps).toHaveLength(200);
  });
});

it("fills a step that names only a recipe with what the editor fills in", () => {
  const resist = option("resist", "보기 레지스트");
  const developer = option("developer", "보기 현상액");
  option("photo_recipe", "보기 포토", {
    resist: listedChoice(resist),
    developer: listedChoice(developer),
    developS: 60,
    exposureMjCm2: 120,
    peb: "yes",
    pebC: 110,
    pebS: 90,
  });
  const made = fromFile(
    designer,
    fileWith([
      { type: "photolitho", materials: { photo_recipe: "보기 포토" } },
      { type: "photolitho", materials: { photo_recipe: "보기 포토" }, params: { developS: 45 } },
    ]),
  );
  const [named, changed] = planOf(made.id).steps;
  expect(named.params).toEqual({ developS: 60, exposureMjCm2: 120, peb: "yes", pebC: 110, pebS: 90 });
  expect(named.materials).toMatchObject({ resist: listedChoice(resist), developer: listedChoice(developer) });
  expect(named.materials).toHaveProperty("photo_recipe");
  // 파일에 적힌 값이 이긴다, and a recipe one of whose figures is another no longer names the step.
  expect(changed.params).toMatchObject({ developS: 45, exposureMjCm2: 120 });
  expect(changed.materials).not.toHaveProperty("photo_recipe");
});

it("caps a name and a note where the editor's own save does", () => {
  const create = (length: number) =>
    mod.flowCommandSchema.safeParse({ type: "create_chip_from_file", text: "", name: "가".repeat(length), layoutId: null, fingerprint: "x" });
  expect([create(MAX_FLOW_NAME).success, create(MAX_FLOW_NAME + 1).success]).toEqual([true, false]);
  const note = (length: number) =>
    mod.flowCommandSchema.safeParse({
      type: "set_step",
      stepId: 1,
      plannedParams: {},
      plannedMaterials: {},
      note: "가".repeat(length),
    });
  expect([note(MAX_STEP_NOTE).success, note(MAX_STEP_NOTE + 1).success]).toEqual([true, false]);
});
