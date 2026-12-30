import { describe, expect, it } from "vitest";
import { TWO_MARKERS } from "../testing/marker-fixtures";
import { batchBlocks, type BatchSheet } from "./batch-model";
import { flatBlocks, type DocBlock, type Fact } from "./doc-model";
import { job, layerAcross, loadingOf, placed, seatedChip, SQUARE, stepPattern, WIDENED } from "./loading-fixture";
import { voiceIn } from "./voice";

/** What the page a Batch is typed in from says, in the order it is typed. Every name and figure is made up. */

const seen = (text: string) => text.replaceAll("\u00a0", " ");
const sheet = (loading: BatchSheet["loading"], over: Partial<BatchSheet> = {}): BatchSheet => ({
  loading,
  owners: new Map([[11, { displayName: "가나다", displayNameEn: "Ga Nada" }]]),
  slot: null,
  ...over,
});
const blocksOf = (one: BatchSheet, lang: "ko" | "en" = "ko") => flatBlocks(batchBlocks(one, voiceIn(lang)));

/** The table under a heading, as rows of text. */
function tableUnder(blocks: readonly DocBlock[], heading: string, from = 0): readonly (readonly string[])[] {
  const at = blocks.findIndex((block, index) => index >= from && block.kind === "heading" && block.text === heading);
  const table = blocks.slice(at).find((block) => block.kind === "table");
  return table?.kind === "table"
    ? [table.columns.map((column) => column.header), ...table.rows].map((row) => row.map(seen))
    : [];
}
const facts = (blocks: readonly DocBlock[]): readonly Fact[] =>
  blocks.flatMap((block) => (block.kind === "facts" ? block.facts : [])).map((fact) => ({ ...fact, value: seen(fact.value) }));
const warnings = (blocks: readonly DocBlock[]) =>
  blocks.flatMap((block) => (block.kind === "warning" ? [seen(block.text)] : []));

const a = stepPattern("a", 11, {
  chipName: "시험칩",
  region: { xminUm: -1500.5, yminUm: -200, xmaxUm: 1500, ymaxUm: 200 },
});
const chipMarks = { ...TWO_MARKERS, armUm: 60, widthUm: 5, p: { xUm: -700, yUm: 0 }, q: { xUm: 700, yUm: 12.5 } };

describe("the pages of one Batch", () => {
  const loading = loadingOf({
    patterns: [a],
    chips: [seatedChip("시험칩", "B", { widthUm: 20_500, centerXUm: -11_250 })],
    jobs: [job("Job1", "B", [placed(a, -11_250.5, 3_000, chipMarks), placed(a, -500, 0)], { scanStep: 12 })],
  });
  const blocks = blocksOf(
    sheet(loading, { slot: { process: "e-beam 노광", onDate: "2026-01-05", currentNa: 5, requirementSet: null, requestedSteps: new Set([11]) } }),
  );

  it("go from the cassette to the chips and patterns, then each window with its Jobs", () => {
    expect(blocks.flatMap((block) => (block.kind === "heading" ? [seen(block.text)] : []))).toEqual([
      "Batch1",
      "칩",
      "패턴 목록",
      "Window B · 50 × 18 mm",
      "Job1",
      "정렬 마커",
      "패턴 배치",
    ]);
    expect(blocks.filter((block) => block.kind === "figure")).toHaveLength(1);
  });

  it("say the cassette, the slot and the slot's current", () => {
    expect(facts(blocks).slice(0, 3)).toEqual([
      { label: "카세트", value: "piece2" },
      { label: "공정 슬롯", value: "e-beam 노광 · 2026-01-05" },
      { label: "슬롯 빔 전류", value: "5 nA" },
    ]);
  });

  it("give a chip in millimetres, as the screen does", () => {
    expect(tableUnder(blocks, "칩")).toEqual([
      ["이름", "Window", "가로(mm)", "중심 X (mm)", "기판 두께 (µm)"],
      ["시험칩", "B", "20.5", "-11.25", "525"],
    ]);
  });

  it("give a pattern its region's size and centre and whose step it is", () => {
    expect(tableUnder(blocks, "패턴 목록")).toEqual([
      ["글자", "파일 이름", "노광 레이어", "영역 크기 (µm)", "영역 중심 (µm)", "어느 칩의 패턴"],
      ["a", "coupler_a.gds", "전체 레이어 (1/0, 2/0)", "3000.5 × 400", "(-0.25, 0)", "가나다 · 시험칩 · 3번째 스텝"],
    ]);
  });

  it("give a Job its settings with a unit on each and the machine's floor", () => {
    expect(facts(blocks).slice(3)).toEqual([
      { label: "Window", value: "B" },
      { label: "전류", value: "5 nA" },
      { label: "도즈", value: "350 µC/cm²" },
      { label: "scan step", value: "12 (최소 8)" },
      { label: "마커 길이", value: "1500 µm" },
      { label: "마커 폭", value: "5 µm" },
    ]);
  });

  it("give the markers and the placements their coordinates unrounded", () => {
    expect(tableUnder(blocks, "정렬 마커")).toEqual([
      ["마커", "X (µm)", "Y (µm)"],
      ["P", "-9000", "6000"],
      ["Q", "9000", "6000"],
    ]);
    expect(tableUnder(blocks, "패턴 배치")).toEqual([
      ["글자", "중심 X (µm)", "중심 Y (µm)", "칩 마크 (배치 중심 기준, µm)"],
      ["a", "-11250.5", "3000", "P (-700, 0) · Q (700, 12.5) · 길이 60 · 폭 5"],
      ["a", "-500", "0", ""],
    ]);
  });

  it("speak the reader's language", () => {
    const english = blocksOf(sheet(loading), "en");
    expect(tableUnder(english, "Patterns")[1][5]).toBe("Ga Nada · 시험칩 · step 3");
  });
});

describe("what the builder warns of", () => {
  it("is said on the page too", () => {
    const gone = { ...placed(a, 0, 0), pattern: null, letter: null };
    const loading = loadingOf({
      patterns: [a],
      chips: [seatedChip("가", "B"), seatedChip("나", "B", { thicknessUm: 725 })],
      jobs: [job("Job1", "B", [gone], { scanStep: 8, minScanStep: 12 })],
    });
    const blocks = blocksOf(sheet(loading));
    expect(warnings(blocks)).toEqual([
      "사라진 패턴 1개가 배치에 남아 있습니다. 해당 배치를 지우거나 다른 패턴으로 다시 놓아주세요.",
      "Window B에 기판 두께가 다른 칩이 함께 있습니다(525 µm, 725 µm). 한 윈도우에 같이 고정할 수 없으니 칩을 다른 윈도우로 옮겨 주세요.",
      "장비 스펙상 이 current/dose 조건에서 scan step은 최소 12 이상이어야 합니다.",
    ]);
    expect(tableUnder(blocks, "패턴 배치")[1][0]).toBe("(사라진 패턴)");
  });

  it("tells a pattern this reader may not name from one that is gone", () => {
    const loading = loadingOf({ patterns: [], jobs: [job("Job1", "B", [{ ...placed(a, 5, 5), letter: null }])] });
    const blocks = blocksOf(sheet(loading));
    expect(tableUnder(blocks, "패턴 배치")[1]).toEqual(["(지금 확인할 수 없는 패턴)", "5", "5"]);
    expect(warnings(blocks)[0]).toContain("지금 확인할 수 없는 패턴의 배치: 1개");
  });
});

describe("a placing off the window or off every chip", () => {
  const loading = loadingOf({
    patterns: [a],
    chips: [seatedChip("시험칩", "B")],
    jobs: [job("Job1", "B", [placed(a, 42_000, 0), placed(a, 20_000, 0), placed(a, 10_500, 0)])],
  });

  it("is warned of and marked in its own row, and one hanging over an edge is not", () => {
    const blocks = blocksOf(sheet(loading));
    expect(warnings(blocks)).toEqual(
      expect.arrayContaining([
        "window 밖에 놓인 패턴이 있습니다: Job1 a. 노광하기 전에 확인해 주세요.",
        "칩 밖에 놓인 패턴이 있습니다: Job1 a. 노광하기 전에 확인해 주세요.",
      ]),
    );
    const rows = tableUnder(blocks, "패턴 배치");
    expect(rows.slice(1).map((row) => row.at(-1))).toEqual(["window 밖", "칩 밖", ""]);
  });
});

describe("a placing whose layers miss and whose region does not", () => {
  const chip = seatedChip("시험칩", "B", { widthUm: 22_000 });
  const offOf = (over: Parameters<typeof stepPattern>[2], ...at: readonly (readonly [number, number])[]) => {
    const pattern = stepPattern("a", 11, over);
    const jobs = [job("Job1", "B", at.map(([x, y]) => placed(pattern, x, y)))];
    const blocks = blocksOf(sheet(loadingOf({ patterns: [pattern], chips: [chip], jobs })));
    const [header, ...rows] = tableUnder(blocks, "패턴 배치");
    // A column with nothing in it is not printed.
    const state = header.indexOf("상태");
    return {
      warned: warnings(blocks).filter((text) => text.includes("밖에 놓인")),
      rows: rows.map((row) => (state === -1 ? "" : row[state])),
    };
  };
  const warning = (where: string, placings: string) => `${where} 밖에 놓인 패턴이 있습니다: ${placings}. 노광하기 전에 확인해 주세요.`;
  const apart = [layerAcross(1, [-9_000, -7_000], [-500, 500]), layerAcross(2, [7_000, 9_000], [-500, 500])];

  it("is warned of where only the empty margin touches, off the window or off the chip", () => {
    expect(offOf({ layoutLayers: [SQUARE], region: WIDENED }, [0, 17_000], [20_000, 0], [0, 0])).toEqual({
      warned: [warning("window", "Job1 a"), warning("칩", "Job1 a")],
      rows: ["window 밖", "칩 밖", ""],
    });
  });

  it("names the layer where the others the Job writes land, and says nothing of one it does not write", () => {
    expect(offOf({ layoutLayers: apart }, [10_000, 0])).toEqual({
      warned: [warning("칩", "Job1 a (2/0)")],
      rows: ["칩 밖 (2/0)"],
    });
    const onlyFirst = { layoutLayers: apart, exposedLayers: [{ layer: 1, datatype: 0 }], region: WIDENED };
    expect(offOf(onlyFirst, [10_000, 0])).toEqual({ warned: [], rows: [""] });
  });

  it("goes by every layer of the file where none it names is there, and only where they all miss", () => {
    const gone = { layoutLayers: apart, exposedLayers: [{ layer: 7, datatype: 0 }], region: WIDENED };
    expect(offOf(gone, [10_000, 0]).warned).toEqual([]);
    expect(offOf(gone, [36_000, 0]).warned).toEqual([warning("window", "Job1 a")]);
  });
});

describe("an empty Batch", () => {
  it("says so instead of printing empty tables", () => {
    const blocks = blocksOf(sheet(loadingOf({})));
    expect(blocks.filter((block) => block.kind === "table" || block.kind === "figure")).toEqual([]);
    expect(blocks.flatMap((block) => (block.kind === "text" ? [block.text] : []))).toEqual([
      "칩이 없습니다.",
      "불러온 패턴이 없습니다.",
      "Job이 없습니다.",
    ]);
  });
});

describe("a figure on the page", () => {
  const one = stepPattern("a", 11, { region: { xminUm: 0.1, yminUm: -0.0000004, xmaxUm: 0.4, ymaxUm: 0.7 } });
  const loading = loadingOf({
    patterns: [one],
    chips: [seatedChip("칩", "B", { widthUm: 12_345.678, centerXUm: -0.0005 })],
    jobs: [
      job("Job1", "B", [placed(one, 0.123456789, -0.0000004)], { currentNa: 5.12345678, doseUcCm2: 240.76543219 }),
      job("Job2", "B", [placed(one, 0, 0)], { currentNa: 0.0000004, doseUcCm2: 0.0000004 }),
    ],
  });
  const blocks = blocksOf(sheet(loading));

  it("is the one that was stored, to its last digit and never as nothing", () => {
    const said = facts(blocks).map((fact) => fact.value);
    expect(said).toEqual(expect.arrayContaining(["5.12345678 nA", "240.76543219 µC/cm²", "0.0000004 nA", "0.0000004 µC/cm²"]));
    expect(tableUnder(blocks, "패턴 배치")[1]).toEqual(["a", "0.123456789", "-0.0000004"]);
  });

  it("is moved into millimetres digit by digit", () => {
    expect(tableUnder(blocks, "칩")[1].slice(2, 4)).toEqual(["12.345678", "-0.0000005"]);
  });

  it("has no binary fraction's tail where the page works it out", () => {
    expect(tableUnder(blocks, "패턴 목록")[1].slice(3, 5)).toEqual(["0.3 × 0.7000004", "(0.25, 0.3499998)"]);
  });
});
