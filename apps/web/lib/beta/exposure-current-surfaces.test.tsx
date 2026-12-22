import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { translate } from "@/lib/i18n";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * One exposure's beam current on the three screens that print it: the holding
 * its operator runs it from, the listing's eye and the flow editor's rail.
 *
 * `의뢰 공정인 경우엔 어차피 슬롯에 의해 결정되고 수정이 불가능하니까, 슬롯
 * 기준으로 생각하면 문제가 없어.` The stored figure of a booked exposure is a
 * plan the slot overrules, and an operator who reads it off their request runs
 * the machine at the wrong current.
 *
 * All three are read off one database and off the pages themselves, because the
 * defect was three pages answering one question apart.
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

const PLANNED_NA = 2;

let fixture: MigratedDb;

function insert(sql: string, ...values: unknown[]): number {
  return Number(fixture.db.prepare(sql).run(...values).lastInsertRowid);
}

function insertChip(owner: number, name: string, mode: "commissioned" | "self_run"): number {
  return insert("INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode) VALUES (?, ?, NULL, ?)", owner, name, mode);
}

function insertExposure(
  chipId: number,
  position: number,
  commissionId: number | null,
  beamCurrentNa: number | null = PLANNED_NA,
): number {
  return insert(
    `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params)
     VALUES (?, ?, ?, 'ebeam_litho', ?)`,
    chipId,
    commissionId,
    position,
    JSON.stringify({
      exposures: [{ doseUcCm2: 240 }],
      ...(beamCurrentNa === null ? {} : { beamCurrentNa }),
      developS: 60,
    }),
  );
}

function insertBody(chipId: number, firstPosition: number, beamCurrentNa: number | null = PLANNED_NA): number {
  const commissionId = insert("INSERT INTO commissions (chip_id) VALUES (?)", chipId);
  for (const [offset, stepType] of [[0, "resist_coating"], [2, "etch"]] as const) {
    insert(
      "INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params) VALUES (?, ?, ?, ?, '{}')",
      chipId,
      commissionId,
      firstPosition + offset,
      stepType,
    );
  }
  insertExposure(chipId, firstPosition + 1, commissionId, beamCurrentNa);
  return commissionId;
}

function insertSlot(opener: number, currentNa: number, closedAt: string | null = null): number {
  return insert(
    `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date, beam_current_na, requirement_set, closed_at)
     VALUES (?, 'ebeam_litho', 240, '2026-12-01', ?, 'kanc_ebeam_v1', ?)`,
    opener,
    currentNa,
    closedAt,
  );
}

function book(commissionId: number, slotId: number, by: number): number {
  return insert(
    "INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 20)",
    commissionId,
    slotId,
    by,
  );
}

let commissioned: number;
let selfRun: number;
let bookingId: number;

beforeAll(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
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

  commissioned = insertChip(userId, "의뢰 칩", "commissioned");
  // Steps 1-3 into a 5 nA slot, 4-6 with no slot, 7-9 into a 10 nA slot the lab has since closed,
  // 10-12 with no slot and no stored current.
  const booked = insertBody(commissioned, 1);
  insertBody(commissioned, 4);
  const elsewhere = insertBody(commissioned, 7);
  insertBody(commissioned, 10, null);
  bookingId = book(booked, insertSlot(userId, 5), userId);
  book(elsewhere, insertSlot(userId, 10, "2026-12-02 00:00:00"), userId);

  selfRun = insertChip(userId, "직접 칩", "self_run");
  insertExposure(selfRun, 1, null);
});

afterAll(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

function rowsOf(page: ReactElement, row: string): readonly string[] {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{page}</LanguageProvider>);
  const { document } = new JSDOM(`<!doctype html><body>${html}</body>`).window;
  return [...document.querySelectorAll(row)].map((node) => (node.textContent ?? "").replaceAll("\u00a0", " "));
}

async function editorOf(chipId: number, step?: number): Promise<ReactElement> {
  const { default: ChipPage } = await import("@/app/(beta)/chips/[id]/page");
  return ChipPage({
    params: Promise.resolve({ id: String(chipId) }),
    searchParams: Promise.resolve(step === undefined ? {} : { step: String(step) }),
  });
}

async function railOf(chipId: number): Promise<readonly string[]> {
  return rowsOf(await editorOf(chipId), ".step-row");
}

/** The sentences over the boxes of one step's own pane. */
async function paneSentences(chipId: number, position: number): Promise<readonly string[]> {
  const { id } = fixture.db
    .prepare("SELECT id FROM flow_steps WHERE chip_id = ? AND position = ?")
    .get(chipId, position) as { id: number };
  return rowsOf(await editorOf(chipId, id), ".flow-detail p.step-sum");
}

async function eyeOf(chipId: number): Promise<readonly string[]> {
  const { flowReadouts } = await import("./flow-readout");
  return (flowReadouts(reader, "ko").get(chipId as never) ?? []).map((step) =>
    step.planned.join("\n").replaceAll("\u00a0", " "),
  );
}

describe("a booked exposure's beam current is its slot's", () => {
  it("on the request its operator runs it from, for every booked body and no other", async () => {
    const { default: HeldFlowPage } = await import("@/app/(beta)/slots/holdings/[id]/page");
    const rows = rowsOf(await HeldFlowPage({ params: Promise.resolve({ id: String(bookingId) }) }), "article");
    expect(rows).toHaveLength(12);
    expect(rows[1]).toContain("빔 전류 5 nA");
    expect(rows[4]).toContain("빔 전류 2 nA");
    expect(rows[7]).toContain("빔 전류 10 nA");
  });

  it("in the listing's eye, and the stored figure on the unbooked body and the self-run chip", async () => {
    const rows = await eyeOf(commissioned);
    expect(rows[1]).toContain("빔 전류 5 nA");
    expect(rows[4]).toContain("빔 전류 2 nA");
    expect(rows[7]).toContain("빔 전류 10 nA");
    expect((await eyeOf(selfRun))[0]).toContain("빔 전류 2 nA");
  });

  it("in the editor's rail, and the stored figure on the unbooked body and the self-run chip", async () => {
    const rows = await railOf(commissioned);
    expect(rows).toHaveLength(12);
    expect(rows[1]).toContain("240 µC/cm² · 5 nA · 60 s");
    expect(rows[4]).toContain("240 µC/cm² · 2 nA · 60 s");
    expect(rows[7]).toContain("240 µC/cm² · 10 nA · 60 s");
    expect((await railOf(selfRun))[0]).toContain("240 µC/cm² · 2 nA · 60 s");
  });

  it("without writing the slot's figure into the step", () => {
    const stored = fixture.db
      .prepare("SELECT DISTINCT json_extract(planned_params, '$.beamCurrentNa') AS na FROM flow_steps WHERE step_type = 'ebeam_litho'")
      .all() as { na: number | null }[];
    expect(stored.map((row) => row.na).filter((na) => na !== null)).toEqual([PLANNED_NA]);
  });
});

describe("the sentence over a commissioned exposure's shut current box", () => {
  const ALL = ["betaFlowBeamCurrentFromSlot", "betaFlowBeamCurrentPlanned", "betaFlowBeamCurrentSlotUnknown"] as const;

  it.each([
    ["the slot's figure on a booked one", 2, "betaFlowBeamCurrentFromSlot"],
    ["a plan and an estimate on an unbooked one that stores a current", 5, "betaFlowBeamCurrentPlanned"],
    ["no current decided on an unbooked one that stores none", 11, "betaFlowBeamCurrentSlotUnknown"],
  ] as const)("says %s", async (_name, position, key) => {
    const sentences = await paneSentences(commissioned, position);
    expect(ALL.filter((one) => sentences.includes(translate(one, "ko")))).toEqual([key]);
  });

  it("says none of them on a self-run chip", async () => {
    const sentences = await paneSentences(selfRun, 1);
    expect(ALL.filter((one) => sentences.includes(translate(one, "ko")))).toEqual([]);
  });
});
