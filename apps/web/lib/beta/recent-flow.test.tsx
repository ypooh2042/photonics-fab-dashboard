import { renderToStaticMarkup } from "react-dom/server";
import RecentFlowHero from "@/app/(beta)/RecentFlowHero";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recentFlow } from "./recent-flow";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Which flow the workbench shows, driven through a real migrated database.
 *
 * Every case below goes create_chip, add_step, set_flow_progress, listChips,
 * recentFlow, so the pick is read off the column the listing really returns.
 * schema-chip-updated-at.test.ts holds which commands move that column.
 *
 * THE STAMPS ARE WRITTEN BY HAND AFTERWARDS, and that is not a shortcut around
 * the mechanism. runFlowCommand stamps `datetime('now')`, which has one-second
 * resolution, so a whole test's worth of rows carries one value and nothing
 * here could tell two flows apart. The commands write the rows; the UPDATE then
 * moves them to the distances the cases are about.
 */

type Modules = {
  flowCommandSchema: typeof import("./flows").flowCommandSchema;
  runFlowCommand: typeof import("./flows").runFlowCommand;
  listChips: typeof import("./flows").listChips;
  readyLayout: typeof import("./testing/ready-layout").readyLayout;
  listLayouts: typeof import("./layouts").listLayouts;
};

let fixture: MigratedDb;
let mod: Modules;

/** A real 1x1 PNG, because a layout with no PNG has no preview. */
const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

function analysis(overrides: Partial<LayoutAnalysis> = {}): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: 1234.5, bbox: { xmin: -50, ymin: -50, xmax: 50, ymax: 50 } }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
    png_base64: ONE_PIXEL_PNG,
    overall_bbox: { xmin: -7000, ymin: -7000, xmax: 7000, ymax: 7000 },
    ...overrides,
  };
}

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `이름 ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `이름 ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

/** The route's own path: validate the wire shape, then dispatch. */
function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

function newChip(caller: ActiveCaller, name: string, layoutId: number | null = null) {
  // A typed substrate, which needs no catalog row: nothing here is about which
  // substrate, only about what the listing says afterwards.
  return run(caller, {
    type: "create_chip",
    name,
    layoutId,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip;
}

function addSteps(caller: ActiveCaller, chipId: number, count: number): void {
  for (let position = 1; position <= count; position += 1) {
    run(caller, { type: "add_step", chipId, stepType: "cleaning", atPosition: position });
  }
}

function stampUpdated(chipId: number, at: string): void {
  fixture.db.prepare("UPDATE chips SET updated_at = ? WHERE id = ?").run(at, chipId);
}

function flowOf(caller: ActiveCaller) {
  const picked = recentFlow(mod.listChips(caller), mod.listLayouts(caller));
  if (picked.kind !== "flow") throw new Error(`expected a flow, got ${picked.kind}`);
  return picked;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const flows = await import("./flows");
  const layouts = await import("./layouts");
  mod = {
    flowCommandSchema: flows.flowCommandSchema,
    runFlowCommand: flows.runFlowCommand,
    listChips: flows.listChips,
    readyLayout: (await import("./testing/ready-layout")).readyLayout,
    listLayouts: layouts.listLayouts,
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the flow the workbench shows", () => {
  it("offers one editor even without a layout and distinguishes pending and final completion", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "Sample");
    addSteps(designer, chip.id, 2);
    run(designer, { type: "set_flow_progress", chipId: chip.id, doneThrough: 2 });
    const picked = flowOf(designer);
    const render = (flow: typeof picked) =>
      renderToStaticMarkup(<RecentFlowHero flow={flow} lang="ko">{null}</RecentFlowHero>).replaceAll("\u00a0", " ");
    const html = render(picked);
    expect(html.split(`href="/chips/${chip.id}"`)).toHaveLength(2);
    expect(html).toContain('aria-label="Sample · 공정 편집"');
    expect(html).toContain("2/2 스텝 완료 · 최종 완료 보류");
    expect(render({ ...picked, chip: { ...picked.chip, completedAt: chip.createdAt } })).toContain("칩 제작 완료");
  });

  it("is nothing at all for a designer with no chip", () => {
    const designer = insertPerson("designer_one");

    expect(recentFlow(mod.listChips(designer), mod.listLayouts(designer))).toEqual({ kind: "no-flow" });
  });

  it("is the flow modified last and not the chip made last", () => {
    const designer = insertPerson("designer_one");
    const older = newChip(designer, "started first, worked on since");
    addSteps(designer, older.id, 2);
    const newer = newChip(designer, "started later, untouched since");
    stampUpdated(older.id, "2026-03-20 14:00:00");
    stampUpdated(newer.id, "2026-03-05 09:00:00");

    expect(flowOf(designer).chip.id).toBe(older.id);
  });

  it("moves to the flow whose progress just advanced", () => {
    const designer = insertPerson("designer_one");
    const quiet = newChip(designer, "laid out and left");
    addSteps(designer, quiet.id, 2);
    const running = newChip(designer, "being run");
    addSteps(designer, running.id, 2);
    stampUpdated(quiet.id, "2026-03-20 14:00:00");
    stampUpdated(running.id, "2026-03-02 09:00:00");
    run(designer, { type: "set_flow_progress", chipId: running.id, doneThrough: 1 });

    expect(flowOf(designer).chip.id).toBe(running.id);
  });

  it("goes to the newer chip when two flows were modified in the same second", () => {
    const designer = insertPerson("designer_one");
    const first = newChip(designer, "one");
    const second = newChip(designer, "two");
    stampUpdated(first.id, "2026-03-01 09:00:00");
    stampUpdated(second.id, "2026-03-01 09:00:00");

    expect(flowOf(designer).chip.id).toBe(second.id);
  });

  it("ignores another designer's more recent flow", () => {
    const mine = insertPerson("designer_one");
    const theirs = insertPerson("designer_two");
    const own = newChip(mine, "mine");
    const other = newChip(theirs, "theirs");
    stampUpdated(own.id, "2026-03-01 09:00:00");
    stampUpdated(other.id, "2026-03-09 09:00:00");

    expect(flowOf(mine).chip.id).toBe(own.id);
  });
});

describe("the layout the workbench draws beside that flow", () => {
  it("is the one the flow was drawn from, not the newest upload", () => {
    const designer = insertPerson("designer_one");
    const drawnFrom = mod.readyLayout(designer, {
      originalFilename: "on-the-chip.gds",
      gds: Buffer.from("A"),
      analysis: analysis(),
      tone: null,
    });
    newChip(designer, "a flow with a layout", drawnFrom.id);
    const uploadedSince = mod.readyLayout(designer, {
      originalFilename: "uploaded-since.gds",
      gds: Buffer.from("B"),
      analysis: analysis(),
      tone: null,
    });

    const hero = flowOf(designer).hero;

    expect(mod.listLayouts(designer)[0].id).toBe(uploadedSince.id);
    expect(hero).toEqual({ kind: "rendered", layout: drawnFrom, previewFileId: drawnFrom.previewFileId });
  });

  it("says unrendered for a layout the analyzer drew nothing for", () => {
    const designer = insertPerson("designer_one");
    const flat = mod.readyLayout(designer, {
      originalFilename: "no-preview.gds",
      gds: Buffer.from("A"),
      analysis: analysis({ png_base64: "" }),
      tone: null,
    });
    newChip(designer, "a flow with an undrawable layout", flat.id);

    expect(flat.previewFileId).toBeNull();
    expect(flowOf(designer).hero).toEqual({ kind: "unrendered", layout: flat });
  });

  it("is none for a flow its designer has chosen no layout for", () => {
    const designer = insertPerson("designer_one");
    newChip(designer, "a flow with no layout");

    expect(flowOf(designer).hero).toEqual({ kind: "none" });
  });

  it("is none for a flow whose layout its designer has since deleted", () => {
    const designer = insertPerson("designer_one");
    const gone = mod.readyLayout(designer, {
      originalFilename: "deleted-since.gds",
      gds: Buffer.from("A"),
      analysis: analysis(),
      tone: null,
    });
    const chip = newChip(designer, "a flow whose layout is gone", gone.id);
    fixture.db.prepare("UPDATE layouts SET deleted_at = datetime('now') WHERE id = ?").run(gone.id);

    const picked = flowOf(designer);

    expect(picked.chip.id).toBe(chip.id);
    expect(picked.chip.layout).toEqual({ name: "deleted-since.gds", deleted: true });
    expect(picked.hero).toEqual({ kind: "none" });
  });
});
