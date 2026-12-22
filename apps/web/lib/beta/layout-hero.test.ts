import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extentMillimetres } from "./layout-extent";
import { heroOf, type LayoutHero } from "./layout-hero";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The database fixture is here because `heroOf` against a hand-built object
 * would keep passing while the stored row came back with the wrong preview id
 * or a bbox in the wrong unit. Every case goes readyLayout, listLayouts,
 * heroOf.
 *
 * WHICH layout is no longer this module's question: the workbench draws the one
 * the most recently worked flow was drawn from, and lib/beta/recent-flow.test.tsx
 * holds the choosing. What is left here is the mapping from one stored layout to
 * what can be drawn of it, and the extent the caption prints.
 */

type Modules = {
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

function insertOwner(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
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

function rendered(hero: LayoutHero): Extract<LayoutHero, { kind: "rendered" }> {
  if (hero.kind !== "rendered") throw new Error(`expected a rendered hero, got ${hero.kind}`);
  return hero;
}

/** The one layout this owner has, read back the way a page reads it. */
function stored(owner: ActiveCaller) {
  const entry = mod.listLayouts(owner)[0] ?? null;
  if (entry !== null && entry.analysis !== "ready") throw new Error(`expected a ready layout, got ${entry.analysis}`);
  return entry;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const layouts = await import("./layouts");
  const ready = await import("./testing/ready-layout");
  mod = { readyLayout: ready.readyLayout, listLayouts: layouts.listLayouts };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("what the workbench can draw of a layout", () => {
  it("carries the file id that renders it, so the page never has a null src", () => {
    const owner = insertOwner("designer_one");
    const created = mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("A"),
      analysis: analysis(),
      tone: null,
    });

    expect(heroOf(stored(owner))).toEqual({ kind: "rendered", layout: created, previewFileId: created.previewFileId });
  });

  it("says unrendered rather than carrying a layout with nothing to show", () => {
    const owner = insertOwner("designer_one");
    const created = mod.readyLayout(owner, {
      originalFilename: "no-preview.gds",
      gds: Buffer.from("A"),
      analysis: analysis({ png_base64: "" }),
      tone: null,
    });

    expect(created.previewFileId).toBeNull();
    expect(heroOf(stored(owner))).toEqual({ kind: "unrendered", layout: created });
  });

  it("is none when there is no layout to draw", () => {
    expect(heroOf(null)).toEqual({ kind: "none" });
  });
});

/**
 * U+00A0 throughout the extent, which D204 put there: the two figures and the
 * `mm` that governs both are one fact and no part of it may end a line.
 */
const NB = " ";

describe("the extent the hero prints", () => {
  it("is the stored bbox in millimetres, read back from the database", () => {
    const owner = insertOwner("designer_one");
    const bbox = { xmin: -50.112, ymin: -3000, xmax: 4050, ymax: 0 };
    mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("A"),
      analysis: analysis({ overall_bbox: bbox }),
      tone: null,
    });

    const hero = rendered(heroOf(stored(owner)));

    expect(hero.layout.bbox).toEqual(bbox);
    expect(extentMillimetres(hero.layout.bbox)).toBe(`4.100${NB}×${NB}3.000${NB}mm`);
  });

  it("measures the span rather than the far corner", () => {
    expect(extentMillimetres({ xmin: 1000, ymin: 2000, xmax: 3000, ymax: 2500 })).toBe(`2.000${NB}×${NB}0.500${NB}mm`);
  });
});
