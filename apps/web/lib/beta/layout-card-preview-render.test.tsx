import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import LayoutRecord from "@/app/(beta)/layouts/LayoutRecord";
import type { LayoutAnalysis } from "./layout-analysis";
import type { LayoutEntry } from "./layouts";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * WHAT A 내 레이아웃 CARD DRAWS WHERE ITS PICTURE GOES.
 *
 * The owner's rule is that a thumbnail never shows the field blocks, layer
 * 100. The analyzer's PNG leaves them out and its flat SVG draws them, and the card shows its preview in an `<img>`, which no
 * stylesheet reaches into. So the card may draw a PNG and nothing else, and a
 * layout without one says so in words.
 *
 * Three rows, each read back through `listLayouts` the way the page reads them,
 * because the legacy one is a state of the database and not of the component:
 * a row stored before PNG previews names a flat SVG in `svg_file_id`.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

function analysis(overrides: Partial<LayoutAnalysis> = {}): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 } }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'><g data-layer='99:0'></g></svg>",
    png_base64: ONE_PIXEL_PNG,
    overall_bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 },
    ...overrides,
  };
}

let fixture: MigratedDb;
let layouts: typeof import("./layouts");
let readyLayout: typeof import("./testing/ready-layout").readyLayout;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  layouts = await import("./layouts");
  readyLayout = (await import("./testing/ready-layout")).readyLayout;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

function owner(): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('designer_one', 'Designer', 'designer@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  return { userId: id, username: "designer_one", status: "active" } as unknown as ActiveCaller;
}

function card(entry: LayoutEntry): Document {
  const element: ReactElement = (
    <LanguageProvider initialLang="ko">
      <LayoutRecord
        record={{ layout: entry, usedBy: [], rowName: "chip", rowTail: null }}
        view="cards"
        reorder={{ index: 0, dragging: false, drop: undefined, hold: {} }}
      />
    </LanguageProvider>
  );
  return new JSDOM(`<!doctype html><body>${renderToStaticMarkup(element)}</body>`).window.document;
}

function fileKind(id: string): string {
  return (fixture.db.prepare("SELECT kind FROM layout_files WHERE id = ?").get(Number(id)) as { kind: string })
    .kind;
}

describe("a card whose marker layer reaches past its pattern", () => {
  const pattern = { xmin: -635, ymin: -500, xmax: 635, ymax: 500 };
  const wider = analysis({
    layers: [
      { layer: 1, datatype: 0, area_um2: 100, bbox: pattern },
      { layer: 99, datatype: 0, area_um2: 100, bbox: { xmin: -900, ymin: -10, xmax: 900, ymax: 10 } },
    ],
    overall_bbox: { xmin: -900, ymin: -500, xmax: 900, ymax: 500 },
  });

  it("frames the thumbnail on the pattern and its marks, which is what the analyzer drew", () => {
    const caller = owner();
    readyLayout(caller, { originalFilename: "chip.gds", gds: Buffer.from("G"), analysis: wider, tone: null });

    const style = card(layouts.listLayouts(caller)[0]).querySelector("img")!.getAttribute("style")!;

    expect(Number(style.match(/--layout-aspect:\s*([\d.]+)/)![1])).toBeCloseTo(1.8, 3);
  });

  it("states the region the pattern and its marks stand in, on the 1000 µm grid", () => {
    const caller = owner();
    readyLayout(caller, { originalFilename: "chip.gds", gds: Buffer.from("G"), analysis: wider, tone: null });

    const raw = card(layouts.listLayouts(caller)[0]).querySelector(".record-facts")!.textContent!;
    expect(raw).toContain("(-1000,\u00a0-1000)\u00a0~ (1000,\u00a01000)\u00a0µm");
    const facts = raw.replace(/\s+/g, " ");

    expect(facts).toContain("패턴 영역 (-1000, -1000) ~ (1000, 1000) µm");
    expect(facts).not.toContain("패턴 크기");
  });
});

describe("the picture on a 내 레이아웃 card", () => {
  it("draws the PNG preview", () => {
    const caller = owner();
    readyLayout(caller, { originalFilename: "chip.gds", gds: Buffer.from("G"), analysis: analysis(), tone: null });

    const doc = card(layouts.listLayouts(caller)[0]);
    const images = [...doc.querySelectorAll("img")];

    expect(images).toHaveLength(1);
    const id = images[0].getAttribute("src")!.match(/^\/api\/beta\/files\/(\d+)$/)![1];
    expect(fileKind(id)).toBe("png");
    expect(doc.body.textContent).not.toContain("미리보기가 없습니다.");
  });

  it("draws no picture for a legacy row whose preview is a flat SVG", () => {
    const caller = owner();
    const stored = readyLayout(caller, {
      originalFilename: "chip.gds",
      gds: Buffer.from("G"),
      analysis: analysis(),
      tone: null,
    });
    const svgRow = Number(
      fixture.db
        .prepare(
          `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
           VALUES (?, 'legacy.svg', 10, 'x', 'svg')`,
        )
        .run(caller.userId).lastInsertRowid,
    );
    fixture.db.prepare("UPDATE layouts SET svg_file_id = ? WHERE id = ?").run(svgRow, stored.id);

    const doc = card(layouts.listLayouts(caller)[0]);

    expect(doc.querySelectorAll("img")).toHaveLength(0);
    expect(doc.body.textContent).toContain("미리보기가 없습니다.");
  });

  it("draws no picture for a layout the analyzer sent no PNG for, though it drew an SVG", () => {
    const caller = owner();
    readyLayout(caller, {
      originalFilename: "chip.gds",
      gds: Buffer.from("G"),
      analysis: analysis({ png_base64: "" }),
      tone: null,
    });

    const doc = card(layouts.listLayouts(caller)[0]);

    expect(doc.querySelectorAll("img")).toHaveLength(0);
    expect(doc.body.textContent).toContain("미리보기가 없습니다.");
  });
});
