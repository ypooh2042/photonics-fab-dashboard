import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Putting a measured etch in the fit or taking it out, through the real route,
 * and what the table under it holds. Every figure is invented.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Who = "designer" | "operator" | "admin";

const LONG_AGO = "2020-01-01 00:00:00";

let fixture: MigratedDb;
let post: typeof import("@/app/api/beta/flow-steps/[id]/etch-fit/route").POST;
let createSession: typeof import("./session").createSession;
let designer: number;
let chip: number;

function insertPerson(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function signInAs(who: Who): number {
  const userId = who === "designer" ? designer : insertPerson(`${who}_one`);
  if (who === "operator") {
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(userId, userId);
  }
  if (who === "admin") fixture.db.prepare("INSERT INTO site_admin (user_id) VALUES (?)").run(userId);
  cookie = createSession(fixture.db, userId as never);
  return userId;
}

function step(position: number, stepType: string, planned: object, actual: object | null): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials, actual_params)
         VALUES (?, ?, ?, ?, '{}', ?)`,
      )
      .run(chip, position, stepType, JSON.stringify(planned), actual === null ? null : JSON.stringify(actual)).lastInsertRowid,
  );
}

const measuredEtch = () => step(1, "etch", { durationS: 120 }, { stepHeightAfterStripNm: 150 });

async function choose(id: number | string, body: unknown) {
  const response = await post(
    new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: String(id) }) },
  );
  return { status: response.status, body: (await response.json()) as { error?: { code: string } } };
}

const choices = () =>
  fixture.db.prepare("SELECT step_id, included, chosen_by_user_id FROM etch_fit_choices ORDER BY step_id").all();

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  createSession = (await import("./session")).createSession;
  post = (await import("@/app/api/beta/flow-steps/[id]/etch-fit/route")).POST;
  designer = insertPerson("designer_one");
  chip = Number(
    fixture.db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'run one')").run(designer).lastInsertRowid,
  );
  fixture.db.prepare("UPDATE chips SET updated_at = ? WHERE id = ?").run(LONG_AGO, chip);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("deciding whether the fit uses an etch", () => {
  it.each<Who>(["operator", "admin"])("takes the choice of the %s, on a flow that is not theirs", async (who) => {
    const etch = measuredEtch();
    const userId = signInAs(who);
    expect((await choose(etch, { included: false })).status).toBe(200);
    expect(choices()).toEqual([{ step_id: etch, included: 0, chosen_by_user_id: userId }]);
  });

  it("refuses the flow's own designer without the grant, and a signed-out request", async () => {
    const etch = measuredEtch();
    expect((await choose(etch, { included: false })).status).toBe(401);
    signInAs("designer");
    expect((await choose(etch, { included: false })).status).toBe(403);
    expect(choices()).toEqual([]);
  });

  it("holds one choice per step, the last one made, by whoever made it", async () => {
    const etch = measuredEtch();
    signInAs("operator");
    await choose(etch, { included: false });
    expect((await choose(etch, { included: false })).status).toBe(200);
    const admin = signInAs("admin");
    expect((await choose(etch, { included: true })).status).toBe(200);
    expect(choices()).toEqual([{ step_id: etch, included: 1, chosen_by_user_id: admin }]);
  });

  it("does not count as an edit of the flow", async () => {
    const etch = measuredEtch();
    signInAs("operator");
    await choose(etch, { included: false });
    expect(fixture.db.prepare("SELECT updated_at FROM chips WHERE id = ?").get(chip)).toEqual({ updated_at: LONG_AGO });
  });

  it("refuses a step with nothing to fit, a step that is not there and a body that is not a choice", async () => {
    const bad = {
      notAnEtch: step(1, "cvd", { durationS: 120 }, { stepHeightAfterStripNm: 150 }),
      unmeasured: step(2, "etch", { durationS: 120 }, null),
      noDepth: step(3, "etch", { durationS: 120 }, { stepHeightBeforeStripNm: 400 }),
      noTime: step(4, "etch", {}, { stepHeightAfterStripNm: 150 }),
    };
    signInAs("operator");
    for (const [name, id] of Object.entries(bad)) {
      const answer = await choose(id, { included: true });
      expect([name, answer.status, answer.body.error?.code]).toEqual([name, 400, "invalid_input"]);
    }
    expect((await choose(9999, { included: true })).status).toBe(404);
    const etch = step(5, "etch", { durationS: 120 }, { stepHeightAfterStripNm: 150 });
    for (const body of [{}, { included: 1 }, { included: null }]) expect((await choose(etch, body)).status).toBe(400);
    expect((await choose("x", { included: true })).status).toBe(400);
    expect(choices()).toEqual([]);
  });
});

describe("the etch_fit_choices table", () => {
  const insert = (stepId: number, included: unknown) =>
    fixture.db
      .prepare("INSERT INTO etch_fit_choices (step_id, included, chosen_by_user_id) VALUES (?, ?, ?)")
      .run(stepId, included, designer);

  it("drops a step's choice with the step", () => {
    const etch = measuredEtch();
    insert(etch, 0);
    fixture.db.prepare("DELETE FROM flow_steps WHERE id = ?").run(etch);
    expect(choices()).toEqual([]);
  });

  it("holds a yes or a no and nothing else, on a step that exists", () => {
    const etch = measuredEtch();
    expect(() => insert(etch, 2)).toThrow(/CHECK/);
    expect(() => insert(etch, null)).toThrow(/NOT NULL/);
    expect(() => insert(9999, 1)).toThrow(/FOREIGN KEY/);
  });
});
