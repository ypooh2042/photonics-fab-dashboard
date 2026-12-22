import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";
import { patternKey } from "./loading-pattern-list";
import type { FlowStepId } from "./flows";
import { TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * The e-beam Job builder's half that has no page, driven through its real route
 * against a real migrated database.
 *
 * EVERY CASE ASSERTS WHAT A CALLER CAN SEE, which for this module is the loading
 * the command answers with. The rows are read back only where the claim is about
 * a row surviving or not surviving, because a cascade and a refusal are both
 * invisible in the answer.
 *
 * THE FIGURES ARE WRITTEN OUT. 8 mm, 18 mm, 28 mm and the floor of 8 at
 * 5 nA / 350 µC/cm² are the machine's, so a case reading them back off the module
 * would pass against a table with the two cassettes swapped.
 *
 * Nothing here carries a figure or a name off the lab's own rows: this repository
 * is public.
 */

/**
 * A pattern naming a flow step, which is what every case in this file loads.
 *
 * THE COMMANDS TAKE A REF AND NOT AN ID, because a pattern may also be one of
 * the person's own uploads and the two id spaces overlap. `onStep` is what a
 * surface reading a booked flow builds, and `stepKey` is how that same pattern
 * is identified once the list and the placements have it:
 * lib/beta/loading-pattern-list.ts holds why identity is a key rather than a
 * number.
 */
const onStep = (stepId: number) => ({ kind: "step" as const, stepId: stepId as FlowStepId });
const stepKey = (stepId: number) => patternKey(onStep(stepId));

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  post: typeof import("@/app/api/beta/ebeam-jobs/route").POST;
  route: typeof import("@/app/api/beta/ebeam-jobs/route");
  readLoading: typeof import("./ebeam-jobs").readLoading;
  listLoadings: typeof import("./ebeam-jobs").listLoadings;
  savedLoadingsForSteps: typeof import("./ebeam-jobs").savedLoadingsForSteps;
  readSlotLoading: typeof import("./ebeam-jobs").readSlotLoading;
  slotLetter: typeof import("./ebeam-jobs").slotLetter;
  createSession: typeof import("./session").createSession;
};

let fixture: MigratedDb;
let mod: Modules;

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `Designer ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

function signIn(caller: ActiveCaller): void {
  cookie = mod.createSession(fixture.db, caller.userId as never);
}

function insertChip(owner: ActiveCaller, chipName: string): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, ?, 'self_run')")
      .run(owner.userId, chipName).lastInsertRowid,
  );
}

/** One e-beam step at a place in a chip's flow, which is what the pattern list offers. */
function insertStepOn(chipId: number, position: number): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
         VALUES (?, ?, 'ebeam_litho', '{}', '{}')`,
      )
      .run(chipId, position).lastInsertRowid,
  );
}

/** One chip with one e-beam step on it, which is the smallest thing a pattern list can offer. */
function insertStep(owner: ActiveCaller, chipName: string): number {
  return insertStepOn(insertChip(owner, chipName), 1);
}

/** A past day, so the lab's clock can move 900 days without this fixture expiring. */
const SLOT_DAY = "2026-01-05";

/** A second past day, for the cases that need two runs of one operator's. */
const OTHER_SLOT_DAY = "2026-01-12";

/** An e-beam window carries the current it runs at and the minutes it rations, both by CHECK on the step type. */
function insertSlot(
  openedBy: ActiveCaller,
  inCharge: ActiveCaller | null,
  onDate: string = SLOT_DAY,
): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, in_charge_user_id, beam_current_na, duration_minutes)
         VALUES (?, 'ebeam_litho', ?, ?, 5, 120)`,
      )
      .run(openedBy.userId, onDate, inCharge?.userId ?? null).lastInsertRowid,
  );
}

/** A step held by a slot's run. The minutes are non-null because the window above rations them. */
function bookStep(stepId: number, slotId: number, bookedBy: ActiveCaller): void {
  fixture.db
    .prepare(
      `INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes)
       VALUES (?, ?, ?, 30)`,
    )
    .run(stepId, slotId, bookedBy.userId);
}

function send(command: unknown): Promise<Response> {
  return mod.post(
    new Request("http://localhost/api/beta/ebeam-jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(command),
    }),
    { params: Promise.resolve({}) },
  );
}

type Answer = { loading: Loading | null; minScanStep?: number };
type Loading = Awaited<ReturnType<Modules["readLoading"]>>;

async function run(command: unknown): Promise<Loading> {
  const answer = await send(command);
  expect(answer.status, JSON.stringify(command)).toBe(200);
  const body = (await answer.json()) as Answer;
  if (body.loading === null) throw new Error("command answered no loading");
  return body.loading;
}

async function refusal(command: unknown): Promise<{ status: number; code: string }> {
  const answer = await send(command);
  const body = (await answer.json()) as { error?: { code?: string } };
  return { status: answer.status, code: body.error?.code ?? "" };
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

/**
 * The state a Batch built before the list became a selection is in.
 *
 * `createLoading` writes the flag set, so a Batch made now opens with nothing in
 * its list and the reader loads what they mean to shoot. The arm of
 * `patternListOf` that fills itself from the live set survives for the rows that
 * predate that, and a case that means to drive that arm has to say so.
 */
/**
 * One uploaded GDS of this person's own, which is what an own-flow Batch loads
 * its patterns from.
 *
 * The bytes are not real and the analyzer never ran: a layout row is a filename,
 * a bbox and a layer table, and the pattern list reads exactly those three.
 */
function insertLayout(owner: ActiveCaller, filename: string, byteSize = 1024): number {
  const fileId = Number(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, ?, ?, 'not-a-real-digest', 'gds')`,
      )
      .run(owner.userId, `${filename}.stored`, byteSize).lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id)
         VALUES (?, ?, '[]', -1000, -500, 1000, 500, ?, NULL)`,
      )
      .run(owner.userId, filename, fileId).lastInsertRowid,
  );
}

/** A pattern naming one of those uploads, which is the other arm of every command. */
const onLayout = (layoutId: number) => ({ kind: "layout" as const, layoutId });
const layoutKey = (layoutId: number) => `layout:${layoutId}`;

function asLegacyBatch(id: unknown): void {
  fixture.db.prepare("UPDATE ebeam_batches SET pattern_list_curated = 0 WHERE id = ?").run(id);
}

/** One signed-in person with one loading and one Job in it, which is where most cases start. */
async function started(): Promise<{ owner: ActiveCaller; loading: Loading }> {
  const owner = insertPerson("designer_one");
  signIn(owner);
  const created = await run({ type: "create_loading", slotId: null });
  return { owner, loading: await run({ type: "add_job", batchId: created.id }) };
}

/**
 * The owner's own flow edit page: a Batch filed under one of their own e-beam
 * steps, which is the path `왜 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐` is
 * about.
 */
async function startedOnOwnFlow(): Promise<{
  owner: ActiveCaller;
  stepId: number;
  loading: Loading;
}> {
  const owner = insertPerson("designer_one");
  signIn(owner);
  const stepId = insertStep(owner, "a chip");
  const created = await run({ type: "create_loading", slotId: null, flowStepId: stepId });
  return { owner, stepId, loading: await run({ type: "add_job", batchId: created.id }) };
}

/**
 * An operator's Batch filed under a run they open and run themselves, which is
 * the origin that offers more than one flow step: every step the run holds.
 */
async function startedOnRun(): Promise<{ owner: ActiveCaller; slot: number; loading: Loading }> {
  const owner = insertPerson("operator");
  signIn(owner);
  const slot = insertSlot(owner, owner);
  const created = await run({ type: "create_loading", slotId: slot });
  return { owner, slot, loading: await run({ type: "add_job", batchId: created.id }) };
}

/** One chip of this person's with one e-beam step, booked into their run. */
function bookedStep(owner: ActiveCaller, slot: number, chipName: string): number {
  const stepId = insertStep(owner, chipName);
  bookStep(stepId, slot, owner);
  return stepId;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  const route = await import("@/app/api/beta/ebeam-jobs/route");
  const jobs = await import("./ebeam-jobs");
  const session = await import("./session");
  mod = {
    post: route.POST,
    route,
    readLoading: jobs.readLoading,
    listLoadings: jobs.listLoadings,
    savedLoadingsForSteps: jobs.savedLoadingsForSteps,
    readSlotLoading: jobs.readSlotLoading,
    slotLetter: jobs.slotLetter,
    createSession: session.createSession,
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("starting a loading", () => {
  it("names it Batch1 and puts it in piece2 with nothing in it", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);

    const loading = await run({ type: "create_loading", slotId: null });

    expect(loading.name).toBe("Batch1");
    expect(loading.cassetteType).toBe("piece2");
    expect(loading.windows.map((window) => window.letter)).toEqual(["A", "B", "D"]);
    expect(loading.defaultWindow.letter).toBe("B");
    expect(loading.jobs).toEqual([]);
    expect(loading.chips).toEqual([]);
    expect(loading.mine).toBe(true);
  });

  it("counts up from the highest name this person already holds", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);

    await run({ type: "create_loading", slotId: null });
    const second = await run({ type: "create_loading", slotId: null });

    expect(second.name).toBe("Batch2");
    expect(mod.listLoadings(owner).map((entry) => entry.name)).toEqual(["Batch1", "Batch2"]);
  });

  /* `Batch 추가` opens a popup with the two boxes prefilled to what the server
     would have assigned, so the wire carries both and a confirm without typing
     is today's Batch. */
  it("takes the name and cassette the popup confirmed", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);

    const loading = await run({
      type: "create_loading",
      slotId: null,
      name: "  rehearsal A  ",
      cassetteType: "piece1",
    });

    expect(loading.name).toBe("rehearsal A");
    expect(loading.cassetteType).toBe("piece1");
  });

  it("refuses a blank name the way a rename does, and makes nothing", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);

    expect(await refusal({ type: "create_loading", slotId: null, name: "   " })).toMatchObject({
      status: 400,
    });
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_batches")).toBe(0);
  });

  it("deletes a loading with everything under it", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });

    expect((await send({ type: "delete_loading", batchId: loading.id })).status).toBe(200);

    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_batches")).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_jobs")).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
  });
});

describe("a Job and the window it shoots", () => {
  it("is born as Job1 at 5 nA, 350 µC/cm² and scan step 8, on the cassette's own window", async () => {
    const { loading } = await started();
    const job = loading.jobs[0];

    expect(job.name).toBe("Job1");
    expect(job.currentNa).toBe(5);
    expect(job.doseUcCm2).toBe(350);
    expect(job.scanStep).toBe(8);
    expect(job.window.letter).toBe("B");
    expect(job.window.heightUm).toBe(18_000);
  });

  /**
   * THE CASE THE WHOLE SCHEMA IS SHAPED FOR. One Job, one letter, two cassettes,
   * two different physical windows: 28 mm under piece2 and 8 mm under piece1.
   * Anything that treated the letter as the window would read one height here.
   */
  it("reads window A as 28 mm under piece2 and 8 mm under piece1, unmoved", async () => {
    const { loading } = await started();
    const onA = await run({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "A" });
    expect(onA.jobs[0].window.heightUm).toBe(28_000);

    const moved = await run({ type: "set_cassette", batchId: loading.id, cassetteType: "piece1" });

    expect(moved.jobs[0].window.letter).toBe("A");
    expect(moved.jobs[0].window.heightUm).toBe(8_000);
    expect(moved.windows.map((window) => window.letter)).toEqual(["A", "B"]);
  });

  it("refuses C, which is a seat the machine has and no chip goes in", async () => {
    const { loading } = await started();

    expect(await refusal({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "C" })).toEqual({
      status: 409,
      code: "window_not_on_cassette",
    });
  });

  it("refuses piece1's D while allowing piece2's, the same letter twice", async () => {
    const { loading } = await started();
    await run({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "D" });
    await run({ type: "set_cassette", batchId: loading.id, cassetteType: "piece2" });

    const onPiece1 = await run({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "B" });
    expect(onPiece1.jobs[0].window.letter).toBe("B");
    await run({ type: "set_cassette", batchId: loading.id, cassetteType: "piece1" });

    expect(await refusal({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "D" })).toEqual({
      status: 409,
      code: "window_not_on_cassette",
    });
  });

  it("refuses the cassette change while a Job sits in a window the new one lacks", async () => {
    const { owner, loading } = await started();
    await run({ type: "edit_job", jobId: loading.jobs[0].id, currentNa: 5, doseUcCm2: 350, scanStep: 8, windowKey: "D" });

    expect(await refusal({ type: "set_cassette", batchId: loading.id, cassetteType: "piece1" })).toEqual({
      status: 409,
      code: "cassette_window_occupied",
    });
    expect(mod.readLoading(owner, loading.id).cassetteType).toBe("piece2");
  });

  it("refuses it for a chip in that window too, not only a Job", async () => {
    const { loading } = await started();
    await run({ type: "add_chip", batchId: loading.id, windowKey: "D" });

    expect(await refusal({ type: "set_cassette", batchId: loading.id, cassetteType: "piece1" })).toEqual({
      status: 409,
      code: "cassette_window_occupied",
    });
  });

  it("deletes a Job's placements with it", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });

    const after = await run({ type: "delete_job", jobId: loading.jobs[0].id });

    expect(after.jobs).toEqual([]);
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
  });
});

/**
 * `장비 스펙상 이 current/dose 조건에서 scan step은 최소 {n} 이상이어야 합니다`, and
 * the floor for 5 nA / 350 µC/cm² under the lab's dwell settings is 8.
 *
 * The refusal is the faithful half and it stays. What this module does NOT do is
 * write the floor into the box, so the cases below check that a Job holds the
 * number that was sent and not the one the equipment allows.
 */
/**
 * THE ALIGNMENT MARKERS, THROUGH THE REAL ROUTE.
 *
 * `\uB610 \uCD94\uAC00\uD558\uACE0 \uC2F6\uC740 \uAE30\uB2A5\uC774 \uC788\uB294\uB370, Job\uC5D0\uC11C \uC815\uB82C \uB9C8\uCEE4\uB97C \uCD94\uAC00\uD558\uB294 \uAE30\uB2A5\uC774\uC57C.` The
 * figures below are `data/design-rules/base.gds`'s own crosses, written out
 * rather than read off the module, so a case here would fail against a column
 * default somebody changed.
 *
 * THE LAST CASE IS THE ONE THE OWNER ASKED FOR SEPARATELY. `\uB9C8\uCEE4\uB294 \uB178\uAD11\uD558\uB294
 * \uD328\uD134\uC774 \uC544\uB2C8\uACE0 \uADF8\uB0E5 \uC708\uB3C4\uC6B0\uC5D0 \uD45C\uC2DC\uB9CC \uB418\uBA74 \uB418\uB294\uAC70\uB2C8\uAE4C \uC870\uC2EC\uD574!`
 */
describe("a Job's alignment markers", () => {
  const BOTH = {
    armUm: 1500,
    widthUm: 5,
    p: { xUm: -9000, yUm: 6000 },
    q: { xUm: 9000, yUm: 6000 },
    r: { xUm: -9000, yUm: -6000 },
    s: { xUm: 9000, yUm: -6000 },
  };

  it("is born with base.gds's P and Q and no R or S", async () => {
    const { loading } = await started();

    expect(loading.jobs[0].markers).toEqual({
      armUm: 1500,
      widthUm: 5,
      p: { xUm: -9000, yUm: 6000 },
      q: { xUm: 9000, yUm: 6000 },
      r: null,
      s: null,
    });
  });

  /**
   * THE CREATE POPUP'S OWN PRESS. `마커 설정을 Job 생성할 때 입력 팝업창에서도 값을
   * 설정할 수 있게 해줘.` One command makes the Job and states its markers, so a
   * reader who ticks R and S while creating does not have to make the Job, find
   * its row and open a second popup.
   */
  it("takes markers on the press that creates the Job", async () => {
    const { owner, loading } = await started();

    const after = await run({ type: "add_job", batchId: loading.id, markers: BOTH });
    const made = after.jobs[after.jobs.length - 1];

    expect(made.markers).toEqual(BOTH);
    expect(mod.readLoading(owner, loading.id).jobs.at(-1)?.markers).toEqual(BOTH);
  });

  /**
   * A COMMAND NAMING NO MARKERS STILL MAKES A JOB, on 0052's column defaults,
   * which are base.gds's P and Q and no R or S. The create popup always states
   * its markers now, typed into boxes that open empty, so this is what an older
   * caller that names none still gets.
   */
  it("makes the same Job whether a command states 0052's default markers or not", async () => {
    const { loading } = await started();

    const stated = await run({ type: "add_job", batchId: loading.id, markers: TWO_MARKERS });
    const silent = await run({ type: "add_job", batchId: loading.id });

    expect(stated.jobs.at(-1)?.markers).toEqual(silent.jobs.at(-1)?.markers);
    expect(silent.jobs.at(-1)?.markers).toEqual(TWO_MARKERS);
  });

  it("takes all four and reads them back on a fresh read", async () => {
    const { owner, loading } = await started();

    const after = await run({
      type: "set_job_markers",
      jobId: loading.jobs[0].id,
      markers: BOTH,
    });

    expect(after.jobs[0].markers).toEqual(BOTH);
    expect(mod.readLoading(owner, loading.id).jobs[0].markers).toEqual(BOTH);
  });

  /* `\uCCB4\uD06C\uBC15\uC2A4 \uB204\uB974\uBA74 \uD65C\uC131\uD654\uB418\uB294 \uD615\uC2DD`, in both directions: the box comes
     off again and the pair goes back to nothing rather than to a coordinate
     nobody can see. */
  it("takes R back off again", async () => {
    const { owner, loading } = await started();
    await run({ type: "set_job_markers", jobId: loading.jobs[0].id, markers: BOTH });

    const after = await run({
      type: "set_job_markers",
      jobId: loading.jobs[0].id,
      markers: { ...BOTH, r: null },
    });

    expect(after.jobs[0].markers.r).toBeNull();
    expect(after.jobs[0].markers.s).toEqual({ xUm: 9000, yUm: -6000 });
    expect(mod.readLoading(owner, loading.id).jobs[0].markers.r).toBeNull();
  });

  it("refuses half a marker, an arm of zero and a figure no cassette could hold", async () => {
    const { loading } = await started();
    const jobId = loading.jobs[0].id;

    for (const markers of [
      { ...BOTH, r: { xUm: -9000 } },
      { ...BOTH, armUm: 0 },
      { ...BOTH, widthUm: -5 },
      { ...BOTH, p: { xUm: 100_001, yUm: 0 } },
    ]) {
      expect(await refusal({ type: "set_job_markers", jobId, markers }), JSON.stringify(markers))
        .toEqual({ status: 400, code: "invalid_input" });
    }
  });

  it("refuses somebody else's Job", async () => {
    const { loading } = await started();
    const stranger = insertPerson("designer_two");
    signIn(stranger);

    expect(
      await refusal({ type: "set_job_markers", jobId: loading.jobs[0].id, markers: BOTH }),
    ).toEqual({ status: 404, code: "not_found" });
  });

  /**
   * WHAT THE OWNER WARNED ABOUT, AS A ROW COUNT. A marker is ten scalars on the
   * Job, so turning all four on writes no placement, puts nothing in the pattern
   * list and leaves the stored list exactly as it was. The TypeScript half of the
   * same claim is in alignment-markers.test.ts, where a marker handed to the
   * placement arithmetic fails to compile.
   */
  it("writes no placement and puts nothing in the pattern list", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });
    const stored = () =>
      (
        fixture.db
          .prepare("SELECT pattern_list, pattern_list_curated FROM ebeam_batches WHERE id = ?")
          .get(loading.id) as { pattern_list: string; pattern_list_curated: number }
      );
    const before = stored();

    const after = await run({
      type: "set_job_markers",
      jobId: loading.jobs[0].id,
      markers: BOTH,
    });

    expect(after.jobs[0].markers.r).not.toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
    expect(after.jobs[0].placements).toEqual([]);
    expect(stored()).toEqual(before);
    // The one pattern the reader loaded is still the list, and the four markers
    // are in none of it.
    expect(after.patterns.map((pattern) => patternKey(pattern))).toEqual([stepKey(stepId)]);
  });
});

describe("the scan step the equipment allows", () => {
  it("refuses one step below the floor and leaves the Job as it was", async () => {
    const { loading } = await started();
    const params = {
      type: "edit_job",
      jobId: loading.jobs[0].id,
      currentNa: 5,
      doseUcCm2: 350,
      windowKey: "B",
    };

    expect(await refusal({ ...params, scanStep: 7 })).toEqual({
      status: 400,
      code: "scan_step_below_floor",
    });
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_jobs WHERE scan_step = 7")).toBe(0);
  });

  it("takes the floor itself and anything coarser", async () => {
    const { loading } = await started();
    const params = {
      type: "edit_job",
      jobId: loading.jobs[0].id,
      currentNa: 5,
      doseUcCm2: 350,
      windowKey: "B",
    };

    expect((await run({ ...params, scanStep: 8 })).jobs[0].scanStep).toBe(8);
    expect((await run({ ...params, scanStep: 40 })).jobs[0].scanStep).toBe(40);
  });

  it("publishes the floor on the Job without putting it in the box", async () => {
    const { loading } = await started();

    const coarse = await run({
      type: "edit_job",
      jobId: loading.jobs[0].id,
      currentNa: 5,
      doseUcCm2: 350,
      scanStep: 40,
      windowKey: "B",
    });

    expect(coarse.jobs[0].minScanStep).toBe(8);
    expect(coarse.jobs[0].scanStep).toBe(40);
  });

  it("answers the floor for a pair nobody has saved, and writes nothing", async () => {
    await started();
    const before = countOf("SELECT COUNT(*) AS n FROM ebeam_jobs");

    const answer = await send({ type: "scan_step_floor", currentNa: 5, doseUcCm2: 350 });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ loading: null, minScanStep: 8 });
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_jobs")).toBe(before);
  });

  it("refuses a current, a dose or a step the machine cannot take at all", async () => {
    const { loading } = await started();
    const base = {
      type: "edit_job",
      jobId: loading.jobs[0].id,
      currentNa: 5,
      doseUcCm2: 350,
      scanStep: 8,
      windowKey: "B",
    };

    for (const bad of [{ currentNa: 0 }, { doseUcCm2: 0 }, { scanStep: 0 }, { scanStep: 1.5 }]) {
      expect(await refusal({ ...base, ...bad }), JSON.stringify(bad)).toEqual({
        status: 400,
        code: "invalid_input",
      });
    }
  });
});

describe("placing a pattern", () => {
  it("places the same pattern twice in one Job, both under the same letter", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });

    await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });
    const twice = await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });

    expect(twice.jobs[0].placements).toHaveLength(2);
    expect(twice.jobs[0].placements.map((placement) => placement.letter)).toEqual(["a", "a"]);
    expect(twice.jobs[0].placements.map((placement) => placement.centerXUm)).toEqual([0, 0]);
  });

  it("moves one placement's coordinates without touching the other", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });
    const two = await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });

    const moved = await run({
      type: "edit_placement",
      placementId: two.jobs[0].placements[1].id,
      centerXUm: -1200,
      centerYUm: 4000,
      chipMarks: null,
    });

    expect(moved.jobs[0].placements.map((placement) => [placement.centerXUm, placement.centerYUm])).toEqual([
      [0, 0],
      [-1200, 4000],
    ]);
  });

  /**
   * THE GROUP DRAG, WHOSE WHOLE CLAIM IS THE GAPS. `드래그해서 여러 패턴
   * 한꺼번에 이동하는것도 가능하게 해줘`, and `묶음 이동이 모양을 망가뜨리면 그건
   * 이동이 아닙니다`. The three start at coordinates whose differences are not
   * multiples of anything, so a command that snapped each centre on its own
   * would show up here rather than in a screenshot.
   */
  it("carries every placement by one delta and leaves the gaps alone", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: 0, centerYUm: 0 });
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: 50, centerYUm: -25 });
    const three = await run({
      type: "place_pattern",
      jobId,
      pattern: onStep(stepId),
      centerXUm: 12_345.678,
      centerYUm: 2_345.678,
    });
    const ids = three.jobs[0].placements.map((placement) => placement.id);

    const moved = await run({ type: "move_placements", placementIds: ids, dxUm: -700, dyUm: 1_300 });
    const after = moved.jobs[0].placements;

    expect(after.map((p) => [p.centerXUm, p.centerYUm])).toEqual([
      [-700, 1_300],
      [-650, 1_275],
      [11_645.678, 3_645.678],
    ]);
    // The claim said as the gesture means it: every gap is what it was.
    expect(after[1].centerXUm - after[0].centerXUm).toBe(50);
    expect(after[2].centerYUm - after[1].centerYUm).toBe(2_370.678);
  });

  /** A typed third decimal is the pattern's, not the gesture's. `물론 입력하는 경우엔 소수점 셋째 자리까지`. */
  it("leaves a typed third decimal standing after a group move", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    const one = await run({
      type: "place_pattern",
      jobId,
      pattern: onStep(stepId),
      centerXUm: 1_234.567,
      centerYUm: -987.654,
    });

    const moved = await run({
      type: "move_placements",
      placementIds: [one.jobs[0].placements[0].id],
      dxUm: 1_000,
      dyUm: -1_000,
    });

    expect(moved.jobs[0].placements[0].centerXUm).toBeCloseTo(2_234.567, 6);
    expect(moved.jobs[0].placements[0].centerYUm).toBeCloseTo(-1_987.654, 6);
  });

  /**
   * ONE REFUSED ID REFUSES THE WHOLE MOVE, which is the reason the command takes
   * a list at all. A half-moved group is the worst outcome available here: the
   * schema keeps no history, so nobody could put it back.
   */
  it("moves nothing at all when one id in the list is not this caller's", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: 4_000, centerYUm: 1_000 });
    const mine = await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: -4_000, centerYUm: -1_000 });
    const ids = mine.jobs[0].placements.map((placement) => placement.id);

    const stranger = insertPerson("designer_two");
    signIn(stranger);
    const theirStep = insertStep(stranger, "their chip");
    const theirLoading = await run({ type: "create_loading", slotId: null });
    const theirJob = await run({ type: "add_job", batchId: theirLoading.id });
    const theirs = await run({
      type: "place_pattern",
      jobId: theirJob.jobs[0].id,
      pattern: onStep(theirStep),
    });
    const theirPlacement = theirs.jobs[0].placements[0].id;
    signIn(owner);

    expect(
      await refusal({
        type: "move_placements",
        placementIds: [...ids, theirPlacement],
        dxUm: 9_000,
        dyUm: 0,
      }),
    ).toEqual({ status: 404, code: "not_found" });
    // Every row, the stranger's included, exactly where it was.
    expect(
      fixture.db
        .prepare("SELECT center_x_um AS x, center_y_um AS y FROM loading_placements ORDER BY id")
        .all(),
    ).toEqual([
      { x: 4_000, y: 1_000 },
      { x: -4_000, y: -1_000 },
      { x: 0, y: 0 },
    ]);
  });

  it("moves nothing when an id in the list names no placement at all", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const one = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onStep(stepId),
      centerXUm: 2_500,
      centerYUm: 0,
    });

    expect(
      await refusal({
        type: "move_placements",
        placementIds: [one.jobs[0].placements[0].id, 999_999],
        dxUm: 1_000,
        dyUm: 0,
      }),
    ).toEqual({ status: 404, code: "not_found" });
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements WHERE center_x_um = 2500")).toBe(1);
  });

  /**
   * A LIST WITH THE SAME ID TWICE MOVES THAT ROW ONCE. The schema would take it,
   * and applying the delta twice is exactly the broken arrangement the command's
   * shape exists to rule out.
   */
  it("collapses a repeated id rather than moving its row twice", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const one = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onStep(stepId),
      centerXUm: 0,
      centerYUm: 0,
    });
    const id = one.jobs[0].placements[0].id;

    const moved = await run({ type: "move_placements", placementIds: [id, id, id], dxUm: 300, dyUm: 0 });

    expect(moved.jobs[0].placements[0].centerXUm).toBe(300);
  });

  /** Two Jobs of one loading move together, because a Job is a beam setting and not a region. */
  it("carries placements of two Jobs in one loading", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const second = await run({ type: "add_job", batchId: loading.id });
    await run({ type: "place_pattern", jobId: second.jobs[0].id, pattern: onStep(stepId), centerXUm: 1_000, centerYUm: 0 });
    const both = await run({ type: "place_pattern", jobId: second.jobs[1].id, pattern: onStep(stepId), centerXUm: -1_000, centerYUm: 0 });
    const ids = both.jobs.flatMap((job) => job.placements.map((placement) => placement.id));

    const moved = await run({ type: "move_placements", placementIds: ids, dxUm: 500, dyUm: 0 });

    expect(moved.jobs.flatMap((job) => job.placements.map((p) => p.centerXUm))).toEqual([1_500, -500]);
  });

  it("refuses an empty list rather than answering a loading nothing happened to", async () => {
    await started();

    expect(await refusal({ type: "move_placements", placementIds: [], dxUm: 1, dyUm: 1 })).toEqual({
      status: 400,
      code: "invalid_input",
    });
  });

  it("refuses a pattern from somebody else's chip and stores nothing", async () => {
    const { loading } = await started();
    const stranger = insertPerson("designer_two");
    const theirs = insertStep(stranger, "their chip");

    expect(await refusal({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(theirs) })).toEqual({
      status: 404,
      code: "not_found",
    });
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
  });

  /**
   * `사라진 패턴 {n}개가 배치에 남아 있어 이 시간에 포함되지 않았습니다.` The old
   * tool keeps a placement whose pattern has gone and counts it, and 0051's SET
   * NULL is how that survives a real foreign key.
   */
  it("keeps a placement whose flow step has been deleted, and counts it", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const jobId = loading.jobs[0].id;
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId) });

    fixture.db.prepare("DELETE FROM flow_steps WHERE id = ?").run(stepId);
    const after = mod.readLoading(owner, loading.id);

    expect(after.jobs[0].placements).toHaveLength(2);
    expect(after.jobs[0].placements.map((placement) => placement.pattern)).toEqual([null, null]);
    expect(after.jobs[0].placements.map((placement) => placement.letter)).toEqual([null, null]);
    expect(after.unresolvedPlacementCount).toBe(2);
  });

  it("lets the person delete one of them", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    const placed = await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });

    const after = await run({ type: "delete_placement", placementId: placed.jobs[0].placements[0].id });

    expect(after.jobs[0].placements).toEqual([]);
  });
});

/**
 * `슬롯 글자는 위치에서 파생되고 배치 행에 없습니다. 순서를 바꾸면 slot_index만 다시
 * 쓰고, 배치의 표시 글자는 다음 읽기에서 저절로 따라옵니다.`
 */
describe("the a/b/c order of the pattern list", () => {
  it("renames every placement's letter when the list is reordered", async () => {
    const { owner, loading } = await started();
    const first = insertStep(owner, "chip one");
    const second = insertStep(owner, "chip two");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(first) });
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(second) });
    const placed = await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(second) });
    expect(placed.patterns.map((pattern) => pattern.letter)).toEqual(["a", "b"]);
    expect(placed.jobs[0].placements[0].letter).toBe("b");

    const reordered = await run({
      type: "reorder_patterns",
      batchId: loading.id,
      patterns: [second, first].map(onStep),
    });

    expect(reordered.patterns.map((pattern) => patternKey(pattern))).toEqual([
      stepKey(second),
      stepKey(first),
    ]);
    expect(reordered.jobs[0].placements[0].letter).toBe("a");
  });

  it("refuses an order that is not the list it is ordering", async () => {
    const { owner, loading } = await started();
    const first = insertStep(owner, "chip one");
    const second = insertStep(owner, "chip two");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(first) });
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(second) });

    for (const ids of [[first], [first, first], [first, second, second]]) {
      const patterns = ids.map(onStep);
      expect(await refusal({ type: "reorder_patterns", batchId: loading.id, patterns })).toEqual({
        status: 409,
        code: "stale_state",
      });
    }
    expect(
      mod.readLoading(owner, loading.id).patterns.map((pattern) => patternKey(pattern)),
    ).toEqual([stepKey(first), stepKey(second)]);
  });

  /* THE LEGACY ARM, AND ONLY IT. A Batch born since `createLoading` set the flag
     is a selection from its first read, so a step added to a flow afterwards
     reaches its list through the picker and not by appearing in it. What this
     case holds is the promise made to the rows that predate that. */
  it("offers a pattern a legacy list has never been told about, after the ones it has", async () => {
    const { owner, slot, loading } = await startedOnRun();
    asLegacyBatch(loading.id);
    const first = bookedStep(owner, slot, "chip one");
    const second = bookedStep(owner, slot, "chip two");
    await run({ type: "reorder_patterns", batchId: loading.id, patterns: [second, first].map(onStep) });

    const third = bookedStep(owner, slot, "chip three");

    expect(
      mod.readLoading(owner, loading.id).patterns.map((pattern) => patternKey(pattern)),
    ).toEqual([stepKey(second), stepKey(first), stepKey(third)]);
  });

  it("keeps counting in letters past the twenty-sixth, where the old builder leaves the alphabet", () => {
    expect([0, 1, 25, 26, 27].map(mod.slotLetter)).toEqual(["a", "b", "z", "aa", "ab"]);
  });
});

describe("who may see and change a loading", () => {
  it("answers not_found for somebody else's loading, on a read and on a write alike", async () => {
    const { loading } = await started();
    const stranger = insertPerson("designer_two");
    signIn(stranger);

    expect(() => mod.readLoading(stranger, loading.id)).toThrow("not_found");
    expect(await refusal({ type: "add_job", batchId: loading.id })).toEqual({
      status: 404,
      code: "not_found",
    });
    expect(await refusal({ type: "delete_loading", batchId: loading.id })).toEqual({
      status: 404,
      code: "not_found",
    });
  });

  /**
   * The 담당자 of the run this loading is for. They have to load the cassette, so
   * they may read the arrangement; it is not theirs, so they may not change it.
   */
  it("lets the slot's named operator read it and refuses their writes", async () => {
    const owner = insertPerson("designer_one");
    const operator = insertPerson("operator_two");
    signIn(owner);
    const slotId = insertSlot(owner, operator);
    const loading = await run({ type: "create_loading", slotId });

    const seen = mod.readLoading(operator, loading.id);
    expect(seen.name).toBe("Batch1");
    expect(seen.mine).toBe(false);

    signIn(operator);
    expect(await refusal({ type: "add_job", batchId: loading.id })).toEqual({
      status: 404,
      code: "not_found",
    });
  });

  it("gives a loading with no slot no second reader at all", async () => {
    const { loading } = await started();
    const operator = insertPerson("operator_two");
    insertSlot(operator, operator);

    expect(() => mod.readLoading(operator, loading.id)).toThrow("not_found");
  });

  it("refuses a loading for a run this person has nothing to do with", async () => {
    const owner = insertPerson("designer_one");
    const other = insertPerson("operator_two");
    signIn(owner);
    const theirSlot = insertSlot(other, other);

    expect(await refusal({ type: "create_loading", slotId: theirSlot })).toEqual({
      status: 404,
      code: "not_found",
    });
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_batches")).toBe(0);
  });

  it("refuses everything to a caller with no session", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const loading = await run({ type: "create_loading", slotId: null });
    cookie = undefined;

    expect(await refusal({ type: "add_job", batchId: loading.id })).toEqual({
      status: 401,
      code: "unauthorized",
    });
  });
});

/**
 * `들어오는 길이 둘, 빌더는 하나`. What each way in resolves to, and that
 * resolving either of them writes nothing.
 *
 * THE ROW COUNTS ARE THE POINT OF HALF OF THESE. A link is where a fifth
 * read-that-writes would get back in: the far end has nothing to show, so it is
 * tempting to make something, and section 8 item 9 refuses exactly that. Every
 * case here that resolves a way in counts the four tables on both sides.
 */
describe("the two ways into the builder", () => {
  function rows(): Record<string, number> {
    return {
      batches: countOf("SELECT COUNT(*) AS n FROM ebeam_batches"),
      jobs: countOf("SELECT COUNT(*) AS n FROM ebeam_jobs"),
      chips: countOf("SELECT COUNT(*) AS n FROM loading_chips"),
      placements: countOf("SELECT COUNT(*) AS n FROM loading_placements"),
    };
  }

  describe("the own-process way in, which is a flow's own e-beam step", () => {
    const named = (caller: ActiveCaller, stepId: number) =>
      (mod.savedLoadingsForSteps(caller, [stepId as never]).get(stepId) ?? []).map(
        (saved) => saved.name,
      );

    /* THE PLACEMENT ARM, which is what every loading built before 0052 answers
       through: that column has been filled in since 0051 and the migration
       deliberately filed none of those rows. */
    it("lists the Batch whose Job is shooting the step, with the Jobs in it", async () => {
      const { owner, loading } = await started();
      const stepId = insertStep(owner, "a chip");
      await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });
      const before = rows();

      expect(mod.savedLoadingsForSteps(owner, [stepId as never]).get(stepId)).toEqual([
        { id: loading.id, name: "Batch1", cassetteType: "piece2", jobNames: ["Job1"] },
      ]);
      expect(rows()).toEqual(before);
    });

    /* THE FILING ARM, AND THE HALF THE PLACEMENT ARM CANNOT ANSWER. A Job carries
       its current, its dose, its scan step, its window and its markers with no
       pattern placed at all, and `그때 어떻게 짰더라` is exactly those figures. */
    it("lists a loading filed under the step with nothing placed in it", async () => {
      const owner = insertPerson("designer_one");
      signIn(owner);
      const stepId = insertStep(owner, "a chip");
      const filed = await run({ type: "create_loading", slotId: null, flowStepId: stepId });
      await run({ type: "add_job", batchId: filed.id });

      expect(named(owner, stepId)).toEqual(["Batch1"]);
      expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
    });

    it("counts a loading once where it is both filed under the step and shooting it", async () => {
      const owner = insertPerson("designer_one");
      signIn(owner);
      const stepId = insertStep(owner, "a chip");
      const filed = await run({ type: "create_loading", slotId: null, flowStepId: stepId });
      const withJob = await run({ type: "add_job", batchId: filed.id });
      await run({ type: "place_pattern", jobId: withJob.jobs[0].id, pattern: onStep(stepId) });

      expect(named(owner, stepId)).toEqual(["Batch1"]);
    });

    it("names nothing for an exposure nobody has rehearsed, so the pane shows the press alone", async () => {
      const { owner } = await started();
      const stepId = insertStep(owner, "a chip");
      const before = rows();

      expect(mod.savedLoadingsForSteps(owner, [stepId as never]).size).toBe(0);
      expect(rows()).toEqual(before);
    });

    it("asks for nothing when a flow carries no exposure at all", async () => {
      const { owner } = await started();

      expect(mod.savedLoadingsForSteps(owner, []).size).toBe(0);
    });

    /* A 담당자 may place a commissioner's step in their own rehearsal, and the
       commissioner may see nothing of it. Listed against that Batch the link
       would answer 404 at the far end, which is worse than no link. */
    it("never names somebody else's Batch, even where that Batch holds the step", async () => {
      const { owner, loading } = await started();
      const stepId = insertStep(owner, "a chip");
      await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });

      const other = insertPerson("designer_two");

      expect(mod.savedLoadingsForSteps(other, [stepId as never]).size).toBe(0);
    });

    /* `여러 개의 Job을 만들어서 저장할 수 있도록 하는게 좋을듯.` The function this
       replaced answered the oldest Batch and nothing else, so the second
       rehearsal of one step was unreachable from the flow it belongs to. */
    it("lists every rehearsal of one step, oldest first", async () => {
      const { owner, loading } = await started();
      const stepId = insertStep(owner, "a chip");
      await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });
      const second = await run({ type: "create_loading", slotId: null });
      const withJob = await run({ type: "add_job", batchId: second.id });
      await run({ type: "place_pattern", jobId: withJob.jobs[0].id, pattern: onStep(stepId) });

      expect(named(owner, stepId)).toEqual(["Batch1", "Batch2"]);
    });

    /* Filing is the same entitlement as placing, which is `assertPlaceable`: a
       step on somebody else's chip answers the not_found a step that does not
       exist answers, so the parameter cannot be used to learn a chip has an
       exposure on it. */
    it("refuses to file a loading under somebody else's exposure", async () => {
      const stranger = insertPerson("designer_two");
      const stepId = insertStep(stranger, "a chip");
      const owner = insertPerson("designer_one");
      signIn(owner);

      expect(await refusal({ type: "create_loading", slotId: null, flowStepId: stepId })).toEqual({
        status: 404,
        code: "not_found",
      });
    });
  });

  describe("the commissioned way in, which is a slot's holdings list", () => {
    /** Two operators on one window: the first opened it, the second is its 담당자. */
    function openWindow(): { opener: ActiveCaller; inCharge: ActiveCaller; slotId: number } {
      const opener = insertPerson("operator_one");
      const inCharge = insertPerson("operator_two");
      return { opener, inCharge, slotId: insertSlot(opener, inCharge) };
    }

    it("gives the run's own loading to the 담당자, read-only", async () => {
      const { opener, inCharge, slotId } = openWindow();
      signIn(opener);
      const loading = await run({ type: "create_loading", slotId });
      const before = rows();

      const seen = mod.readSlotLoading(inCharge, slotId as never);

      expect(seen?.id).toBe(loading.id);
      expect(seen?.slotId).toBe(slotId);
      expect(seen?.mine).toBe(false);
      expect(rows()).toEqual(before);
    });

    it("gives the owner their own, writable", async () => {
      const { opener, slotId } = openWindow();
      signIn(opener);
      await run({ type: "create_loading", slotId });

      expect(mod.readSlotLoading(opener, slotId as never)?.mine).toBe(true);
    });

    /* The state behind the empty state, and the one a link most wants to write
       its way out of. A window the lab opened this morning has no rehearsal in
       it, and saying so costs nothing. */
    it("answers null for a run nobody has rehearsed, and makes no Batch", () => {
      const { inCharge, slotId } = openWindow();
      const before = rows();

      expect(mod.readSlotLoading(inCharge, slotId as never)).toBeNull();
      expect(rows()).toEqual(before);
      expect(before.batches).toBe(0);
    });

    it("refuses somebody who neither opened the run nor is named on it", async () => {
      const { opener, slotId } = openWindow();
      signIn(opener);
      await run({ type: "create_loading", slotId });
      const stranger = insertPerson("designer_one");

      expect(() => mod.readSlotLoading(stranger, slotId as never)).toThrow("not_found");
    });

    it("answers a run that does not exist the same way, so a URL teaches nothing", () => {
      const stranger = insertPerson("designer_one");

      expect(() => mod.readSlotLoading(stranger, 9999 as never)).toThrow("not_found");
    });

    it("keeps a loose rehearsal out of every run", async () => {
      const { opener, inCharge, slotId } = openWindow();
      signIn(opener);
      await run({ type: "create_loading", slotId: null });

      expect(mod.readSlotLoading(inCharge, slotId as never)).toBeNull();
    });

    it("names the oldest where the run holds two, because a window states how many it loads", async () => {
      const { opener, inCharge, slotId } = openWindow();
      signIn(opener);
      const first = await run({ type: "create_loading", slotId });
      await run({ type: "create_loading", slotId });

      expect(mod.readSlotLoading(inCharge, slotId as never)?.id).toBe(first.id);
    });
  });
});

/**
 * `GET이 행을 만듭니다` is the old tool's shape and section 8 item 9 refuses it.
 * The cheapest proof that it cannot happen here is that the route has no reader.
 */
describe("the route's own shape", () => {
  it("offers a write and no read", () => {
    expect(Object.keys(mod.route)).toEqual(["POST"]);
  });
});

/**
 * `지우고 재선택 할 수 있도록 해주면 좋겠어. 노광을 안 할 수도 있는거니까 시간
 * 모자라서.` The list used to be every e-beam step this person could place, with
 * the stored column saying only what order to show them in. It is a selection
 * now, and the pair these cases are for is that the default did not move: the
 * list still fills itself until somebody takes a pattern out of it.
 */
describe("choosing what is in the pattern list", () => {
  /* `차라리 그냥 첫 화면에서 패턴 아무것도 없게 하고 +를 누르면 ... 패턴을 직접
     추가하게 하는게 나을것같어.` A Batch that filled itself put patterns in the
     list nobody had chosen, and the reader's first job was working out which of
     them to take back out. */
  it("opens a new Batch with nothing in the list, however many patterns are on offer", async () => {
    const owner = insertPerson("operator");
    signIn(owner);
    const slot = insertSlot(owner, owner);
    const first = bookedStep(owner, slot, "chip one");
    const second = bookedStep(owner, slot, "chip two");

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(loading.patterns).toEqual([]);
    expect(
      loading.candidates.map((candidate) => [patternKey(candidate), candidate.chosen]),
    ).toEqual([
      [stepKey(first), false],
      [stepKey(second), false],
    ]);
  });

  it("still fills a list nobody has curated with every step its origin offers", async () => {
    const { owner, slot, loading } = await startedOnRun();
    asLegacyBatch(loading.id);
    const first = bookedStep(owner, slot, "chip one");
    const second = bookedStep(owner, slot, "chip two");

    const after = mod.readLoading(owner, loading.id);

    expect(after.patterns.map((pattern) => patternKey(pattern))).toEqual([stepKey(first), stepKey(second)]);
    expect(after.candidates.map((candidate) => candidate.chosen)).toEqual([true, true]);
  });

  it("drops one and keeps the rest, and stops filling itself from then on", async () => {
    const { owner, slot, loading } = await startedOnRun();
    asLegacyBatch(loading.id);
    const first = bookedStep(owner, slot, "chip one");
    const second = bookedStep(owner, slot, "chip two");

    const after = await run({ type: "remove_pattern", batchId: loading.id, pattern: onStep(first) });
    expect(after.patterns.map((pattern) => patternKey(pattern))).toEqual([stepKey(second)]);

    const third = bookedStep(owner, slot, "chip three");
    const later = mod.readLoading(owner, loading.id);

    expect(later.patterns.map((pattern) => patternKey(pattern))).toEqual([stepKey(second)]);
    expect(later.candidates.map((candidate) => [patternKey(candidate), candidate.chosen])).toEqual([
      [stepKey(first), false],
      [stepKey(second), true],
      [stepKey(third), false],
    ]);
  });

  it("empties the list, which is the state a loading with no exposure left is in", async () => {
    const { owner, stepId: only, loading } = await startedOnOwnFlow();
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(only) });

    const after = await run({ type: "remove_pattern", batchId: loading.id, pattern: onStep(only) });

    expect(after.patterns).toEqual([]);
    expect(mod.readLoading(owner, loading.id).patterns).toEqual([]);
    expect(after.candidates.map((candidate) => candidate.chosen)).toEqual([false]);
  });

  it("puts a dropped pattern back at the end of the list, so no letter already on screen moves", async () => {
    const { owner, loading } = await started();
    const first = insertStep(owner, "chip one");
    const second = insertStep(owner, "chip two");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(first) });
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(second) });
    await run({ type: "remove_pattern", batchId: loading.id, pattern: onStep(first) });

    const after = await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(first) });

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [stepKey(second), "a"],
      [stepKey(first), "b"],
    ]);
  });

  /* An uncurated Batch stores an order hint over the front of its list and the
     rest is the live tail, so a tail pattern edited from its row's pen has no
     entry yet. Appending one after the hint would put it ahead of the tail
     patterns before it and give them new letters. */
  it("leaves every letter where it was when it edits a tail pattern of an uncurated Batch", async () => {
    const { owner, slot, loading } = await startedOnRun();
    const steps = ["chip a", "chip b", "chip c"].map((name) => bookedStep(owner, slot, name));
    asLegacyBatch(loading.id);
    const before = mod.readLoading(owner, loading.id).patterns.map((pattern) => patternKey(pattern));

    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onStep(steps[1]),
      layers: [{ layer: 1, datatype: 0 }],
    });

    expect(after.patterns.map((pattern) => patternKey(pattern))).toEqual(before);
    expect(after.patterns.map((pattern) => pattern.exposedLayers)).toEqual([
      null,
      [{ layer: 1, datatype: 0 }],
      null,
    ]);
    expect(
      countOf("SELECT pattern_list_curated AS n FROM ebeam_batches WHERE id = ?", loading.id),
    ).toBe(0);
  });

  /* An upload imported into an uncurated Batch is not in its live tail, so it
     goes after all of it, which is where the letters run out to. */
  it("adds an import to an uncurated Batch after every letter already on screen", async () => {
    const { owner, slot, loading } = await startedOnRun();
    const steps = ["chip a", "chip b"].map((name) => bookedStep(owner, slot, name));
    asLegacyBatch(loading.id);
    const layoutId = insertLayout(owner, "own.gds");

    const after = await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [stepKey(steps[0]), "a"],
      [stepKey(steps[1]), "b"],
      [layoutKey(layoutId), "c"],
    ]);
  });

  /* `노광할 레이어를 선택가능하게 하고.` The rehearsal's own narrowing, which is
     not the flow step's priced `exposures[].layers` and never reads it. */
  it("stores which layers a pattern exposes, and answers null for every layer", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "chip one");

    const narrowed = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onStep(stepId),
      layers: [{ layer: 1, datatype: 0 }],
    });
    expect(narrowed.patterns[0].exposedLayers).toEqual([{ layer: 1, datatype: 0 }]);

    const widened = await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId), layers: [] });
    expect(widened.patterns[0].exposedLayers).toBeNull();
  });

  it("refuses a pattern on somebody else's chip exactly as a pattern that never existed", async () => {
    const other = insertPerson("designer_two");
    const theirs = insertStep(other, "their chip");
    const { loading } = await started();

    expect(await refusal({ type: "set_pattern", batchId: loading.id, pattern: onStep(theirs) })).toEqual({
      status: 404,
      code: "not_found",
    });
    expect(await refusal({ type: "set_pattern", batchId: loading.id, pattern: onStep(99_999) })).toEqual({
      status: 404,
      code: "not_found",
    });
  });

  /* A rectangle a reader may name does not stop being theirs because they
     dropped its exposure from the list, which is what made the candidate set and
     the list two different questions. */
  it("still lets a chip be named after its pattern has left the list", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "chip one");
    const chipId = (
      fixture.db.prepare("SELECT chip_id AS id FROM flow_steps WHERE id = ?").get(stepId) as {
        id: number;
      }
    ).id;
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });
    await run({ type: "remove_pattern", batchId: loading.id, pattern: onStep(stepId) });

    const after = await run({ type: "add_chip", batchId: loading.id, windowKey: "B", chipId });

    expect(after.chips[0].chipId).toBe(chipId);
    expect(owner.userId).toBeGreaterThan(0);
  });
});

/**
 * `왜 똑같은 패턴이 4개나 불러와지는 경우가 있는 거지? 레이어가 4개라?`
 *
 * The layers had nothing to do with it. A step on this person's own chip that a
 * slot they also run is holding answers BOTH arms of the candidate set, and the
 * two answers used to be concatenated, so one chip carrying two exposures came
 * back as four candidates reading the same two facts. Four rows of one name is
 * also a radio group with two members per value, which is a group the browser
 * cannot hold the reader's own choice in.
 */
describe("a step both arms of the candidate set can see", () => {
  function bothArms(owner: ActiveCaller): { first: number; second: number; slot: number } {
    const chipId = insertChip(owner, "chip one");
    const first = insertStepOn(chipId, 1);
    const second = insertStepOn(chipId, 2);
    const slot = insertSlot(owner, null);
    bookStep(first, slot, owner);
    bookStep(second, slot, owner);
    return { first, second, slot };
  }

  it("offers it once on a Batch filed under it", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const { first } = bothArms(owner);

    const loading = await run({ type: "create_loading", slotId: null, flowStepId: first });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(first)]);
  });

  /* Chip name and layout are the CHIP's, so two exposures of one chip read the
     same words and the reader picking between them has nothing to pick by. */
  it("says which of the chip's exposures each candidate is", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const { first, second, slot } = bothArms(owner);

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(
      loading.candidates.map((candidate) =>
        candidate.kind === "step"
          ? [patternKey(candidate), candidate.chipName, candidate.position]
          : [patternKey(candidate)],
      ),
    ).toEqual([
      [stepKey(first), "chip one", 1],
      [stepKey(second), "chip one", 2],
    ]);
  });

  it("gives a list nobody has curated one letter for it and not two", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const { first } = bothArms(owner);
    const loading = await run({ type: "create_loading", slotId: null, flowStepId: first });
    asLegacyBatch(loading.id);

    const after = mod.readLoading(owner, loading.id);

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [stepKey(first), "a"],
    ]);
    expect(after.candidates.map((candidate) => candidate.chosen)).toEqual([true]);
  });
});

/**
 * `아 그리고 Job도 그렇고 칩도 그렇고 패턴 목록마냥 순서 바꿀 수 있도록 하는
 * 손잡이 넣어주고.` Neither table has a position column -- 0051 reads both
 * `ORDER BY id` -- so the order lives in the batch's own list document and these
 * cases are what says it survives a read.
 */
describe("the order of the chip and Job lists", () => {
  it("shows chips oldest first until a handle has been dragged", async () => {
    const { loading } = await started();
    await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "left" });
    const two = await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "right" });

    expect(two.chips.map((chip) => chip.name)).toEqual(["left", "right"]);
  });

  it("keeps a chip order across a fresh read", async () => {
    const { owner, loading } = await started();
    await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "left" });
    const two = await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "right" });
    const ids = two.chips.map((chip) => chip.id);

    const moved = await run({
      type: "reorder_chips",
      batchId: loading.id,
      chipIds: [ids[1], ids[0]],
    });

    expect(moved.chips.map((chip) => chip.name)).toEqual(["right", "left"]);
    expect(mod.readLoading(owner, loading.id).chips.map((chip) => chip.name)).toEqual([
      "right",
      "left",
    ]);
  });

  it("keeps a Job order across a fresh read", async () => {
    const { owner, loading } = await started();
    const two = await run({ type: "add_job", batchId: loading.id });
    const ids = two.jobs.map((job) => job.id);
    expect(two.jobs.map((job) => job.name)).toEqual(["Job1", "Job2"]);

    const moved = await run({ type: "reorder_jobs", batchId: loading.id, jobIds: [ids[1], ids[0]] });

    expect(moved.jobs.map((job) => job.name)).toEqual(["Job2", "Job1"]);
    expect(mod.readLoading(owner, loading.id).jobs.map((job) => job.name)).toEqual(["Job2", "Job1"]);
  });

  /* A row added after a reorder goes to the BOTTOM, which is where both lists
     draw it and is what `MAX(sort_order) + 1` is for. Before 0052 the stored
     order named the rows it knew and the new row fell out of the tail by id,
     which happened to agree; with a marker per row an insert that named none
     would share the default and sort in front of everything the reader had
     arranged. */
  it("puts a row added after a reorder at the bottom of the list", async () => {
    const { owner, loading } = await started();
    const two = await run({ type: "add_job", batchId: loading.id });
    const ids = two.jobs.map((job) => job.id);
    await run({ type: "reorder_jobs", batchId: loading.id, jobIds: [ids[1], ids[0]] });

    const three = await run({ type: "add_job", batchId: loading.id });

    expect(three.jobs.map((job) => job.name)).toEqual(["Job2", "Job1", "Job3"]);
    expect(mod.readLoading(owner, loading.id).jobs.map((job) => job.name)).toEqual([
      "Job2",
      "Job1",
      "Job3",
    ]);
  });

  it("refuses an order that is not the list it is ordering, for either list", async () => {
    const { owner, loading } = await started();
    const two = await run({ type: "add_job", batchId: loading.id });
    const jobIds = two.jobs.map((job) => job.id);
    const withChip = await run({ type: "add_chip", batchId: loading.id, windowKey: "B" });
    const chipIds = withChip.chips.map((chip) => chip.id);

    expect(
      await refusal({ type: "reorder_jobs", batchId: loading.id, jobIds: [jobIds[0]] }),
    ).toEqual({ status: 409, code: "stale_state" });
    expect(
      await refusal({
        type: "reorder_chips",
        batchId: loading.id,
        chipIds: [chipIds[0], chipIds[0]],
      }),
    ).toEqual({ status: 409, code: "stale_state" });
    expect(mod.readLoading(owner, loading.id).jobs.map((job) => job.name)).toEqual(["Job1", "Job2"]);
  });

  /* THE THREE USED TO SHARE ONE COLUMN AND 0052 GAVE EACH ITS OWN PLACE: the two
     orders are `sort_order` on the rows they order and the pattern list is what
     is left of the document. This case was written when one write could blank
     the other two, and it is kept because what it asserts is the same either
     way -- writing one order leaves the other two alone. */
  it("keeps all three orders, each in its own place", async () => {
    const { owner, loading } = await started();
    const stepOne = insertStep(owner, "chip one");
    const stepTwo = insertStep(owner, "chip two");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepOne) });
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepTwo) });
    const withJob = await run({ type: "add_job", batchId: loading.id });
    const jobIds = withJob.jobs.map((job) => job.id);
    const withChips = await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "x" });
    const withBoth = await run({ type: "add_chip", batchId: loading.id, windowKey: "B", name: "y" });
    const chipIds = withBoth.chips.map((chip) => chip.id);
    expect(withChips.chips).toHaveLength(1);

    await run({ type: "reorder_patterns", batchId: loading.id, patterns: [stepTwo, stepOne].map(onStep) });
    await run({ type: "reorder_jobs", batchId: loading.id, jobIds: [jobIds[1], jobIds[0]] });
    await run({ type: "reorder_chips", batchId: loading.id, chipIds: [chipIds[1], chipIds[0]] });

    const after = mod.readLoading(owner, loading.id);
    expect(after.patterns.map((pattern) => patternKey(pattern))).toEqual([
      stepKey(stepTwo),
      stepKey(stepOne),
    ]);
    expect(after.jobs.map((job) => job.name)).toEqual(["Job2", "Job1"]);
    expect(after.chips.map((chip) => chip.name)).toEqual(["y", "x"]);
  });
});

/**
 * `[+버튼]누르면 팝업창이 떠서 이름, 윈도우, 가로길이, 중심위치 를 입력해서 넣을
 * 수 있도록 하는거야.` Every figure the row used to hold as a box now arrives
 * with the press, and the server still fills in what nobody stated.
 */
describe("what a popup sends when it adds a row", () => {
  it("takes a chip's name, window, width and centre in one press", async () => {
    const { loading } = await started();

    const after = await run({
      type: "add_chip",
      batchId: loading.id,
      windowKey: "A",
      name: "left piece",
      widthUm: 15_000,
      centerXUm: -8_000,
    });

    expect(after.chips[0]).toMatchObject({
      name: "left piece",
      widthUm: 15_000,
      centerXUm: -8_000,
    });
    expect(after.chips[0].window.letter).toBe("A");
  });

  it("still names a chip nobody named and puts it at the centre", async () => {
    const { loading } = await started();

    const after = await run({ type: "add_chip", batchId: loading.id, windowKey: "B" });

    expect(after.chips[0]).toMatchObject({ name: "chip1", widthUm: 22_000, centerXUm: 0 });
  });

  it("takes a Job's three figures and its window in one press", async () => {
    const { loading } = await started();

    const after = await run({
      type: "add_job",
      batchId: loading.id,
      currentNa: 2,
      doseUcCm2: 300,
      scanStep: 20,
      windowKey: "A",
    });

    expect(after.jobs[1]).toMatchObject({ currentNa: 2, doseUcCm2: 300, scanStep: 20 });
    expect(after.jobs[1].window.letter).toBe("A");
  });

  /* A Job used to be born at a pair the dwell settings allow, so the insert was
     never a place a below-floor step could arrive. A dialog states all three at
     once, so it is now. */
  it("refuses a below-floor scan step on the insert as well as on the edit", async () => {
    const { loading } = await started();

    expect(
      await refusal({
        type: "add_job",
        batchId: loading.id,
        currentNa: 5,
        doseUcCm2: 350,
        scanStep: 7,
      }),
    ).toEqual({ status: 400, code: "scan_step_below_floor" });
    expect(countOf("SELECT COUNT(*) AS n FROM ebeam_jobs WHERE scan_step = 7")).toBe(0);
  });

  it("writes the window and the figures together or neither, which is one press", async () => {
    const { owner, loading } = await started();

    expect(
      await refusal({
        type: "edit_job",
        jobId: loading.jobs[0].id,
        currentNa: 5,
        doseUcCm2: 350,
        scanStep: 7,
        windowKey: "A",
      }),
    ).toEqual({ status: 400, code: "scan_step_below_floor" });

    const unmoved = mod.readLoading(owner, loading.id).jobs[0];
    expect(unmoved.window.letter).toBe("B");
    expect(unmoved.scanStep).toBe(8);
  });
});

/**
 * `실제 전자빔 JobMaker는 여기서 오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고
 * (별도의 배치버튼 없음)`. The gesture is a coordinate, so the coordinate arrives
 * with the placement rather than being typed back in afterwards.
 */
describe("where a dropped pattern lands", () => {
  it("places it where the pointer let go", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "chip one");

    const after = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onStep(stepId),
      centerXUm: -12_000,
      centerYUm: 3_500,
    });

    expect(after.jobs[0].placements[0]).toMatchObject({ centerXUm: -12_000, centerYUm: 3_500 });
  });

  it("still places at the window's centre for a press that names no coordinate", async () => {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "chip one");

    const after = await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onStep(stepId) });

    expect(after.jobs[0].placements[0]).toMatchObject({ centerXUm: 0, centerYUm: 0 });
  });
});

/**
 * WHERE A BATCH'S `+` BUTTON LOOKS FOR PATTERNS.
 *
 * `내가 지적하고 싶었던 건 왜 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐는거였어.
 * 물론 공정 의뢰에서의 JobMaker에서는 여러 개 공정 flow가 의뢰되니까 그래야 하지만,
 * 내 공정 플로우 편집 페이지에서 열 때엔 gds 패턴이 1개만 뜨는게 맞지않아?` and
 * `다른 플로우에서 가져오기보다는 내 패턴에서 가져오기가 맞을듯. 업로드 공간이 따로
 * 있잖아.`
 *
 * A pattern is a GDS file loaded into the machine. These cases are about which
 * files the FIRST popup offers, and the answer comes off the Batch's own origin.
 * The uploads reached through it are the describe below.
 */
describe("which patterns a Batch offers", () => {
  /* ONE CHIP IS ONE GDS, which is why the Batch's own step is the whole list
     rather than its chip's exposures: a chip exposed twice on one layout offered
     the same drawing twice, and `gds 패턴이 1개만 뜨는게 맞지않아` is about
     exactly that. */
  it("offers that Batch's own step alone on a Batch filed under their own flow step", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const chipId = insertChip(owner, "a chip");
    const first = insertStepOn(chipId, 1);
    insertStepOn(chipId, 2);
    insertStep(owner, "another chip");

    const loading = await run({ type: "create_loading", slotId: null, flowStepId: first });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(first)]);
  });

  /* THE UPLOADS ARE NOT IN THE FIRST LIST AT ALL, which is the owner's own
     correction: `일단은 공정 의뢰/내 공정에 해당하는 패턴만 팝업에서 우선
     띄워주고`. They are what the import popup behind it offers. */
  it("keeps this person's uploads out of it and offers them to the import popup", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const stepId = insertStep(owner, "a chip");
    const one = insertLayout(owner, "one.gds");
    const two = insertLayout(owner, "two.gds");

    const loading = await run({ type: "create_loading", slotId: null, flowStepId: stepId });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(stepId)]);
    expect(loading.uploads.map((upload) => patternKey(upload))).toEqual([
      layoutKey(two),
      layoutKey(one),
    ]);
  });

  /* THE COMMISSIONED PATH IS UNCHANGED, and it is unchanged because the operator
     is shooting other people's chips: the step is what says whose. The import
     popup is on this path too, because a calibration piece of the operator's own
     is an ordinary thing to load beside them. */
  it("offers the booked flow steps on a Batch filed under a run", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const stepId = insertStep(owner, "a chip");
    const layoutId = insertLayout(owner, "one.gds");
    const slot = insertSlot(owner, owner);
    bookStep(stepId, slot, owner);

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(stepId)]);
    expect(loading.uploads.map((upload) => patternKey(upload))).toEqual([layoutKey(layoutId)]);
  });

  /* ONE BATCH IS ONE DAY'S CASSETTE, AND THIS IS THE CASE THAT SAYS SO. An
     operator runs many slots in a season, and a Batch filed under one of them
     offered every chip booked into any of them: a chip that is not in the
     cassette in front of them and may not be cut for weeks. Another designer's
     chip in THIS slot is the commissioned path and stays. */
  it("offers another designer's chip booked into this Batch's own run", async () => {
    const operator = insertPerson("operator");
    const designer = insertPerson("designer_two");
    signIn(operator);
    const theirs = insertStep(designer, "their chip");
    const slot = insertSlot(operator, operator);
    bookStep(theirs, slot, designer);

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(theirs)]);
  });

  it("leaves out a chip booked only into another run of the same operator's", async () => {
    const operator = insertPerson("operator");
    const designer = insertPerson("designer_two");
    signIn(operator);
    const thisRun = insertStep(designer, "a chip");
    const nextRun = insertStep(designer, "another chip");
    const slot = insertSlot(operator, operator);
    const later = insertSlot(operator, operator, OTHER_SLOT_DAY);
    bookStep(thisRun, slot, designer);
    bookStep(nextRun, later, designer);

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([
      stepKey(thisRun),
    ]);
  });

  /* The operator's own unbooked steps go the same way, and for the same reason:
     a chip of theirs that IS in this cassette is in it through a booking. What
     they want to shoot beside the commissioned work is an import now. */
  it("leaves out the operator's own step that this run is not holding", async () => {
    const operator = insertPerson("operator");
    signIn(operator);
    const booked = insertStep(operator, "a chip");
    const unbooked = insertStep(operator, "another chip");
    const slot = insertSlot(operator, operator);
    bookStep(booked, slot, operator);

    const loading = await run({ type: "create_loading", slotId: slot });

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(booked)]);
    expect(loading.candidates.map((candidate) => patternKey(candidate))).not.toContain(
      stepKey(unbooked),
    );
  });

  /* `JobMaker에서 패턴 추가 누르면 왜 다른 공정 플로우 패턴이 같이 뜨는거야?` A
     Batch started from /loadings names no step, so no flow step is this
     Batch's own: every placeable one handed the reader their other flows and the
     same flow's other exposure of one GDS. Its patterns come from the import. */
  it("offers no flow step on a Batch filed under neither, and still offers the uploads", async () => {
    const owner = insertPerson("designer_one");
    signIn(owner);
    const chipId = insertChip(owner, "a chip");
    insertStepOn(chipId, 1);
    insertStepOn(chipId, 2);
    insertStep(owner, "another chip");
    const layoutId = insertLayout(owner, "one.gds");

    const loading = await run({ type: "create_loading", slotId: null });

    expect(loading.candidates).toEqual([]);
    expect(loading.uploads.map((upload) => patternKey(upload))).toEqual([layoutKey(layoutId)]);
  });

  /* The import popup is the one place an upload is offered, so a person with no
     GDS on the site sees it empty and is sent to the layout shelf. */
  it("has nothing to import until this person has uploaded a GDS", async () => {
    const { stepId, loading } = await startedOnOwnFlow();

    expect(loading.candidates.map((candidate) => patternKey(candidate))).toEqual([stepKey(stepId)]);
    expect(loading.uploads).toEqual([]);
  });
});

/**
 * THE UNCURATED ARM ON AN OWN-FLOW BATCH, WHICH NARROWED RATHER THAN MOVED.
 *
 * Such a Batch is a rehearsal of one step. Filling its list from every exposure
 * the person can place offered them their whole lab; filling it from their
 * uploads instead would renumber the letters a placement already resolves
 * through and read as every GDS where the owner asked to see one. So the tail is
 * that Batch's own step, as one row, and the placements under it keep resolving.
 *
 * IT IS THE SAME ROW THE `+` POPUP OFFERS, which is the whole point of reading
 * the two off one rule: the list a reader sees and the list the picker offers
 * cannot disagree, because there is one expression behind both.
 */
describe("what an uncurated own-flow Batch opens with", () => {
  it("fills the list with that Batch's own step alone", async () => {
    const { owner, stepId, loading } = await startedOnOwnFlow();
    insertStep(owner, "another chip");
    insertLayout(owner, "one.gds");
    insertLayout(owner, "two.gds");
    asLegacyBatch(loading.id);

    const after = mod.readLoading(owner, loading.id);

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [stepKey(stepId), "a"],
    ]);
  });

  /* THE RESOLVING SET IS WIDER THAN WHAT THE ORIGIN OFFERS, and this is the case
     that says why. The Batch offers its own step; the list holds another chip's,
     put there by a reader before the origin narrowed anything. A read that could
     only resolve what the origin offers would hand them `(사라진 패턴)` for an
     arrangement that is perfectly intact, so a held pattern stays a candidate and
     is marked as held. */
  it("keeps a pattern the origin no longer offers in the list and pickable", async () => {
    const { owner, stepId, loading } = await startedOnOwnFlow();
    const elsewhere = insertStep(owner, "another chip");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(elsewhere) });
    const placed = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onStep(elsewhere),
    });

    expect(placed.jobs[0].placements.map((placement) => placement.letter)).toEqual(["a"]);
    expect(placed.unresolvedPlacementCount).toBe(0);
    expect(placed.candidates.map((candidate) => [patternKey(candidate), candidate.chosen])).toEqual([
      [stepKey(stepId), false],
      [stepKey(elsewhere), true],
    ]);
  });

  /* A Batch born since `createLoading` set the flag is a selection from its first
     read, so an own-flow Batch made today opens with nothing in the list. The arm
     above exists for the rows that predate that. */
  it("opens a newly made own-flow Batch with nothing in the list", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    insertLayout(owner, "one.gds");

    expect(mod.readLoading(owner, loading.id).patterns).toEqual([]);
  });
});

/**
 * AN UPLOAD, FROM THE PICKER TO THE WINDOW.
 *
 * The whole round trip, because the pattern list is a document and the placement
 * is a row: either half could store the wrong source and the other half would
 * read as a pattern that is gone.
 */
describe("a pattern loaded from an upload", () => {
  it("goes in the list, keeps its layer narrowing and takes a letter", async () => {
    const { owner, stepId, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");

    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
      layers: [{ layer: 1, datatype: 0 }],
    });

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [layoutKey(layoutId), "a"],
    ]);
    expect(after.patterns[0].exposedLayers).toEqual([{ layer: 1, datatype: 0 }]);
    /* The import popup marks it, and the `+` popup behind it now holds it too:
       pressing 확인 on a held pattern adds a line of it with other layers. */
    expect(after.uploads.map((upload) => upload.chosen)).toEqual([true]);
    expect(after.candidates.map((candidate) => [patternKey(candidate), candidate.chosen])).toEqual([
      [stepKey(stepId), false],
      [layoutKey(layoutId), true],
    ]);
  });

  it("is placed in a window and reads back as the pattern it is", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });

    const after = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onLayout(layoutId),
      centerXUm: 2_500,
      centerYUm: -1_000,
    });

    expect(after.jobs[0].placements).toEqual([
      {
        id: after.jobs[0].placements[0].id,
        pattern: { kind: "layout", layoutId },
        letter: "a",
        centerXUm: 2_500,
        centerYUm: -1_000,
        chipMarks: null,
      },
    ]);
    expect(after.unresolvedPlacementCount).toBe(0);
  });

  /* `레이어별 노광 정보`: 1/0 at one dose and 2/0 at another is two lines of one
     drawing in two Jobs, and each placement has to stay with its own line. */
  it("goes on a second line with other layers, and each placement keeps its line", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    const add = (layer: number) =>
      run({
        type: "add_pattern",
        batchId: loading.id,
        pattern: onLayout(layoutId),
        layers: [{ layer, datatype: 0 }],
      });
    await add(1);
    const both = await add(2);

    expect(both.patterns.map((pattern) => [pattern.letter, pattern.exposedLayers])).toEqual([
      ["a", [{ layer: 1, datatype: 0 }]],
      ["b", [{ layer: 2, datatype: 0 }]],
    ]);
    expect(
      both.candidates.filter((candidate) => patternKey(candidate) === layoutKey(layoutId)),
    ).toHaveLength(1);

    await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onLayout(layoutId) });
    const placed = await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: { ...onLayout(layoutId), line: 2 },
    });
    expect(placed.jobs[0].placements.map((placement) => placement.letter)).toEqual(["a", "b"]);

    /* Taking the first line out leaves the second line's placement resolved, and
       putting the drawing back takes the free first line again. */
    const removed = await run({
      type: "remove_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
    });
    expect(removed.jobs[0].placements.map((placement) => placement.letter)).toEqual([null, "a"]);

    const back = await add(3);
    expect(back.patterns.map((pattern) => pattern.exposedLayers?.[0]?.layer)).toEqual([2, 3]);
    expect(back.jobs[0].placements.map((placement) => placement.letter)).toEqual(["b", "a"]);
  });

  it("edits the second line alone when its own row is the one edited", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    await run({ type: "add_pattern", batchId: loading.id, pattern: onLayout(layoutId) });
    await run({ type: "add_pattern", batchId: loading.id, pattern: onLayout(layoutId) });

    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: { ...onLayout(layoutId), line: 2 },
      layers: [{ layer: 4, datatype: 0 }],
    });

    expect(after.patterns.map((pattern) => pattern.exposedLayers)).toEqual([
      null,
      [{ layer: 4, datatype: 0 }],
    ]);
  });

  it("refuses a second line of somebody else's upload and writes nothing", async () => {
    const { loading } = await startedOnOwnFlow();
    const theirs = insertLayout(insertPerson("somebody"), "theirs.gds");

    expect(
      await refusal({ type: "add_pattern", batchId: loading.id, pattern: onLayout(theirs) }),
    ).toEqual({ status: 404, code: "not_found" });
    expect(
      countOf("SELECT json_array_length(pattern_list) AS n FROM ebeam_batches WHERE id = ?", loading.id),
    ).toBe(0);
  });

  /* 0053's CHECK read from the writing end: the row names the upload and leaves
     the step column alone, so nothing downstream has to decide between two
     sources. */
  it("writes the layout on the placement row and no flow step", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });

    await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onLayout(layoutId) });

    expect(
      fixture.db.prepare("SELECT flow_step_id, layout_id FROM loading_placements").all(),
    ).toEqual([{ flow_step_id: null, layout_id: layoutId }]);
  });

  /* `노광을 안 할 수도 있는거니까 시간 모자라서.` The same removal as a step's, and
     the placement is left standing so the reader is told their arrangement has a
     hole in it. */
  it("comes out of the list when the reader drops it, leaving its placement", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });
    await run({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onLayout(layoutId) });

    const after = await run({
      type: "remove_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
    });

    expect(after.patterns).toEqual([]);
    expect(after.jobs[0].placements.map((placement) => placement.letter)).toEqual([null]);
    expect(after.candidates.map((candidate) => candidate.chosen)).toEqual([false]);
  });

  /* The letter is the position in the list and the list may hold both sources,
     so a reorder has to carry a mixed list without the two id spaces colliding. */
  it("reorders beside a step-sourced pattern of the same number", async () => {
    const { owner, stepId, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    expect(layoutId).toBe(stepId);
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });

    const after = await run({
      type: "reorder_patterns",
      batchId: loading.id,
      patterns: [onLayout(layoutId), onStep(stepId)],
    });

    expect(after.patterns.map((pattern) => [patternKey(pattern), pattern.letter])).toEqual([
      [layoutKey(layoutId), "a"],
      [stepKey(stepId), "b"],
    ]);
  });
});

/**
 * WHOSE UPLOADS A READER MAY LOAD, AND IT IS THEIR OWN AND NOBODY ELSE'S.
 *
 * A 담당자 standing at the machine may place a step a run they operate is
 * holding, because the chip being shot is the commissioner's. Nobody else's
 * upload is ever a pattern they may load, because an upload is not commissioned
 * to anyone.
 *
 * THE REFUSAL IS INDISTINGUISHABLE FROM A LAYOUT THAT NEVER EXISTED, which is
 * `ownsLayout`'s own property and this surface's rule: a URL or a command cannot
 * be used to learn that another designer has a file.
 */
describe("somebody else's upload", () => {
  it("cannot be put in the list, and reads exactly as one that never existed", async () => {
    const other = insertPerson("designer_two");
    const theirs = insertLayout(other, "theirs.gds");
    const { loading } = await startedOnOwnFlow();

    const refused = await refusal({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(theirs),
    });

    expect(refused).toEqual({ status: 404, code: "not_found" });
    expect(refused).toEqual(
      await refusal({ type: "set_pattern", batchId: loading.id, pattern: onLayout(99_999) }),
    );
  });

  it("cannot be placed in a window, and reads exactly as one that never existed", async () => {
    const other = insertPerson("designer_two");
    const theirs = insertLayout(other, "theirs.gds");
    const { loading } = await startedOnOwnFlow();

    const refused = await refusal({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onLayout(theirs),
    });

    expect(refused).toEqual({ status: 404, code: "not_found" });
    expect(refused).toEqual(
      await refusal({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onLayout(99_999) }),
    );
    expect(countOf("SELECT COUNT(*) AS n FROM loading_placements")).toBe(0);
  });

  /* A layout the owner deleted is gone from their own list too, which is the
     same answer and the same reason: `listLayouts` answers live rows only. */
  it("is refused once its owner deletes it, as is their own", async () => {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "one.gds");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId) });
    fixture.db
      .prepare("UPDATE layouts SET deleted_at = datetime('now') WHERE id = ?")
      .run(layoutId);

    expect(
      await refusal({ type: "place_pattern", jobId: loading.jobs[0].id, pattern: onLayout(layoutId) }),
    ).toEqual({ status: 404, code: "not_found" });
    expect(mod.readLoading(owner, loading.id).patterns).toEqual([]);
  });
});

/**
 * `불러올 패턴 영역을 지정할 수 있도록 해줘 ... 근데 반드시 내가 지정한 레이어의
 * 패턴들을 포함할 수 있는 영역이어야 하고, 이 영역의 크기가 곧 배치하는 패턴의
 * 크기야.`
 *
 * The region rides on the pick in the stored column, and the command is the
 * boundary that refuses one cutting a chosen layer. Two layers at known
 * coordinates, so which layer a refusal is about is a figure written out here.
 */
describe("the region a pattern is loaded from", () => {
  const LAYER_ONE = { layer: 1, datatype: 0, area_um2: 1, bbox: { xmin: -100, ymin: -50, xmax: 300, ymax: 150 } };
  const LAYER_TWO = { layer: 2, datatype: 0, area_um2: 1, bbox: { xmin: 500, ymin: 400, xmax: 700, ymax: 600 } };
  const ONE = [{ layer: 1, datatype: 0 }];

  async function startedWithTwoLayers(): Promise<{ loading: Loading; layoutId: number }> {
    const { owner, loading } = await startedOnOwnFlow();
    const layoutId = insertLayout(owner, "two-layers.gds");
    fixture.db
      .prepare("UPDATE layouts SET layers_json = ? WHERE id = ?")
      .run(JSON.stringify([LAYER_ONE, LAYER_TWO]), layoutId);
    return { loading, layoutId };
  }

  function storedList(batchId: unknown): unknown {
    const row = fixture.db.prepare("SELECT pattern_list FROM ebeam_batches WHERE id = ?").get(batchId) as {
      pattern_list: string;
    };
    return JSON.parse(row.pattern_list);
  }

  async function refusalBody(command: unknown): Promise<{ status: number; error: unknown }> {
    const answer = await send(command);
    return { status: answer.status, error: ((await answer.json()) as { error?: unknown }).error };
  }

  it("stores no region for a pick that names none, which is the chosen layers' own box", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();

    const after = await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId), layers: ONE });

    expect(after.patterns[0].region).toBeNull();
    expect(storedList(loading.id)).toEqual([{ kind: "layout", layoutId, layers: ONE, region: null }]);
  });

  it("stores a region that holds the chosen layer and reads it back", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();
    const region = { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 };

    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
      layers: ONE,
      region,
    });

    expect(after.patterns[0].region).toEqual(region);
    expect(storedList(loading.id)).toEqual([{ kind: "layout", layoutId, layers: ONE, region }]);
  });

  it("refuses a region that cuts the chosen layer, naming each short edge, and writes nothing", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();

    const refused = await refusalBody({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
      layers: ONE,
      region: { xminUm: 0, yminUm: -50, xmaxUm: 300, ymaxUm: 100 },
    });

    expect(refused).toEqual({
      status: 400,
      error: { code: "invalid_input", field: "region", left: 100, top: 50 },
    });
    expect(storedList(loading.id)).toEqual([]);
  });

  /* Nothing ticked is every pattern layer, so a region around layer 1 alone
     cuts layer 2 when the pick names no layer. */
  it("measures against every pattern layer when the pick names none", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();

    const refused = await refusalBody({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
      layers: [],
      region: { xminUm: -100, yminUm: -50, xmaxUm: 300, ymaxUm: 150 },
    });

    expect(refused).toEqual({
      status: 400,
      error: { code: "invalid_input", field: "region", right: 400, top: 450 },
    });
  });

  it("refuses inverted corners at the boundary", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();

    expect(
      await refusal({
        type: "set_pattern",
        batchId: loading.id,
        pattern: onLayout(layoutId),
        layers: ONE,
        region: { xminUm: 300, yminUm: -50, xmaxUm: -100, ymaxUm: 150 },
      }),
    ).toEqual({ status: 400, code: "invalid_input" });
    expect(storedList(loading.id)).toEqual([]);
  });

  it("keeps a placement's centre when the region changes", async () => {
    const { loading, layoutId } = await startedWithTwoLayers();
    await run({ type: "set_pattern", batchId: loading.id, pattern: onLayout(layoutId), layers: ONE });
    await run({
      type: "place_pattern",
      jobId: loading.jobs[0].id,
      pattern: onLayout(layoutId),
      centerXUm: 2_000,
      centerYUm: -1_000,
    });

    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onLayout(layoutId),
      layers: ONE,
      region: { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 },
    });

    expect(after.jobs[0].placements.map((p) => [p.centerXUm, p.centerYUm])).toEqual([[2_000, -1_000]]);
  });
});

/**
 * A PLACEMENT'S CHIP MARKS, THROUGH THE ROUTE. `칩 마크는 패턴에 귀속된 게 아니라
 * 배치에 귀속된 파라미터야. 배치된 패턴 더블클릭했을 때 나오는 파라미터 목록에 있어야
 * 돼.`
 *
 * So the case that matters is one pattern placed twice: each placement keeps its
 * own set, and the pattern list holds none.
 */
describe("a placement's chip marks", () => {
  const CHIP = {
    armUm: 50,
    widthUm: 2,
    p: { xUm: -400, yUm: 300 },
    q: { xUm: 400, yUm: 300 },
    r: null,
    s: { xUm: 400, yUm: -300 },
  };
  const OTHER = { ...CHIP, armUm: 80, p: { xUm: -900, yUm: 0 }, s: null };

  async function placedTwice() {
    const { owner, loading } = await started();
    const stepId = insertStep(owner, "a chip");
    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });
    const jobId = loading.jobs[0].id;
    await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: -10_000 });
    const two = await run({ type: "place_pattern", jobId, pattern: onStep(stepId), centerXUm: 10_000 });
    const [first, second] = two.jobs[0].placements.map((placement) => placement.id);
    return { owner, loading, stepId, jobId, first, second };
  }

  const storedList = (batchId: unknown) =>
    JSON.parse(
      (
        fixture.db.prepare("SELECT pattern_list FROM ebeam_batches WHERE id = ?").get(batchId) as {
          pattern_list: string;
        }
      ).pattern_list,
    );

  const storedArms = () =>
    (
      fixture.db.prepare("SELECT chip_mark_arm_um AS arm FROM loading_placements ORDER BY id").all() as {
        arm: number | null;
      }[]
    ).map((row) => row.arm);

  it("has none until somebody sets them", async () => {
    const { owner, loading } = await placedTwice();

    expect(mod.readLoading(owner, loading.id).jobs[0].placements.map((p) => p.chipMarks)).toEqual([
      null,
      null,
    ]);
  });

  it("gives two placements of one pattern two different sets, and keeps them off the pattern", async () => {
    const { owner, loading, stepId, first, second } = await placedTwice();

    await run({ type: "edit_placement", placementId: first, centerXUm: -10_000, centerYUm: 0, chipMarks: CHIP });
    const after = await run({
      type: "edit_placement",
      placementId: second,
      centerXUm: 10_000,
      centerYUm: 0,
      chipMarks: OTHER,
    });

    expect(after.jobs[0].placements.map((p) => p.chipMarks)).toEqual([CHIP, OTHER]);
    expect(mod.readLoading(owner, loading.id).jobs[0].placements.map((p) => p.chipMarks)).toEqual([
      CHIP,
      OTHER,
    ]);
    expect(storedArms()).toEqual([50, 80]);
    expect(storedList(loading.id)).toEqual([{ kind: "step", stepId, layers: null, region: null }]);
  });

  it("moves the centre and sets the marks in one press", async () => {
    const { first } = await placedTwice();

    const after = await run({
      type: "edit_placement",
      placementId: first,
      centerXUm: -1_200,
      centerYUm: 4_000,
      chipMarks: CHIP,
    });

    expect(after.jobs[0].placements.map((p) => [p.centerXUm, p.centerYUm, p.chipMarks])).toEqual([
      [-1_200, 4_000, CHIP],
      [10_000, 0, null],
    ]);
  });

  it("takes one placement's marks off with null and leaves the other's", async () => {
    const { first, second } = await placedTwice();
    await run({ type: "edit_placement", placementId: first, centerXUm: 0, centerYUm: 0, chipMarks: CHIP });
    await run({ type: "edit_placement", placementId: second, centerXUm: 0, centerYUm: 0, chipMarks: OTHER });

    const after = await run({
      type: "edit_placement",
      placementId: first,
      centerXUm: 0,
      centerYUm: 0,
      chipMarks: null,
    });

    expect(after.jobs[0].placements.map((p) => p.chipMarks)).toEqual([null, OTHER]);
    expect(storedArms()).toEqual([null, 80]);
  });

  /* The paste: Ctrl+V sends `place_pattern` with the copy's marks, so a pasted
     placement arrives holding them. A drop names none and arrives with none. */
  it("places a pattern holding the marks it is given, and none when it is given none", async () => {
    const { owner, loading, stepId, jobId } = await placedTwice();

    const after = await run({
      type: "place_pattern",
      jobId,
      pattern: onStep(stepId),
      centerXUm: 1_000,
      centerYUm: -1_000,
      chipMarks: CHIP,
    });

    expect(after.jobs[0].placements.map((p) => p.chipMarks)).toEqual([null, null, CHIP]);
    expect(mod.readLoading(owner, loading.id).jobs[0].placements[2].chipMarks).toEqual(CHIP);
  });

  it("keeps a placement's marks across a group drag and a re-pick of its pattern", async () => {
    const { loading, stepId, first, second } = await placedTwice();
    await run({ type: "edit_placement", placementId: first, centerXUm: -10_000, centerYUm: 0, chipMarks: CHIP });

    await run({ type: "move_placements", placementIds: [first, second], dxUm: 500, dyUm: 0 });
    const after = await run({
      type: "set_pattern",
      batchId: loading.id,
      pattern: onStep(stepId),
      layers: [{ layer: 1, datatype: 0 }],
    });

    expect(after.jobs[0].placements.map((p) => [p.centerXUm, p.chipMarks])).toEqual([
      [-9_500, CHIP],
      [10_500, null],
    ]);
  });

  it("refuses somebody else's Batch, as a placement that does not exist", async () => {
    const { first } = await placedTwice();
    const stranger = insertPerson("designer_two");
    signIn(stranger);

    const edit = (placementId: unknown) => ({
      type: "edit_placement",
      placementId,
      centerXUm: 0,
      centerYUm: 0,
      chipMarks: CHIP,
    });
    const refused = await refusal(edit(first));

    expect(refused).toEqual({ status: 404, code: "not_found" });
    expect(refused).toEqual(await refusal(edit(99_999)));
    expect(storedArms()).toEqual([null, null]);
  });

  it("refuses half a mark and an arm of zero, as the Job's own markers do", async () => {
    const { first } = await placedTwice();

    for (const chipMarks of [
      { ...CHIP, r: { xUm: 1 } },
      { ...CHIP, armUm: 0 },
      { armUm: 50, widthUm: 2, p: { xUm: 0, yUm: 0 } },
    ]) {
      expect(
        await refusal({ type: "edit_placement", placementId: first, centerXUm: 0, centerYUm: 0, chipMarks }),
        JSON.stringify(chipMarks),
      ).toEqual({ status: 400, code: "invalid_input" });
    }
    expect(storedArms()).toEqual([null, null]);
  });

  /* The pattern-level command and its key are gone. A list somebody stored while
     they existed still reads, without the key, and the next write drops it. */
  it("no longer takes marks on a pattern, and reads a list that still holds them", async () => {
    const { owner, loading, stepId } = await placedTwice();

    expect(
      await refusal({ type: "set_chip_marks", batchId: loading.id, pattern: onStep(stepId), chipMarks: CHIP }),
    ).toEqual({ status: 400, code: "invalid_input" });

    fixture.db
      .prepare("UPDATE ebeam_batches SET pattern_list = ? WHERE id = ?")
      .run(JSON.stringify([{ kind: "step", stepId, layers: null, region: null, chipMarks: CHIP }]), loading.id);
    expect(mod.readLoading(owner, loading.id).patterns.map((pattern) => patternKey(pattern))).toEqual([
      stepKey(stepId),
    ]);

    await run({ type: "set_pattern", batchId: loading.id, pattern: onStep(stepId) });
    expect(storedList(loading.id)).toEqual([{ kind: "step", stepId, layers: null, region: null }]);
  });
});
