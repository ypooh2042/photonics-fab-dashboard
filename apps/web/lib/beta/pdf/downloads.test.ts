import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "../session";
import { createMigratedDb, type MigratedDb } from "../testing/migrated-db";
import { flatBlocks, type PdfDocument } from "./doc-model";
import { fileNameIn } from "./download";

/**
 * The three downloads through their real routes against a real migrated
 * database: who gets one, what the file is called, and what is in it.
 *
 * WHAT IS IN IT IS READ OFF THE DOCUMENT AND NOT OFF THE FILE. The routes print
 * exactly what `flowDocument` and `slotDocument` answer, and layout.test.ts holds
 * the step from there to a page. Every name and figure is made up.
 */

let cookie: string | undefined;
let lang: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "fab_user" && cookie) return { name, value: cookie };
      return name === "lang" && lang ? { name, value: lang } : undefined;
    },
  }),
}));

async function load() {
  return {
    ...(await import("../flows")),
    ...(await import("../ebeam-jobs")),
    ...(await import("./sources")),
    ...(await import("./flow-model")),
    ...(await import("./slot-model")),
    ...(await import("./voice")),
    createSession: (await import("../session")).createSession,
    flowPdf: (await import("@/app/api/beta/flows/[id]/pdf/route")).GET,
    slotPdf: (await import("@/app/api/beta/slots/[id]/jobs-pdf/route")).GET,
    batchPdf: (await import("@/app/api/beta/ebeam-jobs/[id]/pdf/route")).GET,
  };
}

let fixture: MigratedDb;
let mod: Awaited<ReturnType<typeof load>>;
let owner: ActiveCaller;
let runner: ActiveCaller;
let stranger: ActiveCaller;

const idOf = (result: { lastInsertRowid: number | bigint }) => Number(result.lastInsertRowid);
const seen = (text: string) => text.replaceAll("\u00a0", " ");

function insertPerson(username: string, displayName: string): ActiveCaller {
  const userId = idOf(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, displayName, `${username}@lab.example`),
  );
  return {
    userId,
    username,
    displayName,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

const LAYERS = JSON.stringify([
  { layer: 1, datatype: 0, area_um2: 10, bbox: { xmin: -1000, ymin: -500, xmax: 1000, ymax: 500 } },
  { layer: 2, datatype: 0, area_um2: 10, bbox: { xmin: 200, ymin: 100, xmax: 600, ymax: 300 } },
]);

function insertLayout(person: ActiveCaller, name: string): number {
  const file = idOf(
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
         VALUES (?, ?, ?, -1000, -500, 1000, 500, ?, NULL)`,
      )
      .run(person.userId, name, LAYERS, file),
  );
}

interface StepRow {
  readonly type: string;
  readonly params?: Record<string, unknown>;
  readonly materials?: Record<string, unknown>;
  readonly actual?: Record<string, unknown>;
  readonly note?: string;
  readonly done?: boolean;
}

function insertFlow(person: ActiveCaller, name: string, steps: readonly StepRow[]): { chipId: number; stepIds: readonly number[] } {
  const chipId = idOf(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode, layout_id, substrate) VALUES (?, ?, 'self_run', ?, ?)")
      .run(person.userId, name, insertLayout(person, "격자 결합기.gds"), JSON.stringify({ kind: "typed", text: "SiN 300" })),
  );
  const step = fixture.db.prepare(
    `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials, actual_params, note, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  return {
    chipId,
    stepIds: steps.map((one, at) =>
      idOf(
        step.run(
          chipId,
          at + 1,
          one.type,
          JSON.stringify(one.params ?? {}),
          JSON.stringify(one.materials ?? {}),
          one.actual === undefined ? null : JSON.stringify(one.actual),
          one.note ?? null,
          one.done === true ? "2026-01-02 03:00:00" : null,
        ),
      ),
    ),
  };
}

function insertSlot(rules: "kanc_ebeam_v1" | null = null): number {
  return idOf(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, in_charge_user_id, beam_current_na, duration_minutes, ebeam_loading_count, requirement_set)
         VALUES (?, 'ebeam_litho', '2026-01-05', ?, 2, 120, 2, ?)`,
      )
      .run(runner.userId, runner.userId, rules),
  );
}

const book = (stepId: number, slotId: number) =>
  fixture.db
    .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 35)")
    .run(stepId, slotId, owner.userId);

function insertOption(catalogKey: string, label: string, details: Record<string, unknown>): { kind: "listed"; optionId: number } {
  const optionId = idOf(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id) VALUES (?, ?, ?, ?)")
      .run(catalogKey, label, JSON.stringify(details), owner.userId),
  );
  return { kind: "listed", optionId };
}

/** The flow handed to the facility: its steps one commission, booked in the slot where there is one. */
function commission(chipId: number, slotId: number | null): void {
  fixture.db.prepare("UPDATE chips SET ebeam_mode = 'commissioned' WHERE id = ?").run(chipId);
  const id = idOf(fixture.db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId));
  fixture.db
    .prepare("UPDATE flow_steps SET commission_id = ? WHERE chip_id = ? AND step_type = 'ebeam_litho'")
    .run(id, chipId);
  if (slotId === null) return;
  fixture.db
    .prepare("INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 35)")
    .run(id, slotId, owner.userId);
}

/** One Batch with one Job placing these steps' patterns, made through the builder's own commands. */
function buildBatch(person: ActiveCaller, name: string, on: { slotId?: number; stepId?: number }, placing: readonly number[]): number {
  const batch = mod.createLoading(person, (on.slotId ?? null) as never, (on.stepId ?? null) as never, { name });
  const added = mod.addJob(person, batch.id, {
    windowKey: "B",
    markers: { armUm: 1500, widthUm: 5, p: { xUm: -9000, yUm: 0 }, q: { xUm: 9000, yUm: 0 }, r: null, s: null },
  } as never);
  for (const stepId of placing) {
    const pattern = { kind: "step", stepId } as never;
    mod.addPattern(person, batch.id, pattern, { layers: null, region: null });
    mod.placePattern(person, added.jobs[0].id, pattern, {});
  }
  return batch.id;
}

function signIn(person: ActiveCaller): void {
  cookie = mod.createSession(fixture.db, person.userId as never);
}

const get = (route: typeof mod.flowPdf, id: unknown, query = "") =>
  route(new Request(`http://localhost/pdf${query}`), { params: Promise.resolve({ id: String(id) }) });

const flowSaid = (person: ActiveCaller, chipId: number, withJobs = true, language: "ko" | "en" = "ko") =>
  mod.flowDocument(mod.flowSheetFor(person, chipId as never, language, withJobs), mod.voiceIn(language));
const slotSaid = (person: ActiveCaller, slotId: number) =>
  mod.slotDocument(mod.slotSheetFor(person, slotId as never, mod.voiceIn("ko")), mod.voiceIn("ko"));

const headings = (document: PdfDocument) =>
  flatBlocks(document.blocks).flatMap((block) => (block.kind === "heading" ? [seen(block.text)] : []));
const facts = (document: PdfDocument) =>
  flatBlocks(document.blocks)
    .flatMap((block) => (block.kind === "facts" ? block.facts : []))
    .map((fact) => `${seen(fact.label)}: ${seen(fact.value)}`);
const tables = (document: PdfDocument) =>
  flatBlocks(document.blocks).flatMap((block) =>
    block.kind === "table" ? [[block.columns.map((column) => column.header), ...block.rows].map((row) => row.map(seen))] : [],
  );
const texts = (document: PdfDocument) =>
  flatBlocks(document.blocks).flatMap((block) =>
    block.kind === "text" || block.kind === "warning" ? [seen(block.text)] : [],
  );

const TWO_DOSES = {
  exposures: [
    { doseUcCm2: 350, layers: [{ layer: 1, datatype: 0 }] },
    { doseUcCm2: 240, layers: [{ layer: 2, datatype: 0 }] },
  ],
  beamCurrentNa: 5,
};

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = await load();
  cookie = undefined;
  lang = undefined;
  owner = insertPerson("designer", "가나다");
  runner = insertPerson("runner", "라마바");
  stranger = insertPerson("stranger", "사아자");
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a flow's PDF", () => {
  const STEPS: readonly StepRow[] = [
    { type: "chip_prep", params: { chipWidthMm: 20, chipHeightMm: 22, substrateThicknessUm: 525 }, done: true },
    {
      type: "resist_coating",
      params: {
        stages: [
          { resist: { kind: "typed", text: "HMDS" }, rpm: 3000 },
          { resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000, softBakeC: 180 },
        ],
      },
      actual: { resistThicknesses: [{ resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000, thicknessNm: 402 }] },
    },
    {
      type: "ebeam_litho",
      params: {
        ...TWO_DOSES,
        alignment: "aligned",
        alignMarks: { P: { xUm: -9000, yUm: 0 }, Q: { xUm: 9000, yUm: 12.5 } },
      },
      note: "정렬 마크를 먼저 찾을 것",
    },
  ];

  it("comes to its owner under the flow's own name, to be kept by nobody else", async () => {
    signIn(owner);
    const { chipId } = insertFlow(owner, "시험 칩 1/2", STEPS);
    const answer = await get(mod.flowPdf, chipId);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("application/pdf");
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
    expect(fileNameIn(answer.headers.get("content-disposition"))).toBe("시험 칩 1 2_공정 플로우.pdf");
    expect(Buffer.from(await answer.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("is not found for anybody else, for a flow that is not there and for no session at all", async () => {
    const { chipId } = insertFlow(owner, "시험 칩", STEPS);
    expect((await get(mod.flowPdf, chipId)).status).toBe(401);
    signIn(stranger);
    expect((await get(mod.flowPdf, chipId)).status).toBe(404);
    signIn(owner);
    expect((await get(mod.flowPdf, 9999)).status).toBe(404);
    expect((await get(mod.flowPdf, "abc")).status).toBe(400);
  });

  it("opens with what the flow is and lists its steps", () => {
    const { chipId } = insertFlow(owner, "시험 칩", STEPS);
    fixture.db.prepare("INSERT INTO chip_tags (chip_id, tag) VALUES (?, 'ring')").run(chipId);
    const said = flowSaid(owner, chipId);
    expect(facts(said).slice(0, 7)).toEqual([
      "소유자: 가나다",
      "전자빔 공정: 직접 공정",
      expect.stringMatching(/^기판: SiN 300/),
      "칩 크기: 20 × 22 mm",
      "레이아웃: 격자 결합기.gds",
      "태그: ring",
      "진행도: 3개 스텝 중 1개 완료",
    ]);
    expect(tables(said)[0].map((row) => [row[0], row[1], row[3]])).toEqual([
      ["번호", "종류", "완료"],
      ["1", "칩 준비", "완료"],
      ["2", "레지스트 도포", ""],
      ["3", "전자빔리소그래피", ""],
    ]);
  });

  it("gives each step its values with units and its lists as tables", () => {
    const { chipId } = insertFlow(owner, "시험 칩", STEPS);
    const said = flowSaid(owner, chipId);
    expect(facts(said)).toEqual(expect.arrayContaining(["기판 두께: 525 µm", "ZEP520A 5000 rpm: 402 nm"]));
    const [, stages, doses, marks] = tables(said);
    expect(stages.map((row) => row.slice(0, 3))).toEqual([
      ["단계", expect.any(String), expect.stringContaining("(rpm)")],
      ["1", "HMDS · 목록에 없음", "3000"],
      ["2", "ZEP520A · 목록에 없음", "5000"],
    ]);
    expect(doses).toEqual([
      ["도즈 (µC/cm²)", "노광 레이어"],
      ["350", "1/0"],
      ["240", "2/0"],
    ]);
    expect(marks).toEqual([
      ["마크", "X (µm)", "Y (µm)"],
      ["P", "-9000", "0"],
      ["Q", "9000", "12.5"],
    ]);
    expect(texts(said)).toContain("정렬 마크를 먼저 찾을 것");
  });

  it("leaves out what is empty and names what the editor says is still empty", () => {
    const { chipId } = insertFlow(owner, "시험 칩", [{ type: "chip_prep", params: { chipWidthMm: 20 } }]);
    const said = flowSaid(owner, chipId);
    expect(facts(said).some((fact) => fact.startsWith("기판 두께"))).toBe(false);
    expect(texts(said).find((text) => text.startsWith("아직 비어 있는 칸:"))).toContain("기판 두께");
  });

  it("says the slot a step is booked in, and the slot's current over the planned one", () => {
    const { chipId, stepIds } = insertFlow(owner, "시험 칩", STEPS);
    book(stepIds[2], insertSlot());
    const said = facts(flowSaid(owner, chipId));
    expect(said).toEqual(expect.arrayContaining(["예약한 슬롯: e-beam 노광 · 2026-01-05"]));
    expect(said.filter((fact) => fact.endsWith("nA"))).toEqual([expect.stringMatching(/: 2 nA$/)]);
  });

  it("carries the saved Jobs once each, and none where they were left out", () => {
    const { chipId, stepIds } = insertFlow(owner, "시험 칩", [...STEPS, { type: "ebeam_litho", params: TWO_DOSES }]);
    buildBatch(owner, "묶음 하나", { stepId: stepIds[2] }, [stepIds[2], stepIds[3]]);
    buildBatch(owner, "묶음 둘", { stepId: stepIds[2] }, [stepIds[2]]);
    const withJobs = flowSaid(owner, chipId);
    expect(headings(withJobs).filter((text) => text.startsWith("묶음"))).toEqual(["묶음 하나", "묶음 둘"]);
    expect(facts(withJobs)).toContain("저장된 Job: 묶음 하나, 묶음 둘");
    expect(headings(flowSaid(owner, chipId, false)).filter((text) => text.startsWith("묶음"))).toEqual([]);
  });

  it("prints a flow with no step in it", () => {
    const { chipId } = insertFlow(owner, "빈 칩", []);
    expect(texts(flowSaid(owner, chipId))).toEqual(["스텝 없음"]);
  });

  it("is in the reader's language", async () => {
    signIn(owner);
    lang = "en";
    const { chipId } = insertFlow(owner, "chip", STEPS);
    expect(fileNameIn((await get(mod.flowPdf, chipId)).headers.get("content-disposition"))).toBe("chip_process flow.pdf");
    expect(headings(flowSaid(owner, chipId, true, "en"))).toContain("Step parameters");
  });
});

describe("a slot's Job PDF", () => {
  function booked() {
    const slotId = insertSlot();
    const first = insertFlow(owner, "첫째 칩", [{ type: "chip_prep" }, { type: "ebeam_litho", params: TWO_DOSES }]);
    const second = insertFlow(owner, "둘째 칩", [{ type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 300 }] } }]);
    book(first.stepIds[1], slotId);
    book(second.stepIds[0], slotId);
    return { slotId, first: first.stepIds[1], second: second.stepIds[0] };
  }

  it("comes to the slot's 담당자 alone, named for the day and the process", async () => {
    const { slotId, first } = booked();
    buildBatch(runner, "A", { slotId }, [first]);
    signIn(runner);
    const answer = await get(mod.slotPdf, slotId);
    expect(answer.status).toBe(200);
    expect(fileNameIn(answer.headers.get("content-disposition"))).toBe("2026-01-05_e-beam 노광_e-beam Job.pdf");
    for (const other of [owner, stranger]) {
      signIn(other);
      expect((await get(mod.slotPdf, slotId)).status).toBe(404);
    }
  });

  it("is not made for a slot with no Batch", async () => {
    const { slotId } = booked();
    signIn(runner);
    expect((await get(mod.slotPdf, slotId)).status).toBe(404);
  });

  it("holds every Batch of the slot, oldest first, and no other", () => {
    const { slotId, first, second } = booked();
    buildBatch(runner, "나중 이름", { slotId }, [first]);
    buildBatch(runner, "가장 뒤", { slotId }, [second]);
    buildBatch(runner, "다른 연습", {}, []);
    expect(mod.listSlotLoadings(runner, slotId as never).map((loading) => loading.name)).toEqual(["나중 이름", "가장 뒤"]);
    expect(headings(slotSaid(runner, slotId))).toEqual(expect.arrayContaining(["의뢰", "나중 이름", "가장 뒤"]));
    expect(headings(slotSaid(runner, slotId))).not.toContain("다른 연습");
  });

  it("lists who asked for what, and names what no Batch places", () => {
    const { slotId, first } = booked();
    buildBatch(runner, "A", { slotId }, [first]);
    const [left, requests] = tables(slotSaid(runner, slotId));
    expect(requests).toEqual([
      ["의뢰자", "칩", "스텝", "예약 (분)", "도즈와 노광 레이어", "노광 종류"],
      ["가나다", "첫째 칩", "2번째 스텝", "35", "350 µC/cm² · 1/0\n240 µC/cm² · 2/0", "일반 노광"],
      ["가나다", "둘째 칩", "1번째 스텝", "35", "300 µC/cm² · 전체 레이어 (1/0, 2/0)", "일반 노광"],
    ]);
    expect(left).toEqual([
      ["의뢰자", "칩", "스텝", "상태", "내용"],
      ["가나다", "둘째 칩", "1번째 스텝", "빠짐", "스텝 전체"],
    ]);
  });

  it("says that everything is placed where it is", () => {
    const { slotId, first, second } = booked();
    buildBatch(runner, "A", { slotId }, [first, second]);
    expect(texts(slotSaid(runner, slotId))).toContain("의뢰한 노광이 모두 아래 Batch에 놓여 있습니다.");
  });

  it("names whose chip each pattern is on", () => {
    const { slotId, first } = booked();
    buildBatch(runner, "A", { slotId }, [first]);
    const patterns = tables(slotSaid(runner, slotId)).find((table) => table[0].includes("어느 칩의 패턴"));
    expect(patterns?.[1].at(-1)).toBe("가나다 · 첫째 칩 · 2번째 스텝");
  });
});

describe("one Batch's PDF", () => {
  it("comes to its owner under the Batch's name and to nobody else", async () => {
    const { stepIds } = insertFlow(owner, "칩", [{ type: "ebeam_litho", params: TWO_DOSES }]);
    const batchId = buildBatch(owner, "내 묶음", { stepId: stepIds[0] }, [stepIds[0]]);
    signIn(owner);
    const answer = await get(mod.batchPdf, batchId);
    expect(answer.status).toBe(200);
    expect(fileNameIn(answer.headers.get("content-disposition"))).toBe("내 묶음_e-beam Job.pdf");
    signIn(stranger);
    expect((await get(mod.batchPdf, batchId)).status).toBe(404);
  });
});

describe("a value the editor shuts and shows", () => {
  const cells = (document: PdfDocument) => tables(document)[0].map((row) => row[2]);

  it("is the slot's chip size in the head, the list and the step, over what the step stored", () => {
    for (const stored of [{ chipWidthMm: 20, chipHeightMm: 22 }, {}]) {
      const { chipId } = insertFlow(owner, "의뢰 칩", [
        { type: "chip_prep", params: stored },
        { type: "ebeam_litho", params: TWO_DOSES },
      ]);
      commission(chipId, insertSlot("kanc_ebeam_v1"));
      const said = flowSaid(owner, chipId);
      expect(facts(said)).toEqual(
        expect.arrayContaining(["칩 크기: 22 × 22 mm", "칩 가로: 22 mm", "칩 세로: 22 mm"]),
      );
      expect(cells(said)[1]).toContain("22 mm · 22 mm");
      expect(JSON.stringify(said)).not.toMatch(/\b20\u00a0mm/);
    }
  });

  it("is the step's own where no slot has settled one", () => {
    const { chipId } = insertFlow(owner, "의뢰 칩", [
      { type: "chip_prep", params: { chipWidthMm: 20, chipHeightMm: 22 } },
      { type: "ebeam_litho", params: TWO_DOSES },
    ]);
    commission(chipId, null);
    expect(facts(flowSaid(owner, chipId))).toEqual(expect.arrayContaining(["칩 크기: 20 × 22 mm", "칩 가로: 20 mm"]));
  });

  it("is the thickness a listed substrate and a listed film state", () => {
    const { chipId } = insertFlow(owner, "시험 칩", [
      {
        type: "chip_prep",
        params: { substrateThicknessUm: 555 },
        materials: { substrate: insertOption("substrate", "기판 A", { subThicknessUm: 777 }) },
      },
      { type: "cvd", params: { thicknessNm: 222 }, materials: { film: insertOption("film", "박막 A", { fixedThicknessNm: 444 }) } },
    ]);
    const said = flowSaid(owner, chipId);
    expect(cells(said)[1]).toContain("777 µm");
    expect(cells(said)[2]).toContain("444 nm");
    expect(facts(said)).toEqual(expect.arrayContaining(["기판 두께: 777 µm", expect.stringMatching(/: 444 nm$/)]));
    expect(JSON.stringify(said)).not.toMatch(/555|222/);
  });
});

describe("a box the editor hides", () => {
  it("prints nothing of what it used to hold", () => {
    const { chipId } = insertFlow(owner, "시험 칩", [
      { type: "photolitho", params: { peb: "no", pebC: 123, pebS: 456 } },
      {
        type: "metal_deposition",
        params: { kind: "plain" },
        materials: { cleaning_chemistry: { kind: "typed", text: "안 쓰는 용액" } },
      },
      {
        type: "resist_coating",
        params: {
          stages: [
            { resist: insertOption("resist", "보호제 A", { coatClass: "protectant" }), rpm: 3000, thicknessNm: 789 },
            { resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000, thicknessNm: 400 },
          ],
        },
      },
    ]);
    const said = JSON.stringify(flowSaid(owner, chipId));
    expect(said).toContain("400");
    expect(said).not.toMatch(/123|456|789|안 쓰는 용액/);
  });
});

describe("a figure somebody typed", () => {
  it("is printed at the precision it was stored with, and never as nothing", () => {
    const { chipId } = insertFlow(owner, "시험 칩", [
      {
        type: "ebeam_litho",
        params: {
          exposures: [{ doseUcCm2: 240.76543219 }, { doseUcCm2: 0.0000004 }],
          beamCurrentNa: 5.12345678,
          alignment: "aligned",
          alignMarks: { P: { xUm: -0.00000005, yUm: 0 }, Q: { xUm: 9000, yUm: 12.5 } },
        },
      },
      { type: "custom", params: { quantities: [{ name: "누설", value: 0.0000003, unit: "A" }] } },
    ]);
    const said = flowSaid(owner, chipId);
    const words = seen(JSON.stringify(said));
    for (const text of ["240.76543219", "0.0000004", "5.12345678 nA", "-0.00000005", "0.0000003 A"]) {
      expect(words).toContain(text);
    }
    expect(words).not.toMatch(/\de-\d/);
  });
});

describe("a slot's Batch after its requests moved", () => {
  const checks = (document: PdfDocument) => tables(document).find((table) => table[0].includes("상태"))?.slice(1) ?? [];

  it("reads the layers by the slot's own rules, off the file as it is now", () => {
    for (const [rules, layers] of [
      [null, "전체 레이어 (1/0, 99/0)"],
      ["kanc_ebeam_v1", "전체 레이어 (1/0)"],
    ] as const) {
      const { chipId, stepIds } = insertFlow(owner, "시험 칩", [{ type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 300 }] } }]);
      const slotId = insertSlot(rules);
      book(stepIds[0], slotId);
      buildBatch(runner, "A", { slotId }, [stepIds[0]]);
      fixture.db
        .prepare("UPDATE layouts SET layers_json = ? WHERE id = (SELECT layout_id FROM chips WHERE id = ?)")
        .run(LAYERS.replace('"layer":2', '"layer":99'), chipId);
      expect(tables(slotSaid(runner, slotId)).flat(2)).toEqual(
        expect.arrayContaining([`300 µC/cm² · ${layers}`, layers]),
      );
    }
  });

  it("says a deferred one is no longer this slot's, and names it only while this reader may", () => {
    const { stepIds } = insertFlow(owner, "옮긴 칩", [{ type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 300 }] } }]);
    const [from, to] = [insertSlot(), insertSlot()];
    book(stepIds[0], from);
    buildBatch(runner, "A", { slotId: from }, [stepIds[0]]);
    expect(checks(slotSaid(runner, from))).toEqual([]);
    fixture.db.prepare("UPDATE bookings SET slot_id = ?").run(to);
    expect(checks(slotSaid(runner, from))).toEqual([
      ["가나다", "옮긴 칩", "1번째 스텝", "이 슬롯의 의뢰 아님", "A · Job1 · 패턴 a"],
    ]);
    expect(tables(slotSaid(runner, from)).flat(2)).toContain("지금 이 슬롯의 의뢰가 아닙니다");
    fixture.db.prepare("DELETE FROM bookings").run();
    const cancelled = slotSaid(runner, from);
    expect(checks(cancelled)).toEqual([["확인할 수 없는 패턴", "A · Job1: 1개"]]);
    expect(JSON.stringify(cancelled)).not.toContain("옮긴 칩");
  });

  it("tells two requests of one name apart by whose they are, and two files by their endings", () => {
    const slotId = insertSlot();
    for (const [person, file] of [
      [owner, "fits.gds"],
      [stranger, "fits.oas"],
    ] as const) {
      const { chipId, stepIds } = insertFlow(person, "Twin", [{ type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 300 }] } }]);
      fixture.db
        .prepare("UPDATE layouts SET original_filename = ? WHERE id = (SELECT layout_id FROM chips WHERE id = ?)")
        .run(file, chipId);
      fixture.db
        .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 35)")
        .run(stepIds[0], slotId, person.userId);
      expect(facts(flowSaid(person, chipId))).toContain(`레이아웃: ${file}`);
      if (person === owner) buildBatch(runner, "A", { slotId }, []);
      else buildBatch(runner, "B", { slotId }, stepIds);
    }
    const said = slotSaid(runner, slotId);
    expect(checks(said).map((row) => row.slice(0, 2))).toEqual([["가나다", "Twin"]]);
    expect(tables(said).flat(2)).toContain("fits.oas");
  });

  it("prints a placement too far out to draw", async () => {
    const { stepIds } = insertFlow(owner, "칩", [{ type: "ebeam_litho", params: TWO_DOSES }]);
    const batchId = buildBatch(owner, "먼 배치", { stepId: stepIds[0] }, [stepIds[0]]);
    fixture.db.prepare("UPDATE loading_placements SET center_x_um = 1e25").run();
    signIn(owner);
    expect((await get(mod.batchPdf, batchId)).status).toBe(200);
  });
});

describe("who may ask for a slot's Jobs", () => {
  it("is asked by the Batches' own list", () => {
    const slotId = insertSlot();
    buildBatch(runner, "A", { slotId }, []);
    expect(mod.listSlotLoadings(runner, slotId as never)).toHaveLength(1);
    expect(() => mod.listSlotLoadings(owner, slotId as never)).toThrow("not_found");
  });

  it("is asked by the document too, before it reads any Batch", async () => {
    const slotId = insertSlot();
    const jobs = await import("../ebeam-jobs");
    const list = vi.spyOn(jobs, "listSlotLoadings").mockReturnValue([]);
    try {
      expect(() => slotSaid(owner, slotId)).toThrow("not_found");
      expect(list).not.toHaveBeenCalled();
    } finally {
      list.mockRestore();
    }
  });
});
