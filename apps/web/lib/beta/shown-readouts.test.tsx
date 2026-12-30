import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * One flow on the five places that say what its steps hold: the editor's pane,
 * the listing's eye, a share link's page, the request its operator opens, and the PDF.
 * All read off one database, because the defect was one chip with two sizes.
 *
 * Names and figures are invented, because this repository is public.
 */

let reader: ActiveCaller;

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: async () => "ko" }));
vi.mock("./session", async (original) => ({
  ...(await original<typeof import("./session")>()),
  requireActive: async () => reader,
}));

let fixture: MigratedDb;

const insert = (sql: string, ...values: unknown[]): number =>
  Number(fixture.db.prepare(sql).run(...values).lastInsertRowid);

interface Step {
  readonly type: string;
  readonly params?: Record<string, unknown>;
  readonly materials?: Record<string, unknown>;
  readonly actual?: Record<string, unknown>;
}

const EXPOSURE: Step = { type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 240 }], beamCurrentNa: 2 } };

function insertFlow(mode: "commissioned" | "self_run", steps: readonly Step[], name = "시험 칩"): number {
  const chipId = insert(
    "INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode) VALUES (?, ?, NULL, ?)",
    reader.userId,
    name,
    mode,
  );
  for (const [at, { type, params = {}, materials = {}, actual }] of steps.entries()) {
    insert(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials, actual_params)
       VALUES (?, ?, ?, ?, ?, ?)`,
      chipId,
      at + 1,
      type,
      JSON.stringify(params),
      JSON.stringify(materials),
      actual === undefined ? null : JSON.stringify(actual),
    );
  }
  return chipId;
}

function insertSlot(rules: "kanc_ebeam_v1" | null, currentNa: number): number {
  return insert(
    `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date, beam_current_na, requirement_set)
     VALUES (?, 'ebeam_litho', 240, '2026-12-01', ?, ?)`,
    reader.userId,
    currentNa,
    rules,
  );
}

/** Makes the exposure at this position a body of its own, booked into the slot. Answers the booking. */
function commission(chipId: number, position: number, slotId: number): number {
  const id = insert("INSERT INTO commissions (chip_id) VALUES (?)", chipId);
  fixture.db.prepare("UPDATE flow_steps SET commission_id = ? WHERE chip_id = ? AND position = ?").run(id, chipId, position);
  return insert(
    "INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 20)",
    id,
    slotId,
    reader.userId,
  );
}

function insertOption(catalogKey: string, label: string, details: Record<string, unknown>) {
  return {
    kind: "listed",
    optionId: insert(
      "INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id) VALUES (?, ?, ?, ?)",
      catalogKey,
      label,
      JSON.stringify(details),
      reader.userId,
    ),
  };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const userId = insert(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES ('designer', '설계자', 'designer@lab.example', 'not-a-real-hash', 'active')`,
  );
  reader = {
    userId,
    username: "designer",
    displayName: "설계자",
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: true,
  } as unknown as ActiveCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

const plain = (text: string) => text.replaceAll("\u00a0", " ");

/** The provider is imported here and not above, because `resetModules` gives each test's pages a context of their own. */
async function documentOf(page: ReactElement): Promise<Document> {
  const { LanguageProvider } = await import("@/components/LanguageContext");
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{page}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

/** What the boxes of one step's pane hold, by the words of their labels. */
async function paneOf(chipId: number, position: number): Promise<ReadonlyMap<string, string>> {
  const { default: ChipPage } = await import("@/app/(beta)/chips/[id]/page");
  const { id } = fixture.db
    .prepare("SELECT id FROM flow_steps WHERE chip_id = ? AND position = ?")
    .get(chipId, position) as { id: number };
  const page = await documentOf(
    await ChipPage({
      params: Promise.resolve({ id: String(chipId) }),
      searchParams: Promise.resolve({ step: String(id) }),
    }),
  );
  return new Map(
    [...page.querySelectorAll<HTMLInputElement>(".flow-detail input")].map((input) => {
      const label = input.closest("label") ?? page.querySelector(`label[for="${input.id}"]`);
      return [plain(label?.textContent ?? "").trim(), input.value];
    }),
  );
}

async function eyeOf(chipId: number): Promise<readonly string[]> {
  const { flowReadouts } = await import("./flow-readout");
  return (flowReadouts(reader, "ko").get(chipId as never) ?? []).map((step) =>
    plain([...step.planned, ...step.measured].join("\n")),
  );
}

async function sharedOf(chipId: number): Promise<readonly string[]> {
  const { readSharedFlow, runFlowShareCommand } = await import("./flow-shares");
  const { created_at: createdAt } = fixture.db.prepare("SELECT created_at FROM chips WHERE id = ?").get(chipId) as {
    created_at: string;
  };
  const { share } = runFlowShareCommand(reader, { type: "share", chipId: chipId as never, createdAt });
  if (share === null) throw new Error("no link was made");
  return (readSharedFlow(reader, share.token, "ko")?.readout ?? []).map((step) =>
    plain([...step.planned, ...step.measured].join("\n")),
  );
}

async function requestOf(bookingId: number): Promise<readonly string[]> {
  const { default: HeldFlowPage } = await import("@/app/(beta)/slots/holdings/[id]/page");
  const page = await documentOf(await HeldFlowPage({ params: Promise.resolve({ id: String(bookingId) }) }));
  return [...page.querySelectorAll("article")].map((node) => plain(node.textContent ?? ""));
}

async function printedOf(chipId: number): Promise<readonly string[]> {
  const { flowSheetFor } = await import("./pdf/sources");
  return flowSheetFor(reader, chipId as never, "ko", false).steps.map((step) => plain(JSON.stringify(step)));
}

describe("a box something else decides", () => {
  it("is the booked slot's chip size on every place, over what the step stored and over nothing", async () => {
    for (const stored of [{ chipWidthMm: 20, chipHeightMm: 21 }, {}]) {
      const chipId = insertFlow("commissioned", [{ type: "chip_prep", params: stored }, EXPOSURE]);
      const bookingId = commission(chipId, 2, insertSlot("kanc_ebeam_v1", 5));

      const pane = await paneOf(chipId, 1);
      expect([pane.get("칩 가로 (mm)"), pane.get("칩 세로 (mm)")]).toEqual(["22", "22"]);
      const places = [await eyeOf(chipId), await sharedOf(chipId), await requestOf(bookingId)];
      for (const [prep, exposure] of places) {
        expect(prep).toContain("칩 가로 22 mm · 칩 세로 22 mm");
        expect(prep).not.toMatch(/2[01] mm/);
        expect(exposure).toContain("빔 전류 5 nA");
      }
      expect((await printedOf(chipId))[0]).toContain("22 mm · 22 mm");
    }
  });

  it("is the step's own size where no slot has settled one, and on a chip its designer runs", async () => {
    const steps = [{ type: "chip_prep", params: { chipWidthMm: 20, chipHeightMm: 21 } }, EXPOSURE];
    const unruled = insertFlow("commissioned", steps);
    const bookingId = commission(unruled, 2, insertSlot(null, 5));
    const own = insertFlow("self_run", steps);
    for (const [prep] of [await eyeOf(unruled), await sharedOf(unruled), await requestOf(bookingId), await eyeOf(own)]) {
      expect(prep).toContain("칩 가로 20 mm · 칩 세로 21 mm");
    }
  });

  it("is the thickness a listed substrate and a listed film state", async () => {
    const chipId = insertFlow("commissioned", [
      {
        type: "chip_prep",
        params: { substrateThicknessUm: 555 },
        materials: { substrate: insertOption("substrate", "기판 A", { subThicknessUm: 777 }) },
      },
      EXPOSURE,
      { type: "cvd", params: { thicknessNm: 222 }, materials: { film: insertOption("film", "박막 A", { fixedThicknessNm: 444 }) } },
    ]);
    const bookingId = commission(chipId, 2, insertSlot(null, 5));
    for (const place of [await eyeOf(chipId), await sharedOf(chipId), await requestOf(bookingId)]) {
      expect(place[0]).toContain("777 µm");
      expect(place[2]).toContain("444 nm");
      expect(place.join()).not.toMatch(/555|222/);
    }
  });
});

describe("a box the editor hides", () => {
  it("says nothing of what it used to hold", async () => {
    const guard = insertOption("resist", "보호제 A", { coatClass: "protectant" });
    const chipId = insertFlow("commissioned", [
      { type: "photolitho", params: { peb: "no", pebC: 123, pebS: 456 } },
      EXPOSURE,
      {
        type: "metal_deposition",
        params: { kind: "plain" },
        materials: { cleaning_chemistry: { kind: "typed", text: "안 쓰는 용액" } },
      },
      {
        type: "resist_coating",
        params: {
          stages: [
            { resist: guard, rpm: 3000, thicknessNm: 789 },
            { resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000, thicknessNm: 400 },
          ],
        },
        actual: {
          resistThicknesses: [
            { resist: guard, rpm: 3000, thicknessNm: 987 },
            { resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000, thicknessNm: 402 },
          ],
        },
      },
    ]);
    const bookingId = commission(chipId, 2, insertSlot(null, 5));
    for (const place of [await eyeOf(chipId), await sharedOf(chipId), await requestOf(bookingId)]) {
      expect(place[3]).toContain("400");
      expect(place.join()).not.toMatch(/123|456|789|987|안 쓰는 용액/);
    }
    expect((await eyeOf(chipId))[3]).toContain("402");
  });
});

describe("a box the editor fills off the step above", () => {
  const BAKED = { hardBake: "yes", hardBakeC: 123, hardBakeS: 456 };
  const ETCH_BOXES = ["하드 베이크 (°C)", "하드 베이크 시간 (s)", "레지스트 두께 (nm)"];
  type Resist = ReturnType<typeof insertOption>;
  const coat = (resist: Resist, more: Partial<Step> = {}): Step => ({
    type: "resist_coating",
    params: { stages: [{ resist, rpm: 5000, thicknessNm: 333 }] },
    ...more,
  });
  const etch = (resist: Resist, params: Record<string, unknown> = {}): Step => ({ type: "etch", params, materials: { resist } });

  it("is the resist's bake and the coat's thickness on every place, and is not called empty", async () => {
    const resist = insertOption("resist", "레지스트 A", BAKED);
    const chipId = insertFlow("commissioned", [coat(resist), EXPOSURE, etch(resist)]);
    const bookingId = commission(chipId, 2, insertSlot(null, 5));

    const pane = await paneOf(chipId, 3);
    expect(ETCH_BOXES.map((label) => pane.get(label))).toEqual(["123", "456", "333"]);
    const places = [await eyeOf(chipId), await sharedOf(chipId), await requestOf(bookingId), await printedOf(chipId)];
    for (const place of places) {
      for (const figure of ["123", "456", "333"]) expect(place[2]).toContain(figure);
    }
    const { flowSheetFor } = await import("./pdf/sources");
    const { owed } = flowSheetFor(reader, chipId as never, "ko", false).steps[2];
    expect(owed.length).toBeGreaterThan(0);
    expect(owed.join()).not.toMatch(/하드 베이크|레지스트 두께/);
    const asked = (await requestOf(bookingId))[2].split("아직 비어 있는 칸")[1];
    expect(asked).toBeDefined();
    expect(asked).not.toMatch(/하드 베이크|레지스트 두께/);
  });

  it("is the thickness the coat measured where it did, and the etch's own figure over either", async () => {
    const resist = insertOption("resist", "레지스트 A", BAKED);
    const measured = { actual: { resistThicknesses: [{ resist, rpm: 5000, thicknessNm: 344 }] } };
    const chipId = insertFlow("self_run", [
      coat(resist, measured),
      etch(resist),
      etch(resist, { hardBake: "no", resistThicknessNm: 300 }),
    ]);
    for (const place of [await eyeOf(chipId), await sharedOf(chipId), await printedOf(chipId)]) {
      expect(place[1]).toContain("344");
      expect(place[2]).toContain("300");
      expect(place[2]).not.toMatch(/344|123|456/);
    }
  });

  it("stays empty for another resist than the coat's, and for a resist off the list no bake is copied", async () => {
    const old = insertOption("resist", "레지스트 A", BAKED);
    fixture.db.prepare("UPDATE step_catalog_options SET retired_at = '2026-01-01 00:00:00', retired_by_user_id = ? WHERE id = ?").run(reader.userId, old.optionId);
    const chipId = insertFlow("self_run", [coat(old), etch(insertOption("resist", "레지스트 B", {})), etch(old)]);
    const pane = await paneOf(chipId, 3);
    expect([pane.get("하드 베이크 (°C)"), pane.get("레지스트 두께 (nm)")]).toEqual([undefined, "333"]);
    for (const place of [await eyeOf(chipId), await printedOf(chipId)]) {
      expect(place[1]).not.toMatch(/333|123|456/);
      expect(place[2]).toContain("333");
      expect(place[2]).not.toMatch(/123|456/);
    }
  });
});

describe("a step nobody has saved", () => {
  it("says the answers its form opens at, as the pane and the PDF do, and nothing else", async () => {
    const chipId = insertFlow("self_run", ["ebeam_litho", "etch", "cvd"].map((type) => ({ type })));
    for (const place of [await eyeOf(chipId), await sharedOf(chipId)]) {
      expect(place).toEqual(["노광 종류 일반 노광", "마스크 타입 레지스트", ""]);
    }
    const [exposure, etch] = await printedOf(chipId);
    expect([exposure, etch]).toEqual([expect.stringContaining("일반 노광"), expect.stringContaining("레지스트")]);
  });
});

describe("the listing's read", () => {
  it("asks the database no more often for eight flows than for two", async () => {
    const { flowReadouts } = await import("./flow-readout");
    const { getDb } = await import("@/lib/db");
    const slotId = insertSlot("kanc_ebeam_v1", 5);
    const add = (count: number) => {
      for (let at = 0; at < count; at += 1) commission(insertFlow("commissioned", [{ type: "chip_prep" }, EXPOSURE]), 2, slotId);
    };
    const statements = () => {
      const watched = vi.spyOn(getDb(), "prepare");
      try {
        const flows = flowReadouts(reader, "ko").size;
        return { flows, asked: watched.mock.calls.length };
      } finally {
        watched.mockRestore();
      }
    };
    add(2);
    const two = statements();
    add(6);
    const eight = statements();
    expect([two.flows, eight.flows]).toEqual([2, 8]);
    expect(eight.asked).toBe(two.asked);
  });
});
