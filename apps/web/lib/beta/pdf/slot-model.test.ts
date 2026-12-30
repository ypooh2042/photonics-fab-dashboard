import { describe, expect, it } from "vitest";
import { flatBlocks, type PdfDocument } from "./doc-model";
import { BODY_HEIGHT, pagesOf, PAGE } from "./layout";
import { job, layer, layerAcross, loadingOf, placed, seatedChip, SQUARE, stepPattern, WIDENED } from "./loading-fixture";
import type { PageOp } from "./page-ops";
import { openDocument } from "./pdf-fonts";
import { batchDocument, slotDocument, type SlotRequest, type SlotSheet } from "./slot-model";
import { voiceIn } from "./voice";

/**
 * What a slot's paper says of its requests, read as the person holding it reads
 * it: the first page, top down. Every name and figure is made up.
 */

const { faces } = openDocument("slot");
const seen = (text: string) => text.replaceAll("\u00a0", " ");
const WAVEGUIDES = { layer: 1, datatype: 0 };
const GRATINGS = { layer: 2, datatype: 0 };
const MARKERS = { layer: 99, datatype: 0 };
const ALL_PLACED = "의뢰한 노광이 모두 아래 Batch에 놓여 있습니다.";

const request = (over: Partial<SlotRequest>): SlotRequest => ({
  stepId: 11,
  chipName: "시험칩",
  position: 3,
  requester: { displayName: "가나다", displayNameEn: null },
  reservedMinutes: 20,
  kind: "plain",
  layoutLayers: [layer(1, 100), layer(2, 100)],
  groups: [{ doseUcCm2: 350, layers: null }],
  ...over,
});

const sheetOf = (over: Partial<SlotSheet>): SlotSheet => ({
  process: "e-beam 노광",
  onDate: "2026-01-05",
  currentNa: 5,
  requirementSet: null,
  loadingCount: null,
  requests: [],
  requestedSteps: new Set((over.requests ?? []).map((one) => one.stepId)),
  loadings: [],
  owners: new Map([
    [11, { displayName: "가나다", displayNameEn: null }],
    [12, { displayName: "라마바", displayNameEn: null }],
  ]),
  ...over,
});

const said = (sheet: Partial<SlotSheet>) => slotDocument(sheetOf(sheet), voiceIn("ko"));
const textsOf = (document: PdfDocument) =>
  flatBlocks(document.blocks).flatMap((block) =>
    block.kind === "text" || block.kind === "warning" ? [seen(block.text)] : [],
  );
const tablesOf = (document: PdfDocument) =>
  flatBlocks(document.blocks).flatMap((block) =>
    block.kind === "table" ? [[block.columns.map((column) => column.header), ...block.rows].map((row) => row.map(seen))] : [],
  );
const checksOf = (document: PdfDocument) => tablesOf(document).find((table) => table[0].includes("상태"))?.slice(1) ?? [];
/** The state and what it is about, without whose it is. */
const verdicts = (document: PdfDocument) => checksOf(document).map((row) => row.slice(-2));

const a = stepPattern("a", 11, { layoutLayers: [layer(1, 100), layer(2, 100)] });
const waveguides = { ...a, exposedLayers: [WAVEGUIDES] };
const at = (dose: number, name = "Job1", places = 1) =>
  job(name, "B", Array.from({ length: places }, (_, index) => placed(a, index * 1000, 0)), { doseUcCm2: dose });
const doses = (...asked: readonly number[]) => asked.map((doseUcCm2) => ({ doseUcCm2, layers: [WAVEGUIDES] }));

describe("a placing off the window or off every chip", () => {
  const chip = seatedChip("시험칩", "B");
  const one = (x: number, more: ReturnType<typeof placed>[] = []) =>
    said({
      requests: [request({ groups: doses(240) })],
      loadings: [
        loadingOf({ patterns: [waveguides], chips: [chip], jobs: [job("Job1", "B", [placed(a, x, 0), ...more], { doseUcCm2: 240 })] }),
      ],
    });

  it("is a thing to check on the first page, with the reason, and never everything placed", () => {
    for (const [x, reason] of [
      [42_000, "패턴이 window 밖에 놓임"],
      [20_000, "패턴이 칩 밖에 놓임"],
    ] as const) {
      const document = one(x);
      expect(verdicts(document)).toEqual([["확인 필요", `240 µC/cm² · 1/0\n${reason}`]]);
      expect(textsOf(document)).not.toContain(ALL_PLACED);
    }
  });

  it("is said in its Batch alone where the request is placed elsewhere", () => {
    const document = one(42_000, [placed(a, 0, 0)]);
    expect(tablesOf(document).filter((table) => table[0].includes("상태") && table[0].includes("의뢰자"))).toEqual([]);
    expect(textsOf(document)).toContain(ALL_PLACED);
    expect(textsOf(document)).toContain("window 밖에 놓인 패턴이 있습니다: Job1 a. 노광하기 전에 확인해 주세요.");
  });
});

describe("the first page and the Batch under it, of one placing", () => {
  const chip = seatedChip("시험칩", "B", { widthUm: 22_000 });
  const apart = [layerAcross(1, [-9_000, -7_000], [-500, 500]), layerAcross(2, [7_000, 9_000], [-500, 500])];
  const wide = { layoutLayers: [SQUARE], region: WIDENED };
  const REASONS = [
    ["패턴이 window 밖에 놓임", "window 밖에 놓인 패턴이 있습니다", "window 밖"],
    ["패턴이 칩 밖에 놓임", "칩 밖에 놓인 패턴이 있습니다", "칩 밖"],
  ] as const;

  it("say the same of it, whatever it loads and wherever it is", () => {
    const placings: readonly (readonly [Parameters<typeof stepPattern>[2], number, number, readonly string[]])[] = [
      [wide, 0, 0, []],
      [wide, 0, 17_000, ["window 밖"]],
      [wide, 20_000, 0, ["칩 밖"]],
      [wide, 18_000, 0, []],
      [{ layoutLayers: [SQUARE] }, 0, 17_000, ["window 밖"]],
      [{ layoutLayers: [], region: WIDENED }, 0, 18_000, ["window 밖"]],
      [{ layoutLayers: apart }, 0, 0, []],
      [{ layoutLayers: apart }, 10_000, 0, ["칩 밖"]],
      [{ layoutLayers: apart }, 20_100, 0, ["window 밖", "칩 밖"]],
    ];
    for (const [over, x, y, expected] of placings) {
      const pattern = stepPattern("a", 11, over);
      const document = said({
        requests: [request({ layoutLayers: pattern.layoutLayers })],
        loadings: [loadingOf({ patterns: [pattern], chips: [chip], jobs: [job("Job1", "B", [placed(pattern, x, y)])] })],
      });
      const first = checksOf(document).map((row) => row.at(-1) ?? "").join("\n");
      const row = tablesOf(document).at(-1)?.at(-1)?.at(-1) ?? "";
      for (const [asked, warned, marked] of REASONS) {
        const at = `${pattern.layoutLayers.length} ${x}, ${y} ${marked}`;
        const is = expected.includes(marked);
        expect(first.includes(asked), at).toBe(is);
        expect(textsOf(document).some((text) => text.startsWith(warned)), at).toBe(is);
        expect(row.includes(marked), at).toBe(is);
      }
    }
  });
});

describe("one layer asked for more than once", () => {
  const answered = (asked: readonly number[], jobs: ReturnType<typeof at>[]) =>
    said({ requests: [request({ groups: doses(...asked) })], loadings: [loadingOf({ patterns: [waveguides], jobs })] });

  it("counts two requests at one dose as two, so one Job leaves the second missing", () => {
    const document = answered([240, 240], [at(240)]);
    expect(verdicts(document)).toEqual([["빠짐", "240 µC/cm² · 1/0"]]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
  });

  it("is placed where two Jobs write it at that dose", () => {
    const document = answered([240, 240], [at(240), at(240, "Job2")]);
    expect(checksOf(document)).toEqual([]);
    expect(textsOf(document)).toContain(ALL_PLACED);
  });

  it("does not know whose the second placing in one Job is", () => {
    const document = answered([240, 240], [at(240, "Job1", 2)]);
    expect(verdicts(document)).toEqual([["확인 필요", expect.stringContaining("240 µC/cm² · 1/0")]]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
  });

  it("does not know which request a Job at a dose nobody asked twice for answers", () => {
    const document = answered([260, 270], [at(260), at(260, "Job2")]);
    expect(verdicts(document)).toEqual([["확인 필요", expect.stringContaining("270 µC/cm² · 1/0")]]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
  });

  it("takes an array of one placing for one request", () => {
    expect(textsOf(answered([240], [at(240, "Job1", 9)]))).toContain(ALL_PLACED);
  });
});

describe("which layers an exposure writes", () => {
  const file = [layer(1, 100), layer(99, 100)];
  const whole = stepPattern("a", 11, { layoutLayers: file });
  const placing = (pattern: typeof whole) =>
    loadingOf({ patterns: [pattern], jobs: [job("Job1", "B", [placed(pattern, 0, 0)])] });

  it("counts the marker layer where the slot has no rules, as the booking's minutes do", () => {
    const requests = [request({ layoutLayers: file })];
    const some = said({ requests, loadings: [placing({ ...whole, exposedLayers: [WAVEGUIDES] })] });
    expect(verdicts(some)).toEqual([["빠짐", "350 µC/cm² · 99/0"]]);
    expect(textsOf(said({ requests, loadings: [placing(whole)] }))).toContain(ALL_PLACED);
  });

  it("leaves it out where the slot's rules do", () => {
    const requests = [request({ layoutLayers: file })];
    const document = said({
      requests,
      requirementSet: "kanc_ebeam_v1",
      loadings: [placing({ ...whole, exposedLayers: [WAVEGUIDES] })],
    });
    expect(textsOf(document)).toContain(ALL_PLACED);
  });

  it("says which layers `every layer` is, in the slot's rules", () => {
    const cells = (over: Partial<SlotSheet>) =>
      tablesOf(said({ requests: [request({ layoutLayers: file })], loadings: [placing(whole)], ...over }))
        .flat(2)
        .filter((cell) => cell.includes("전체 레이어"));
    expect(cells({})).toEqual(["350 µC/cm² · 전체 레이어 (1/0, 99/0)", "전체 레이어 (1/0, 99/0)"]);
    expect(cells({ requirementSet: "kanc_ebeam_v1" })).toEqual([
      "350 µC/cm² · 전체 레이어 (1/0)",
      "전체 레이어 (1/0)",
    ]);
  });

  it("warns of a requested layer the file does not hold, and never counts it as placed", () => {
    const gone = [{ doseUcCm2: 350, layers: [WAVEGUIDES, GRATINGS] }];
    const requests = [request({ layoutLayers: [layer(1, 100)], groups: gone })];
    const only = stepPattern("a", 11, { layoutLayers: [layer(1, 100)], exposedLayers: [WAVEGUIDES] });
    const document = said({ requests, loadings: [placing(only)] });
    expect(verdicts(document)).toEqual([["파일에 없는 레이어", "350 µC/cm² · 2/0"]]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
  });

  it("warns of it on the pattern that names it too, on the first page and in its Batch", () => {
    const requests = [request({ layoutLayers: [layer(1, 100)], groups: [{ doseUcCm2: 350, layers: [MARKERS] }] })];
    const ghost = stepPattern("a", 11, { layoutLayers: [layer(1, 100)], exposedLayers: [MARKERS] });
    const document = said({ requests, loadings: [placing(ghost)] });
    expect(verdicts(document)).toEqual([
      ["파일에 없는 레이어", "350 µC/cm² · 99/0"],
      ["파일에 없는 레이어", "Batch1 · 패턴 a · 99/0"],
    ]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
    const batch = textsOf({ ...document, blocks: document.blocks.slice(document.blocks.findIndex((one) => one.kind === "pageBreak")) });
    expect(batch.some((text) => text.includes("99/0") && text.includes("파일에 없"))).toBe(true);
  });

  it("is not sure of a file whose layers were never measured", () => {
    const blind = stepPattern("a", 11, { layoutLayers: [] });
    const document = said({ requests: [request({ layoutLayers: [] })], loadings: [placing(blind)] });
    expect(verdicts(document).map(([state]) => state)).toEqual(["확인 필요"]);
    expect(textsOf(document)).not.toContain(ALL_PLACED);
  });

  it("is not sure of a layer that reaches past the region the pattern loads", () => {
    const cut = { ...whole, exposedLayers: [WAVEGUIDES], region: { xminUm: -50, yminUm: -50, xmaxUm: 50, ymaxUm: 50 } };
    const document = said({
      requests: [request({ layoutLayers: file, groups: doses(350) })],
      loadings: [placing(cut)],
    });
    expect(verdicts(document).map(([state]) => state)).toEqual(["확인 필요"]);
  });
});

describe("what is in a Batch and is not a request of the slot", () => {
  const moved = stepPattern("a", 12, { chipName: "옮긴칩" });
  const loading = loadingOf({ patterns: [moved], jobs: [job("Job1", "B", [placed(moved, 0, 0)])] });

  it("is said beside the placing and on the first page", () => {
    const document = said({ loadings: [loading] });
    expect(checksOf(document)).toEqual([["라마바", "옮긴칩", "3번째 스텝", "이 슬롯의 의뢰 아님", "Batch1 · Job1 · 패턴 a"]]);
    const placements = tablesOf(document).find((table) => table[0].includes("중심 Y (µm)"));
    expect(placements?.[1]).toContain("지금 이 슬롯의 의뢰가 아닙니다");
  });

  it("is not said of a placing that is one", () => {
    const document = said({ requests: [request({ stepId: 12 })], loadings: [loading] });
    expect(tablesOf(document).flat(2)).not.toContain("지금 이 슬롯의 의뢰가 아닙니다");
  });

  it("stays without a name where this reader may not read it", () => {
    const hidden = loadingOf({ patterns: [], jobs: [job("Job1", "B", [{ ...placed(moved, 5, 5), letter: null }])] });
    const document = said({ loadings: [hidden] });
    expect(verdicts(document)).toEqual([["확인할 수 없는 패턴", "Batch1 · Job1: 1개"]]);
    expect(JSON.stringify(document)).not.toMatch(/옮긴칩|라마바|다른 사람의/);
    expect(tablesOf(document).flat(2)).toContain("(지금 확인할 수 없는 패턴)");
  });
});

describe("the first page", () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      request({ stepId: 100 + index, chipName: `칩${index + 1}`, groups: doses(11, 12, 13, 14, 15, 16, 17, 18) }),
    );
  type TextOp = Extract<PageOp, { kind: "text" }>;
  const firstPage = (document: PdfDocument) =>
    pagesOf(document, faces)[0]
      .filter((op): op is TextOp => op.kind === "text")
      .map((op) => ({ ...op, text: seen(op.text) }));

  it("puts what is wrong above the requests, with whose it is", () => {
    const document = said({ requests: [request({})], loadings: [loadingOf({})] });
    const kinds = document.blocks.map((block) => block.kind);
    const requestsAt = document.blocks.findIndex((block) => block.kind === "heading");
    expect(kinds.indexOf("warning")).toBe(1);
    expect(kinds.indexOf("table")).toBeLessThan(requestsAt);
    expect(checksOf(document)).toEqual([["가나다", "시험칩", "3번째 스텝", "빠짐", "스텝 전체"]]);
  });

  it("counts every one of them, whatever the length of the requests", () => {
    const document = said({ requests: many(6), loadings: [loadingOf({})] });
    const page = firstPage(document);
    expect(page.map((op) => op.text).join(" ")).toMatch(/6건/);
    for (let index = 1; index <= 6; index += 1) expect(page.map((op) => op.text)).toContain(`칩${index}`);
    expect(page.map((op) => op.text).join(" ")).not.toContain("이어집니다");
  });

  it("says that the list goes on where it does not fit", () => {
    const page = firstPage(said({ requests: many(90), loadings: [loadingOf({})] }));
    const words = page.map((op) => op.text).join(" ");
    expect(words).toMatch(/90건/);
    expect(words).toContain("다음 쪽으로 이어집니다");
    expect(Math.max(...page.map((op) => op.y + op.size))).toBeLessThanOrEqual(PAGE.top + BODY_HEIGHT);
  });
});

describe("one Batch by itself", () => {
  it("reads its layers by the slot it was built for, and by the builder's own rule without one", () => {
    const pattern = stepPattern("a", 11, { layoutLayers: [layer(1, 100), layer(99, 100)] });
    const loading = loadingOf({ patterns: [pattern] });
    const slot = { process: "e-beam", onDate: "2026-01-05", currentNa: 5, requirementSet: null, requestedSteps: new Set([11]) };
    const layersIn = (sheet: Parameters<typeof batchDocument>[0]) =>
      tablesOf(batchDocument(sheet, voiceIn("ko"))).flat(2).find((cell) => cell.startsWith("전체 레이어"));
    expect(layersIn({ loading, owners: new Map(), slot })).toBe("전체 레이어 (1/0, 99/0)");
    expect(layersIn({ loading, owners: new Map(), slot: null })).toBe("전체 레이어 (1/0)");
  });
});
