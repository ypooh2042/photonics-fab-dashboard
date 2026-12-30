import { describe, expect, it } from "vitest";
import { requireWindow } from "../cassette";
import { windowFigure } from "./window-figure";
import { batchBlocks } from "./batch-model";
import { job, loadingOf, placed, seatedChip, stepPattern } from "./loading-fixture";
import { voiceIn } from "./voice";
import type { DocBlock, PdfDocument } from "./doc-model";
import { BODY_HEIGHT, BODY_WIDTH, footerOps, PAGE, pagesOf } from "./layout";
import type { PageOp } from "./page-ops";
import { openDocument } from "./pdf-fonts";
import { renderPdf } from "./render";

/**
 * What a page may never do, read off the pages themselves and not off a file.
 * Every figure here is made up.
 */

const { faces } = openDocument("layout");
const documentOf = (blocks: readonly DocBlock[]): PdfDocument => ({ name: "문서", blocks });
const pages = (blocks: readonly DocBlock[]) => pagesOf(documentOf(blocks), faces);

type TextOp = Extract<PageOp, { kind: "text" }>;
const textsOf = (page: readonly PageOp[]) => page.filter((op): op is TextOp => op.kind === "text");
const said = (page: readonly PageOp[]) => textsOf(page).map((op) => op.text);

/** A table long enough to need three pages, every row two lines tall. */
const LONG_TABLE: DocBlock = {
  kind: "table",
  columns: [{ header: "글자" }, { header: "파일 이름" }, { header: "중심 X(µm)", align: "end" }],
  rows: Array.from({ length: 90 }, (_, at) => [`R${at}`, `위 줄${at}\n아래 줄${at}`, String(at)]),
};

describe("a table over several pages", () => {
  const spread = pages([{ kind: "heading", level: 3, text: "패턴" }, LONG_TABLE]);

  it("prints its header again at the top of each", () => {
    expect(spread.length).toBeGreaterThan(2);
    for (const page of spread) expect(said(page)).toContain("파일 이름");
    for (const page of spread.slice(1)) expect(said(page)[0]).toBe("글자");
  });

  it("never prints half a row", () => {
    for (let at = 0; at < 90; at += 1) {
      const holding = spread.filter((page) =>
        [`R${at}`, `위 줄${at}`, `아래 줄${at}`].some((text) => said(page).includes(text)),
      );
      expect(holding).toHaveLength(1);
    }
  });

  it("does not print its header once more after its last row", () => {
    const after = pages([LONG_TABLE, { kind: "pageBreak" }, { kind: "text", text: "뒤" }]);
    expect(said(after[after.length - 1])).toEqual(["뒤"]);
  });
});

describe("what stays together", () => {
  const filler = (lines: number): DocBlock => ({
    kind: "text",
    text: Array.from({ length: lines }, (_, at) => `줄${at}`).join("\n"),
  });

  it("does not leave a heading at the foot of a page without what it heads", () => {
    for (let lines = 50; lines < 64; lines += 1) {
      const spread = pages([filler(lines), { kind: "heading", level: 2, text: "제목" }, LONG_TABLE]);
      const page = spread.find((one) => said(one).includes("제목")) ?? [];
      expect(said(page)).toContain("R0");
    }
  });

  it("moves a block that would be cut to the next page whole", () => {
    const block: DocBlock = {
      kind: "together",
      blocks: [{ kind: "heading", level: 2, text: "제목" }, filler(20), { kind: "text", text: "끝" }],
    };
    const spread = pages([filler(50), block]);
    expect(said(spread[0])).not.toContain("제목");
    expect(said(spread[1])).toEqual(expect.arrayContaining(["제목", "끝"]));
  });

  it("lets a block taller than a page run on rather than off", () => {
    const block: DocBlock = { kind: "together", blocks: [{ kind: "heading", level: 2, text: "제목" }, LONG_TABLE] };
    const spread = pages([filler(10), block]);
    expect(spread.flatMap(said).filter((text) => /^R\d+$/.test(text))).toHaveLength(90);
    expect(said(spread[0])).toEqual(expect.arrayContaining(["제목", "R0"]));
  });
});

it("keeps a two-dose window with both Jobs and their placement tables", () => {
  const name = "sample_long_name_".repeat(3);
  const patterns = ["a", "b"].map((letter, i) => stepPattern(letter, i + 1, { chipName: name }));
  const loading = loadingOf({
    patterns,
    chips: [seatedChip(name, "B")],
    jobs: patterns.map((pattern, i) => job(`Job${i + 1}`, "B", [placed(pattern, 0, 0)])),
  });
  const spread = pages(batchBlocks({ loading, owners: new Map(), slot: null }, voiceIn("ko")));
  const window = spread.find((page) => page.some((op) => op.kind === "clip"))!;
  expect(said(window).filter((line) => line === "패턴 배치")).toHaveLength(2);
  const doses = textsOf(window).filter((op) => op.text === "350\u00a0µC/cm²");
  expect(doses).toHaveLength(2);
  expect(doses.every((op) => op.size >= 10)).toBe(true);
  expect(spread.flatMap(said)).toContain("영역 중심 (µm)");
});

it("lets a crowded window's long chip labels flow across pages", () => {
  const chips = Array.from({ length: 36 }, (_, i) => seatedChip("sample_".repeat(10) + i, "B"));
  const figure = windowFigure(loadingOf({ chips }), requireWindow("piece2", "B"));
  const spread = pages([{ kind: "figure", figure }]);
  for (const text of spread.flatMap(textsOf)) expect(text.y + text.size).toBeLessThan(PAGE.top + BODY_HEIGHT);
  for (const chip of chips) expect(spread.flatMap(said).join("")).toContain(chip.name);
});

describe("the edges of the paper", () => {
  const name = "very_long_layout_name_without_a_space_".repeat(3) + "end.gds";
  const wide: readonly DocBlock[] = [
    { kind: "title", text: name, note: name },
    { kind: "facts", facts: [{ label: "레이아웃", value: name }, { label: "이름", value: "가".repeat(80) }] },
    {
      kind: "table",
      columns: Array.from({ length: 7 }, (_, at) => ({ header: `열${at}` })),
      rows: [Array.from({ length: 7 }, () => name)],
    },
    { kind: "warning", text: "경고 ".repeat(80) },
    { kind: "table", columns: [{ header: "메모" }], rows: [["아주 긴 메모 ".repeat(2000)]] },
  ];

  it("are not crossed by a long name, a full table or a cell taller than a page", () => {
    for (const page of pages(wide)) {
      for (const op of textsOf(page)) {
        const right = op.x + faces.measure(op.weight, op.size)(op.text);
        expect(op.x).toBeGreaterThanOrEqual(PAGE.side - 0.01);
        expect(right).toBeLessThanOrEqual(PAGE.side + BODY_WIDTH + 0.5);
        expect(op.y + op.size).toBeLessThanOrEqual(PAGE.top + BODY_HEIGHT);
      }
    }
  });

  it("keep every character of the name", () => {
    const cell = pages([{ kind: "table", columns: [{ header: "이름" }, { header: "값" }], rows: [[name, "1"]] }]);
    expect(said(cell[0]).join("")).toContain(name);
  });
});

describe("the foot of a page", () => {
  it("says what the document is and which page of how many this is", () => {
    const texts = textsOf(footerOps("슬롯 Job", 3, 7, faces)).map((op) => op.text);
    expect(texts).toEqual(["슬롯 Job", "3 / 7"]);
  });
});

describe("the file", () => {
  it("is a PDF with a page for each page laid out", async () => {
    const blocks: readonly DocBlock[] = [{ kind: "title", text: "제목" }, LONG_TABLE];
    const bytes = await renderPdf(documentOf(blocks));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(pages(blocks).length);
  });
});
