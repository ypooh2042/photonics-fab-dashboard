import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Loading } from "./ebeam-jobs";
import type { RecommendationResult } from "./recommended-jobs";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 추천 Job 생성 through its real route against a real migrated database. Where
 * things go is lib/beta/recommended-loading.test.ts's; what is asked here is which
 * rows the answer is read from, that what is made is what was shown, and who may
 * ask.
 *
 * Names and figures are invented, because this repository is public.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

let fixture: MigratedDb;
let post: typeof import("@/app/api/beta/ebeam-jobs/recommendation/route").POST;
let readLoading: typeof import("./ebeam-jobs").readLoading;
let createSession: typeof import("./session").createSession;
let owner: ActiveCaller;

beforeEach(async () => {
  fixture = await createMigratedDb();
  vi.stubEnv("DB_PATH", fixture.dbPath);
  vi.resetModules();
  ({ POST: post } = await import("@/app/api/beta/ebeam-jobs/recommendation/route"));
  ({ readLoading } = await import("./ebeam-jobs"));
  ({ createSession } = await import("./session"));
  owner = insertPerson("owner");
  signIn(owner);
});

afterEach(() => {
  cookie = undefined;
  vi.unstubAllEnvs();
  fixture.close();
});

const idOf = (info: { lastInsertRowid: number | bigint }) => Number(info.lastInsertRowid);

function insertPerson(username: string): ActiveCaller {
  const userId = idOf(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`),
  );
  return {
    userId,
    username,
    displayName: `Designer ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

function signIn(caller: ActiveCaller): void {
  cookie = createSession(fixture.db, caller.userId as never);
}

/** Two layers, 1/0 over the middle 2 mm by 1 mm and 2/0 a smaller box up and to the right. */
const LAYERS = JSON.stringify([
  { layer: 1, datatype: 0, area_um2: 10, bbox: { xmin: -1000, ymin: -500, xmax: 1000, ymax: 500 } },
  { layer: 2, datatype: 0, area_um2: 10, bbox: { xmin: 200, ymin: 100, xmax: 600, ymax: 300 } },
]);

function insertLayout(person: ActiveCaller): number {
  const fileId = idOf(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, 'drawing-' || hex(randomblob(4)), 1024, 'not-a-real-digest', 'gds')`,
      )
      .run(person.userId),
  );
  return idOf(
    fixture.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id, svg_file_id)
         VALUES (?, 'drawing.gds', ?, -1000, -500, 1000, 500, ?, NULL)`,
      )
      .run(person.userId, LAYERS, fileId),
  );
}

interface Planned {
  readonly name?: string;
  readonly size?: { readonly chipWidthMm: number; readonly chipHeightMm: number };
  readonly params?: Record<string, unknown>;
  readonly mode?: "self_run" | "commissioned";
  readonly person?: ActiveCaller;
  readonly thicknessUm?: number;
}

const ONE_DOSE = { exposures: [{ doseUcCm2: 350 }], beamCurrentNa: 5 };

/** A chip with a prep step and an e-beam step, and the e-beam step's id. */
function insertExposure({ name = "chip", size, params = ONE_DOSE, mode = "self_run", person = owner, thicknessUm = 525 }: Planned = {}) {
  const chipId = idOf(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode, layout_id) VALUES (?, ?, ?, ?)")
      .run(person.userId, name, mode, insertLayout(person)),
  );
  const step = fixture.db.prepare(
    `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
     VALUES (?, ?, ?, ?, '{}')`,
  );
  step.run(chipId, 1, "chip_prep", JSON.stringify({ ...size, substrateThicknessUm: thicknessUm }));
  return { chipId, stepId: idOf(step.run(chipId, 2, "ebeam_litho", JSON.stringify(params))) };
}

function insertSlot(runner: ActiveCaller, requirementSet: string | null): number {
  return idOf(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, in_charge_user_id, beam_current_na, duration_minutes, requirement_set)
         VALUES (?, 'ebeam_litho', '2026-01-05', ?, 20, 120, ?)`,
      )
      .run(runner.userId, runner.userId, requirementSet),
  );
}

function book(stepId: number, slotId: number, person: ActiveCaller): void {
  fixture.db
    .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 30)")
    .run(stepId, slotId, person.userId);
}

/** Makes this exposure a body of its own and books it, which is the only way a slot takes one. */
function commission(stepId: number, slotId: number): void {
  const { chip_id: chipId } = fixture.db.prepare("SELECT chip_id FROM flow_steps WHERE id = ?").get(stepId) as { chip_id: number };
  const id = idOf(fixture.db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId));
  fixture.db.prepare("UPDATE flow_steps SET commission_id = ? WHERE id = ?").run(id, stepId);
  fixture.db
    .prepare("INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 30)")
    .run(id, slotId, owner.userId);
}

/** A commissioned chip exposed twice, for the case where its two bodies are in two slots. */
function twoBodies(size?: Planned["size"]) {
  const second = insertExposure({ name: "two bodies", mode: "commissioned", size });
  const bookedFirst = idOf(
    fixture.db
      .prepare("INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials) VALUES (?, 3, 'ebeam_litho', ?, '{}')")
      .run(second.chipId, JSON.stringify(ONE_DOSE)),
  );
  return { bookedFirst, second };
}

const onStep = (stepId: number) => ({ kind: "step", stepId });
const onSlot = (slotId: number) => ({ kind: "slot", slotId });

function send(type: "preview" | "create", from: unknown, sizes?: unknown): Promise<Response> {
  return post(
    new Request("http://localhost/api/beta/ebeam-jobs/recommendation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, from, ...(sizes === undefined ? {} : { sizes }) }),
    }),
    { params: Promise.resolve({}) },
  );
}

async function ask(...args: Parameters<typeof send>): Promise<RecommendationResult> {
  const answer = await send(...args);
  expect(answer.status).toBe(200);
  return (await answer.json()) as RecommendationResult;
}

async function made(from: unknown): Promise<Loading> {
  const { batchId } = await ask("create", from);
  if (batchId === null) throw new Error("create answered no Batch");
  return readLoading(owner, batchId);
}

const batches = () =>
  (fixture.db.prepare("SELECT COUNT(*) AS n FROM ebeam_batches").get() as { n: number }).n;

const reasonsOf = (answer: RecommendationResult) =>
  answer.recommendation.leftOut.map((one) => one.reason);

describe("from one step of the person's own flow", () => {
  it("shows the Batch and writes nothing", async () => {
    const { stepId } = insertExposure({ size: { chipWidthMm: 22, chipHeightMm: 22 } });
    const { recommendation, unsized, batchId } = await ask("preview", onStep(stepId));
    expect(recommendation.loadings.map((one) => [one.name, one.cassetteType])).toEqual([
      ["Batch1", "piece2"],
    ]);
    expect(recommendation.loadings[0].jobs[0]).toMatchObject({ currentNa: 5, doseUcCm2: 350, scanStep: 8 });
    expect(unsized).toEqual([]);
    expect(batchId).toBeNull();
    expect(batches()).toBe(0);
  });

  it("makes the Batch it showed, filed under the step", async () => {
    const { stepId, chipId } = insertExposure({
      name: "dose test",
      size: { chipWidthMm: 22, chipHeightMm: 22 },
      params: {
        beamCurrentNa: 5,
        exposures: [
          { doseUcCm2: 340, layers: [{ layer: 1, datatype: 0 }] },
          { doseUcCm2: 360, layers: [{ layer: 1, datatype: 0 }] },
          { doseUcCm2: 380, layers: [{ layer: 2, datatype: 0 }] },
        ],
      },
    });
    const loading = await made(onStep(stepId));

    expect(loading).toMatchObject({ name: "Batch1", cassetteType: "piece2", flowStepId: stepId, slotId: null });
    expect(loading.chips.map((chip) => [chip.name, chip.chipId, chip.window.letter, chip.widthUm, chip.centerXUm])).toEqual([
      ["dose test", chipId, "D", 22_000, 0],
    ]);
    // Three doses and two sets of layers, so two lines and three Jobs.
    expect(loading.patterns.map((line) => [line.line ?? 1, line.exposedLayers])).toEqual([
      [1, [{ layer: 1, datatype: 0 }]],
      [2, [{ layer: 2, datatype: 0 }]],
    ]);
    expect(
      loading.jobs.map((job) => [
        job.doseUcCm2,
        job.window.letter,
        job.placements.map((one) => [one.pattern?.line ?? 1, one.centerXUm, one.centerYUm]),
      ]),
    ).toEqual([
      [340, "D", [[1, -1000, 0]]],
      [380, "D", [[2, -600, 200]]],
      [360, "D", [[1, 1000, 0]]],
    ]);
  });

  it("puts an aligned step's marks on its Job", async () => {
    const { stepId } = insertExposure({
      size: { chipWidthMm: 22, chipHeightMm: 22 },
      params: {
        ...ONE_DOSE,
        alignment: "aligned",
        alignMarks: { P: { xUm: -8000, yUm: 5000 }, Q: { xUm: 8000, yUm: 5000 }, R: { xUm: -8000, yUm: -5000 } },
      },
    });
    const [job] = (await made(onStep(stepId))).jobs;
    expect(job.window.letter).toBe("B");
    expect(job.markers).toMatchObject({
      p: { xUm: -8000, yUm: 5000 },
      q: { xUm: 8000, yUm: 5000 },
      r: { xUm: -8000, yUm: -5000 },
      s: null,
    });
  });

  it("leaves the Batches that were there alone and numbers on from them", async () => {
    const { stepId } = insertExposure({ size: { chipWidthMm: 22, chipHeightMm: 22 } });
    const first = await made(onStep(stepId));
    const second = await made(onStep(stepId));
    expect(second.name).toBe("Batch2");
    expect(readLoading(owner, first.id)).toEqual(first);
  });

  it("assumes a size for an unsized chip, says so, and takes the one typed for it", async () => {
    const { stepId, chipId } = insertExposure();
    const assumed = await ask("preview", onStep(stepId));
    expect(assumed.unsized).toEqual([
      { chipId, chipName: "chip", sizeMm: { widthMm: 22, heightMm: 22 } },
    ]);
    const typed = await ask("preview", onStep(stepId), [{ chipId, widthMm: 32, heightMm: 32 }]);
    expect(typed.recommendation.loadings[0].chips[0].window.heightUm).toBe(28_000);
  });

  it("asks for no size where the size is not what stops the exposure", async () => {
    const undosed = insertExposure({ params: { beamCurrentNa: 5 } });
    const answer = await ask("preview", onStep(undosed.stepId));
    expect(reasonsOf(answer)).toEqual(["no_dose"]);
    expect(answer.unsized).toEqual([]);

    const small = insertExposure();
    const tiny = [{ chipId: small.chipId, widthMm: 5, heightMm: 5 }];
    const refused = await ask("preview", onStep(small.stepId), tiny);
    expect(reasonsOf(refused)).toEqual(["chip_too_small"]);
    expect(refused.unsized.map((chip) => chip.chipId)).toEqual([small.chipId]);
  });

  it("keeps the recorded size when a request names another", async () => {
    const { stepId, chipId } = insertExposure({ size: { chipWidthMm: 22, chipHeightMm: 22 } });
    const answer = await ask("preview", onStep(stepId), [{ chipId, widthMm: 32, heightMm: 32 }]);
    expect(answer.recommendation.loadings[0].chips[0].widthUm).toBe(22_000);
  });

  it("takes a commissioned chip's current from its slot, and has none before one is booked", async () => {
    const runner = insertPerson("runner");
    const { stepId } = insertExposure({ mode: "commissioned" });
    expect(reasonsOf(await ask("preview", onStep(stepId)))).toEqual(["no_current"]);

    book(stepId, insertSlot(runner, null), owner);
    const booked = await ask("preview", onStep(stepId));
    expect(booked.recommendation.loadings[0].jobs[0].currentNa).toBe(20);
  });

  it("cuts a booked chip to the size its editor shows, whichever of its slots settled it", async () => {
    const { bookedFirst, second } = twoBodies({ chipWidthMm: 30, chipHeightMm: 30 });
    const runner = insertPerson("runner");
    commission(bookedFirst, insertSlot(runner, "kanc_ebeam_v1"));
    commission(second.stepId, insertSlot(runner, null));

    const loading = await made(onStep(second.stepId));
    expect(loading.chips.map((chip) => chip.widthUm)).toEqual([22_000]);
  });

  it("asks nobody for the size of a chip one of its slots settled", async () => {
    const { bookedFirst, second } = twoBodies();
    const runner = insertPerson("runner");
    commission(bookedFirst, insertSlot(runner, "kanc_ebeam_v1"));
    commission(second.stepId, insertSlot(runner, null));

    const answer = await ask("preview", onStep(second.stepId), [{ chipId: second.chipId, widthMm: 32, heightMm: 32 }]);
    expect(answer.unsized).toEqual([]);
    expect(answer.recommendation.loadings[0].chips[0].widthUm).toBe(22_000);
  });

  it("refuses to create when there is nothing to make", async () => {
    const { stepId } = insertExposure({ params: {} });
    expect(reasonsOf(await ask("preview", onStep(stepId)))).toEqual(["no_dose", "no_current"]);
    expect((await send("create", onStep(stepId))).status).toBe(400);
    expect(batches()).toBe(0);
  });

  it("answers somebody else's step, and a step that is not an exposure, as not found", async () => {
    const theirs = insertExposure({ person: insertPerson("other") });
    expect((await send("preview", onStep(theirs.stepId))).status).toBe(404);
    expect((await send("create", onStep(theirs.stepId))).status).toBe(404);
    const mine = insertExposure();
    expect((await send("preview", onStep(mine.stepId - 1))).status).toBe(404);
    expect(batches()).toBe(0);
  });
});

describe("from a slot, for the person running it", () => {
  it("arranges every exposure the slot holds at the slot's current and chip size", async () => {
    const [one, two] = ["one", "two"].map((name) => {
      const person = insertPerson(name);
      return { person, ...insertExposure({ name, person }) };
    });
    const elsewhere = insertExposure({ name: "elsewhere" });
    const slotId = insertSlot(owner, "kanc_ebeam_v1");
    book(one.stepId, slotId, one.person);
    book(two.stepId, slotId, two.person);
    book(elsewhere.stepId, insertSlot(owner, null), owner);

    expect((await ask("preview", onSlot(slotId))).unsized).toEqual([]);
    const loading = await made(onSlot(slotId));
    expect(loading).toMatchObject({ slotId, flowStepId: null });
    expect(loading.chips.map((chip) => [chip.name, chip.window.letter, chip.widthUm, chip.centerXUm])).toEqual([
      ["one", "D", 22_000, -11_000],
      ["two", "D", 22_000, 11_000],
    ]);
    expect(loading.jobs.map((job) => [job.currentNa, job.placements.length])).toEqual([[20, 2]]);
  });

  it("cuts a chip to the size another of its slots settled where this one states none", async () => {
    const { bookedFirst, second } = twoBodies({ chipWidthMm: 30, chipHeightMm: 30 });
    commission(bookedFirst, insertSlot(insertPerson("runner"), "kanc_ebeam_v1"));
    const slotId = insertSlot(owner, null);
    commission(second.stepId, slotId);
    const own = insertExposure({ name: "own size", mode: "commissioned", size: { chipWidthMm: 24, chipHeightMm: 24 } });
    commission(own.stepId, slotId);

    const loading = await made(onSlot(slotId));
    expect(loading.chips.map((chip) => [chip.name, chip.widthUm]).sort()).toEqual([
      ["own size", 24_000],
      ["two bodies", 22_000],
    ]);
  });

  it("makes every Batch the slot needs and answers the first", async () => {
    const slotId = insertSlot(owner, "kanc_ebeam_v1");
    for (const name of ["a", "b", "c", "d", "e"]) book(insertExposure({ name }).stepId, slotId, owner);
    const loading = await made(onSlot(slotId));
    expect(loading.name).toBe("Batch1");
    expect(loading.chips).toHaveLength(4);
    expect(batches()).toBe(2);
  });

  it("answers anybody else as if the slot did not exist", async () => {
    const slotId = insertSlot(insertPerson("runner"), null);
    book(insertExposure().stepId, slotId, owner);
    expect((await send("preview", onSlot(slotId))).status).toBe(404);
    expect((await send("create", onSlot(slotId))).status).toBe(404);
    expect(batches()).toBe(0);
  });
});
