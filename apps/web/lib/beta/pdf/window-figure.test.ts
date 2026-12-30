import { describe, expect, it } from "vitest";
import { requireWindow } from "../cassette";
import { TWO_MARKERS } from "../testing/marker-fixtures";
import { job, loadingOf, placed, seatedChip, stepPattern } from "./loading-fixture";
import type { PageOp } from "./page-ops";
import { openDocument } from "./pdf-fonts";
import { windowDrawing } from "./window-drawing";
import { placementsOffTheFigure, windowFigure } from "./window-figure";

/** The picture a cassette is loaded from: right side up, to scale, and with nothing left out unsaid. */

const { faces } = openDocument("figure");
const B = requireWindow("piece2", "B");
const a = stepPattern("a", 1);
const b = stepPattern("b", 2);

type RectOp = Extract<PageOp, { kind: "rect" }>;
type TextOp = Extract<PageOp, { kind: "text" }>;
const flat = (ops: readonly PageOp[]): readonly PageOp[] =>
  ops.flatMap((op) => (op.kind === "clip" ? flat(op.ops) : [op]));

describe("a window's figure", () => {
  const loading = loadingOf({
    patterns: [a, b],
    chips: [seatedChip("왼쪽 칩", "B", { centerXUm: -11_000 })],
    jobs: [
      job("Job1", "B", [placed(a, -11_000, 5_000)]),
      job("Job2", "B", [placed(b, 11_000, -5_000)]),
      job("Job3", "A", [placed(b, 0, 0)]),
    ],
  });
  const figure = windowFigure(loading, B);
  const drawing = windowDrawing(figure, 500, faces);
  const ops = flat(drawing.ops);
  const texts = ops.filter((op): op is TextOp => op.kind === "text");
  const letterAt = (letter: string) => texts.find((op) => op.text === letter);

  it("keeps a long chip name whole above the drawing", () => {
    const name = "sample_long_name_".repeat(5);
    const chip = seatedChip(name, "B");
    const picture = windowDrawing(windowFigure(loadingOf({ chips: [chip] }), B), 500, faces);
    const lines = picture.ops.filter((op): op is TextOp => op.kind === "text");
    expect(lines.map((op) => op.text).join("")).toContain(name);
    for (const line of lines) {
      expect(line.x).toBeGreaterThanOrEqual(0);
      expect(line.x + faces.measure(line.weight, line.size)(line.text)).toBeLessThanOrEqual(500);
    }
  });

  it("names 36 chips above the drawing instead of cutting their names", () => {
    const chips = Array.from({ length: 36 }, (_, at) => seatedChip(`sample_${at}`, "B", { widthUm: 1_000, centerXUm: -24_000 + at * 1_350 }));
    const picture = windowDrawing(windowFigure(loadingOf({ chips }), B), 500, faces);
    expect(picture.captions).toEqual(chips.map((chip) => chip.name));
  });

  it("draws every Job of the window and none of another's", () => {
    expect(figure.jobs.map((one) => one.name)).toEqual(["Job1", "Job2"]);
  });

  it("puts a positive Y above and a positive X to the right", () => {
    const [left, right] = [letterAt("a"), letterAt("b")];
    expect(left?.x).toBeLessThan(right?.x ?? 0);
    expect(left?.y).toBeLessThan(right?.y ?? 0);
  });

  it("keeps the window's own proportions", () => {
    const outline = ops.find((op): op is RectOp => op.kind === "rect" && op.stroke?.width === 1.2);
    expect((outline?.width ?? 0) / (outline?.height ?? 1)).toBeCloseTo(50 / 18, 6);
  });

  it("draws a placement at the size of the region it loads", () => {
    const outline = ops.find((op): op is RectOp => op.kind === "rect" && op.stroke?.width === 1.2);
    const boxes = ops.filter((op): op is RectOp => op.kind === "rect" && op.stroke?.width === 0.9);
    expect(boxes).toHaveLength(2);
    // The pattern's exposed box is 4 mm by 2 mm in a window 50 mm across.
    expect(boxes[0].width / (outline?.width ?? 1)).toBeCloseTo(4 / 50, 6);
    expect(boxes[0].width / boxes[0].height).toBeCloseTo(2, 6);
  });

  it("names the axes, the origin, each chip and each Job's line", () => {
    const said = texts.map((op) => op.text);
    for (const text of ["+X →", "↑ +Y", "(0, 0)", "왼쪽 칩", "Job1", "Job2", "P", "Q"]) {
      expect(said).toContain(text);
    }
  });

  it("tells two Jobs apart by their line and not by a colour", () => {
    const boxes = ops.filter((op): op is RectOp => op.kind === "rect" && op.stroke?.width === 0.9);
    expect(boxes[0].stroke?.dash).toBeUndefined();
    expect(boxes[1].stroke?.dash).toBeDefined();
    expect(boxes[0].stroke?.color).toBe(boxes[1].stroke?.color);
  });
});

describe("the chips' names", () => {
  const WIDTH = 520;
  const LETTERS = "가나다라마";
  /** Chips from the left, each `[left edge, width]` in mm, named by a letter of its own so that a line says whose it is. */
  const drawn = (chips: readonly (readonly [number, number])[], long = 1) => {
    const seated = chips.map(([left, width], at) =>
      seatedChip(Array.from({ length: long }, () => LETTERS[at].repeat(3)).join(" "), "B", {
        widthUm: width * 1000,
        centerXUm: (left + width / 2) * 1000,
      }),
    );
    const { ops, captions } = windowDrawing(windowFigure(loadingOf({ chips: seated }), B), WIDTH, faces);
    const boxes = flat(ops).filter((op): op is RectOp => op.kind === "rect" && op.fill === "#eeeeee");
    const lines = flat(ops).flatMap((op) => {
      const chip = op.kind === "text" ? LETTERS.indexOf(op.text[0]) : -1;
      return op.kind !== "text" || chip === -1
        ? []
        : [{ chip, from: op.x, to: op.x + faces.measure(op.weight, op.size)(op.text) }];
    });
    return { captions, boxes, lines, names: seated.map((chip) => chip.name) };
  };
  /** Every line's middle is over its own chip, no name runs into the next, and all of it is on the paper. */
  const expectInPlace = ({ boxes, lines }: ReturnType<typeof drawn>, said: string) => {
    expect(new Set(lines.map((line) => line.chip)).size, said).toBe(boxes.length);
    for (const line of lines) {
      const middle = (line.from + line.to) / 2;
      expect(middle, said).toBeGreaterThanOrEqual(boxes[line.chip].x);
      expect(middle, said).toBeLessThanOrEqual(boxes[line.chip].x + boxes[line.chip].width);
      expect(line.from, said).toBeGreaterThanOrEqual(0);
      expect(line.to, said).toBeLessThanOrEqual(WIDTH);
      for (const other of lines) if (other.chip > line.chip) expect(line.to, said).toBeLessThan(other.from);
    }
  };

  it.each([
    ["three to one side", [[-22.5, 5], [-17, 5], [-11.5, 5]]],
    ["two touching", [[-24, 10], [-14, 10]]],
    ["one alone in the middle", [[-10, 20]]],
    ["one alone and narrow at the left edge", [[-25, 2]]],
    ["one alone and narrow at the right edge", [[23, 2]]],
    ["one at each edge", [[-25, 4], [21, 4]]],
    ["a narrow one beside a wide one", [[-20, 30], [10.5, 3]]],
  ] as const)("stand over their own chips: %s", (said, chips) => {
    for (const long of [1, 8]) {
      const picture = drawn(chips, long);
      expect(picture.captions, said).toEqual([]);
      expectInPlace(picture, `${said}, ${long}`);
    }
  });

  it("stand over their own chips wherever the chips are, or are all listed from the left", () => {
    let seed = 11;
    const upTo = (most: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return (seed / 2_147_483_648) * most;
    };
    let inPlace = 0;
    for (let at = 0; at < 400; at += 1) {
      const chips: [number, number][] = [];
      let left = -25 + upTo(20);
      for (let more = 1 + Math.floor(upTo(5)); more > 0; more -= 1) {
        const width = 1.5 + upTo(11);
        if (left + width > 25) break;
        chips.push([left, width]);
        left += width + (upTo(1) < 0.4 ? 0 : upTo(6));
      }
      const picture = drawn(chips, 1 + Math.floor(upTo(14)));
      if (picture.captions.length > 0) {
        expect(picture.captions).toEqual(picture.names);
        expect(picture.lines).toEqual([]);
        continue;
      }
      inPlace += 1;
      expectInPlace(picture, JSON.stringify(chips));
    }
    expect(inPlace).toBeGreaterThan(200);
  });
});

describe("the figures along the bottom edge", () => {
  const figuresOf = (...centres: readonly number[]) => {
    const loading = loadingOf({ patterns: [a], jobs: [job("Job1", "B", centres.map((x) => placed(a, x, 0)))] });
    const texts = flat(windowDrawing(windowFigure(loading, B), 520, faces).ops).filter(
      (op): op is TextOp => op.kind === "text" && /^[+-]?\d+mm$/.test(op.text),
    );
    const lowest = Math.max(...texts.map((op) => op.y));
    return texts.filter((op) => op.y === lowest).sort((one, two) => one.x - two.x);
  };

  it("are all there where they fit", () => {
    expect(figuresOf(0)).toHaveLength(11);
    expect(figuresOf(50_000)).toHaveLength(11);
  });

  it("leave out every other one where the figure is too small for them, and keep the ends and the middle", () => {
    const texts = figuresOf(-50_000, 50_000);
    expect(texts.map((op) => op.text)).toEqual(["-25mm", "-10mm", "0mm", "+10mm", "+25mm"]);
    for (const [at, op] of texts.slice(1).entries()) {
      const before = texts[at];
      expect(op.x).toBeGreaterThan(before.x + faces.measure(before.weight, before.size)(before.text));
    }
  });
});

describe("placements on one centre", () => {
  it("print their letters side by side and not on top of one another", () => {
    const loading = loadingOf({
      patterns: [a, b],
      jobs: [job("Job1", "B", [placed(a, 0, 0)]), job("Job2", "B", [placed(b, 0, 0)])],
    });
    const texts = flat(windowDrawing(windowFigure(loading, B), 500, faces).ops).filter(
      (op): op is TextOp => op.kind === "text",
    );
    expect(texts.map((op) => op.text)).toContain("a, b");
  });

  const originOver = (...centres: readonly (readonly [number, number])[]) => {
    const loading = loadingOf({ patterns: [a], jobs: [job("Job1", "B", centres.map(([x, y]) => placed(a, x, y)))] });
    const drawn = flat(windowDrawing(windowFigure(loading, B), 500, faces).ops);
    const origin = drawn.find((op): op is TextOp => op.kind === "text" && op.text === "(0, 0)");
    if (origin === undefined) return "left out";
    const right = origin.x + faces.measure("regular", origin.size)(origin.text);
    const grounds = drawn.filter((op): op is RectOp => op.kind === "rect" && op.fill === "#ffffff");
    const covered = grounds.some(
      (ground) =>
        ground.x < right &&
        ground.x + ground.width > origin.x &&
        ground.y < origin.y + origin.size &&
        ground.y + ground.height > origin.y,
    );
    return covered ? "covered" : "clear";
  };

  it("leave the origin's figure clear of the letter, or leave it out where they take all its corners", () => {
    expect(originOver([0, 0])).toBe("clear");
    expect(originOver([1250, -300])).toBe("clear");
    expect(originOver([1250, -900], [-1250, -900])).toBe("clear");
    expect(originOver([1250, -900], [-1250, -900], [1250, 900], [-1250, 900])).toBe("left out");
  });
});

describe("the alignment markers of a window's Jobs", () => {
  it("are drawn once where the Jobs share them and named by Job where they do not", () => {
    const moved = { ...TWO_MARKERS, p: { xUm: -8_000, yUm: 1_000 } };
    const same = loadingOf({ jobs: [job("Job1", "B", []), job("Job2", "B", [])] });
    const apart = loadingOf({ jobs: [job("Job1", "B", []), job("Job2", "B", [], { markers: moved })] });
    expect(windowFigure(same, B).markers.map((set) => set.jobs)).toEqual([["Job1", "Job2"]]);
    expect(windowFigure(apart, B).markers.map((set) => set.jobs)).toEqual([["Job1"], ["Job2"]]);
  });
});

describe("a placement off the window", () => {
  it("widens the figure to hold one that hangs over the edge", () => {
    const loading = loadingOf({ patterns: [a], jobs: [job("Job1", "B", [placed(a, 26_000, 0)])] });
    const figure = windowFigure(loading, B);
    expect(figure.view.right).toBeCloseTo(28, 6);
    expect(placementsOffTheFigure(figure)).toEqual([]);
  });

  it("names one too far out to draw", () => {
    const loading = loadingOf({ patterns: [a], jobs: [job("Job1", "B", [placed(a, 90_000, 0)])] });
    expect(placementsOffTheFigure(windowFigure(loading, B))).toEqual(["Job1 a"]);
  });

  /** Every number a page is drawn from, clipped or not. */
  const numbersIn = (ops: readonly PageOp[]) =>
    flat(ops).flatMap((op) => Object.values(op).filter((value): value is number => typeof value === "number"));

  it("draws nothing of one that is wholly outside, however far, and keeps the others", () => {
    const chipMarks = { ...TWO_MARKERS, armUm: 60, widthUm: 5, p: { xUm: -700, yUm: 0 }, q: { xUm: 700, yUm: 0 } };
    for (const far of [1e25, -1e25, 1e308]) {
      const loading = loadingOf({
        patterns: [a, b],
        chips: [seatedChip("먼 칩", "B", { centerXUm: far }), seatedChip("칩", "B")],
        jobs: [job("Job1", "B", [placed(a, far, 0, chipMarks), placed(b, 0, 5_000)])],
      });
      const figure = windowFigure(loading, B);
      const { ops } = windowDrawing(figure, 500, faces);
      expect(Math.max(...numbersIn(ops).map(Math.abs))).toBeLessThan(2_000);
      const letters = flat(ops).flatMap((op) => (op.kind === "text" ? [op.text] : []));
      expect(letters).toContain("b");
      expect(letters).toContain("칩");
      expect(letters).not.toContain("a");
      expect(letters).not.toContain("먼 칩");
      expect(placementsOffTheFigure(figure)).toEqual(["Job1 a"]);
    }
  });

  it("still draws the part inside of one that is larger than the figure", () => {
    const vast = stepPattern("a", 1, { region: { xminUm: -1e25, yminUm: -1e25, xmaxUm: 1e25, ymaxUm: 1e25 } });
    const loading = loadingOf({ patterns: [vast], jobs: [job("Job1", "B", [placed(vast, 0, 0)])] });
    const { ops } = windowDrawing(windowFigure(loading, B), 500, faces);
    expect(Math.max(...numbersIn(ops).map(Math.abs))).toBeLessThan(2_000);
    expect(flat(ops).some((op) => op.kind === "rect" && op.stroke?.width === 0.9)).toBe(true);
  });
});
