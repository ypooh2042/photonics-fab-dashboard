import { fitLines } from "./text-fit";
import { INK, shifted, type Faces, type PageOp } from "./page-ops";
import type { FigureMark, FigurePlacement, WindowFigure } from "./window-figure";

/**
 * A window figure as lines on a page.
 *
 * ONE SCALE FOR BOTH AXES, so a distance measured on the paper is a distance on
 * the cassette whichever way the ruler is laid. The width of the page sets it,
 * and a figure too tall for a page sets it by its height instead.
 */

const LETTER_SIZE = 8;
const NOTE_SIZE = 8.5;
/** Room for the y figures on the left and for the +X at the right. */
const LEFT_ROOM = 34;
const RIGHT_ROOM = 26;
/** Room for the +Y above the window, which the chip names stand clear of, and for the x figures under it. */
const TOP_ROOM = 16;
const BOTTOM_ROOM = 18;
const LEGEND_LINE = 14;
const MAX_FIGURE_HEIGHT = 420;

/** One line style per Job, told apart without colour. The first is solid, because most windows hold one Job. */
const JOB_DASHES: readonly (readonly number[] | undefined)[] = [undefined, [5, 2], [1.5, 1.5], [7, 2, 1.5, 2]];
const AXIS_DASH = [3, 3];

const jobDash = (index: number) => JOB_DASHES[index % JOB_DASHES.length];

interface Scale {
  readonly pt: number;
  readonly x: (mm: number) => number;
  readonly y: (mm: number) => number;
}

function scaleOf(figure: WindowFigure, width: number): Scale {
  const { view } = figure;
  const pt = Math.min(
    (width - LEFT_ROOM - RIGHT_ROOM) / (view.right - view.left),
    MAX_FIGURE_HEIGHT / (view.bottom - view.top),
  );
  return {
    pt,
    x: (mm) => LEFT_ROOM + (mm - view.left) * pt,
    y: (mm) => TOP_ROOM + (mm - view.top) * pt,
  };
}

/** Text with its middle, start or end at a point, and a white ground under it so a line through it does not spoil it. */
function label(
  faces: Faces,
  text: string,
  at: { readonly x: number; readonly y: number },
  look: { readonly size: number; readonly bold?: boolean; readonly anchor?: "middle" | "end"; readonly ground?: boolean; readonly color?: string },
): readonly PageOp[] {
  const weight = look.bold ? "semibold" : "regular";
  const width = faces.measure(weight, look.size)(text);
  const x = at.x - (look.anchor === "middle" ? width / 2 : look.anchor === "end" ? width : 0);
  const y = at.y - look.size * 0.6;
  return [
    ...(look.ground
      ? [{ kind: "rect" as const, x: x - 1.5, y, width: width + 3, height: look.size * 1.2, fill: "#ffffff" }]
      : []),
    { kind: "text", x, y, text, size: look.size, weight, color: look.color ?? INK.text },
  ];
}

/** A long Job name is also printed as its full heading under the drawing. */
function shortened(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const characters = [...text];
  let kept = characters.length - 1;
  while (kept > 1 && measure(`${characters.slice(0, kept).join("")}…`) > width) kept -= 1;
  return `${characters.slice(0, kept).join("")}…`;
}

function cross(mark: FigureMark, scale: Scale, width: number): readonly PageOp[] {
  const [x, y, arm] = [scale.x(mark.x), scale.y(mark.y), mark.armMm * scale.pt];
  const line = { kind: "line" as const, width, color: INK.text };
  return [
    { ...line, x1: x - arm, y1: y, x2: x + arm, y2: y },
    { ...line, x1: x, y1: y - arm, x2: x, y2: y + arm },
  ];
}

function markLabel(faces: Faces, mark: FigureMark, scale: Scale, suffix: string): readonly PageOp[] {
  return label(
    faces,
    `${mark.letter}${suffix}`,
    { x: scale.x(mark.x) + 3, y: scale.y(mark.y) - 5 },
    { size: NOTE_SIZE, bold: true },
  );
}

/** Placements whose letters would print on top of one another, gathered so each letter is read once. */
function letterGroups(
  placements: readonly FigurePlacement[],
  scale: Scale,
): readonly { readonly x: number; readonly y: number; readonly letters: readonly string[] }[] {
  const groups: { readonly x: number; readonly y: number; readonly letters: readonly string[] }[] = [];
  for (const one of placements) {
    const at = groups.findIndex(
      (group) =>
        Math.abs(group.x - one.x) * scale.pt < LETTER_SIZE && Math.abs(group.y - one.y) * scale.pt < LETTER_SIZE,
    );
    if (at === -1) {
      groups.push({ x: one.x, y: one.y, letters: [one.letter] });
    } else if (!groups[at].letters.includes(one.letter)) {
      groups[at] = { ...groups[at], letters: [...groups[at].letters, one.letter] };
    }
  }
  return groups;
}

/** The window's own edge, its ticks and the two axes through its centre. */
function frameOps(figure: WindowFigure, scale: Scale): readonly PageOp[] {
  const { window: win } = figure;
  const [left, right] = [scale.x(win.x), scale.x(win.x + win.width)];
  const [top, bottom] = [scale.y(win.y), scale.y(win.y + win.height)];
  const tick = { kind: "line" as const, width: 0.4, color: INK.muted };
  const axis = { kind: "line" as const, width: 0.5, color: INK.muted, dash: AXIS_DASH };
  return [
    { ...axis, x1: left, y1: scale.y(0), x2: right, y2: scale.y(0) },
    { ...axis, x1: scale.x(0), y1: top, x2: scale.x(0), y2: bottom },
    ...figure.xTicks.flatMap(({ mm, label: text }) => {
      const reach = text === null ? 2 : 4;
      return [
        { ...tick, x1: scale.x(mm), y1: top, x2: scale.x(mm), y2: top + reach },
        { ...tick, x1: scale.x(mm), y1: bottom, x2: scale.x(mm), y2: bottom - reach },
      ];
    }),
    ...figure.yTicks.flatMap(({ mm }) => {
      const reach = mm % 5 === 0 ? 4 : 2;
      return [
        { ...tick, x1: left, y1: scale.y(mm), x2: left + reach, y2: scale.y(mm) },
        { ...tick, x1: right, y1: scale.y(mm), x2: right - reach, y2: scale.y(mm) },
      ];
    }),
    {
      kind: "rect",
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      stroke: { width: 1.2, color: INK.text },
    },
  ];
}

const ORIGIN = "(0, 0)";
const ORIGIN_SIZE = 6;

/**
 * The origin's own figure, in the first corner of the axes no letter covers.
 * A pattern is most often centred, so its letter sits on the origin, and the
 * two printed over each other cost both. Where all four corners are taken the
 * figure is left out: the axes cross there, and the sentence over the Batch's
 * first window says what the origin is.
 */
function originLabel(figure: WindowFigure, scale: Scale, faces: Faces): readonly PageOp[] {
  const letters = letterGroups(figure.jobs.flatMap((job) => job.placements), scale).map((group) => ({
    x: scale.x(group.x),
    y: scale.y(group.y),
    half: faces.measure("semibold", LETTER_SIZE)(group.letters.join(", ")) / 2 + 2,
  }));
  const width = faces.measure("regular", ORIGIN_SIZE)(ORIGIN);
  const corner = [
    { x: 4, y: 9 },
    { x: -4 - width, y: 9 },
    { x: 4, y: -9 },
    { x: -4 - width, y: -9 },
  ]
    .map((by) => ({ x: scale.x(0) + by.x, y: scale.y(0) + by.y }))
    .find((at) =>
      letters.every(
        (letter) =>
          letter.x + letter.half < at.x ||
          letter.x - letter.half > at.x + width ||
          Math.abs(letter.y - at.y) > (LETTER_SIZE + ORIGIN_SIZE) * 0.6,
      ),
    );
  return corner === undefined ? [] : label(faces, ORIGIN, corner, { size: ORIGIN_SIZE, color: INK.muted });
}

/** Clear space between two figures along the bottom edge. */
const FIGURE_GAP = 1;

/**
 * The figures along the bottom edge: all of them, or every other one counted out
 * from the middle where the drawing is too small to part them. The two ends are
 * always there, and one that would touch an end gives way to it.
 */
function xFigures(figure: WindowFigure, scale: Scale, faces: Faces): readonly { readonly mm: number; readonly text: string }[] {
  const all = figure.xTicks.flatMap(({ mm, label: text }) => (text === null ? [] : [{ mm, text }]));
  const measure = faces.measure("regular", NOTE_SIZE);
  type One = (typeof all)[number];
  const apart = (one: One, other: One) =>
    Math.abs(scale.x(one.mm) - scale.x(other.mm)) >= (measure(one.text) + measure(other.text)) / 2 + FIGURE_GAP;
  if (all.every((one, at) => at === 0 || apart(all[at - 1], one))) return all;
  const middle = all.findIndex((one) => one.mm === 0);
  const ends = [all[0], all[all.length - 1]];
  return all.filter(
    (one, at) => ends.includes(one) || ((at - middle) % 2 === 0 && ends.every((end) => apart(one, end))),
  );
}

/** The figures along the two edges and the two directions, all outside the drawing. */
function scaleLabels(figure: WindowFigure, scale: Scale, faces: Faces, bottom: number): readonly PageOp[] {
  const muted = { size: NOTE_SIZE, color: INK.muted };
  const right = scale.x(figure.view.right);
  return [
    ...xFigures(figure, scale, faces).flatMap(({ mm, text }) =>
      label(faces, text, { x: scale.x(mm), y: bottom + 7 }, { ...muted, anchor: "middle" }),
    ),
    ...figure.yTicks.flatMap(({ mm }) =>
      mm % 5 !== 0
        ? []
        : label(
            faces,
            mm === 0 ? "0mm" : `${mm < 0 ? "+" : "-"}${Math.abs(mm)}mm`,
            { x: LEFT_ROOM - 3, y: scale.y(mm) },
            { ...muted, anchor: "end" },
          ),
    ),
    ...label(faces, "+X →", { x: right + 2, y: scale.y(0) }, { size: NOTE_SIZE, bold: true }),
    ...label(faces, "↑ +Y", { x: scale.x(0), y: TOP_ROOM - 7 }, { size: NOTE_SIZE, bold: true, anchor: "middle" }),
  ];
}

function chipOps(figure: WindowFigure, scale: Scale): readonly PageOp[] {
  return figure.chips.map(({ rect }) => ({
    kind: "rect",
    x: scale.x(rect.x),
    y: scale.y(rect.y),
    width: rect.width * scale.pt,
    height: rect.height * scale.pt,
    fill: INK.wash,
    stroke: { width: 0.6, color: INK.muted },
  }));
}

const NAME_SIZE = 10;
const NAME_LINE = 13;
/** Clear space either side of a name, so two of them never read as one. */
const NAME_GAP = 3;
/** Less room than this breaks a name into scraps, and more lines than this take over the figure. */
const LEAST_NAME_ROOM = 36;
const MOST_NAME_LINES = 10;

/**
 * Each chip's name above it, with extra lines growing upwards.
 *
 * THE MIDDLE OF A NAME IS ALWAYS OVER ITS OWN CHIP, because a cassette is loaded
 * from this picture. A name may spread as far as halfway to the next chip's
 * centre and to the edge of the paper, and is moved off its chip's centre for
 * that room only while its middle stays over the chip.
 *
 * ALL OR NONE. Where one name does not fit, every name is a line above the
 * figure, from the left, and those lines can cross a page boundary.
 */
function chipNames(figure: WindowFigure, scale: Scale, faces: Faces, width: number) {
  const { view } = figure;
  const chips = figure.chips
    .flatMap(({ name, rect }) => {
      const [left, right] = [Math.max(rect.x, view.left), Math.min(rect.x + rect.width, view.right)];
      return left > right ? [] : [{ name, left: scale.x(left), right: scale.x(right), centre: scale.x((left + right) / 2) }];
    })
    .sort((a, b) => a.centre - b.centre);
  const measure = faces.measure("semibold", NAME_SIZE);
  const names = chips.map((chip, at) => {
    const from = at === 0 ? 0 : (chips[at - 1].centre + chip.centre) / 2;
    const to = at === chips.length - 1 ? width : (chip.centre + chips[at + 1].centre) / 2;
    const roomiest = Math.min(chip.right, Math.max(chip.left, (from + to) / 2));
    const room = 2 * Math.min(roomiest - from, to - roomiest);
    if (room < LEAST_NAME_ROOM) return null;
    const lines = fitLines(chip.name, room - NAME_GAP * 2, measure);
    if (lines.length > MOST_NAME_LINES) return null;
    const half = Math.max(...lines.map(measure)) / 2 + NAME_GAP;
    return { lines, x: Math.min(to - half, Math.max(from + half, chip.centre)) };
  });
  const fitting = names.flatMap((name) => name ?? []);
  if (fitting.length < names.length) return { ops: [], height: 0, captions: chips.map(({ name }) => name) };
  return {
    ops: fitting.flatMap(({ lines, x }) =>
      lines.flatMap((line, at) =>
        label(faces, line, { x, y: (at - lines.length) * NAME_LINE + 6 }, { size: NAME_SIZE, bold: true, anchor: "middle" }),
      ),
    ),
    height: Math.max(0, ...fitting.map(({ lines }) => lines.length * NAME_LINE)),
    captions: [],
  };
}

function placementOps(figure: WindowFigure, scale: Scale, faces: Faces): readonly PageOp[] {
  const all = figure.jobs.flatMap((job) => job.placements);
  return [
    ...figure.jobs.flatMap((job, index) =>
      job.placements.flatMap((one): readonly PageOp[] =>
        one.rect === null
          ? []
          : [
              {
                kind: "rect",
                x: scale.x(one.rect.x),
                y: scale.y(one.rect.y),
                width: one.rect.width * scale.pt,
                height: one.rect.height * scale.pt,
                stroke: { width: 0.9, color: INK.text, dash: jobDash(index) },
              },
            ],
      ),
    ),
    ...all.flatMap((one) => one.chipMarks.flatMap((mark) => cross(mark, scale, 0.4))),
    ...letterGroups(all, scale).flatMap((group) =>
      label(
        faces,
        group.letters.join(", "),
        { x: scale.x(group.x), y: scale.y(group.y) },
        { size: LETTER_SIZE, bold: true, anchor: "middle", ground: true },
      ),
    ),
  ];
}

function markerOps(figure: WindowFigure, scale: Scale, faces: Faces): readonly PageOp[] {
  return figure.markers.flatMap((set) => {
    const suffix = figure.markers.length > 1 ? ` (${set.jobs.join(", ")})` : "";
    return set.marks.flatMap((mark) => [...cross(mark, scale, 0.9), ...markLabel(faces, mark, scale, suffix)]);
  });
}

/** Which line belongs to which Job, where a window holds more than one. */
function legendOps(figure: WindowFigure, top: number, width: number, faces: Faces): { readonly ops: readonly PageOp[]; readonly height: number } {
  if (figure.jobs.length < 2) return { ops: [], height: 0 };
  const measure = faces.measure("regular", NOTE_SIZE);
  let x = LEFT_ROOM;
  let row = 0;
  const ops = figure.jobs.flatMap((job, index): readonly PageOp[] => {
    const name = shortened(job.name, width - LEFT_ROOM - 40, measure);
    const wide = 24 + measure(name) + 14;
    if (x > LEFT_ROOM && x + wide > width) {
      x = LEFT_ROOM;
      row += 1;
    }
    const y = top + LEGEND_LINE * (row + 0.5);
    const from = x;
    x += wide;
    return [
      { kind: "line", x1: from, y1: y, x2: from + 20, y2: y, width: 0.9, color: INK.text, dash: jobDash(index) },
      ...label(faces, name, { x: from + 24, y }, { size: NOTE_SIZE }),
    ];
  });
  return { ops, height: LEGEND_LINE * (row + 1) };
}

/** How far past the clip a cut shape still reaches, so that no edge it does not have is drawn inside. */
const PAST_THE_CLIP = 10;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * What of the drawing a clip lets through, with every coordinate brought near it.
 *
 * A CENTRE CAN BE ANY NUMBER, because the builder stores what is typed, and
 * pdfkit refuses one past 1e21 although the clip would have drawn nothing of it.
 * So what is wholly outside is left out, and what is larger than the clip ends
 * just past it. The table and the sentence under the figure still say where it is.
 */
function insideOf(clip: Box, ops: readonly PageOp[], faces: Faces): readonly PageOp[] {
  const [left, right] = [clip.x, clip.x + clip.width];
  const [top, bottom] = [clip.y, clip.y + clip.height];
  const reaches = (x1: number, y1: number, x2: number, y2: number) =>
    x1 <= right && x2 >= left && y1 <= bottom && y2 >= top;
  const nearX = (x: number) => Math.min(right + PAST_THE_CLIP, Math.max(left - PAST_THE_CLIP, x));
  const nearY = (y: number) => Math.min(bottom + PAST_THE_CLIP, Math.max(top - PAST_THE_CLIP, y));
  return ops.flatMap((op): readonly PageOp[] => {
    switch (op.kind) {
      case "text":
        return reaches(op.x, op.y, op.x + faces.measure(op.weight, op.size)(op.text), op.y + op.size) ? [op] : [];
      case "line":
        // Every line here runs along an axis, so its ends can be cut one by one.
        return reaches(Math.min(op.x1, op.x2), Math.min(op.y1, op.y2), Math.max(op.x1, op.x2), Math.max(op.y1, op.y2))
          ? [{ ...op, x1: nearX(op.x1), x2: nearX(op.x2), y1: nearY(op.y1), y2: nearY(op.y2) }]
          : [];
      case "rect": {
        const [x2, y2] = [op.x + op.width, op.y + op.height];
        if (!reaches(op.x, op.y, x2, y2)) return [];
        const [x, y] = [nearX(op.x), nearY(op.y)];
        return [{ ...op, x, y, width: nearX(x2) - x, height: nearY(y2) - y }];
      }
      case "clip":
        return [{ ...op, ops: insideOf(op, op.ops, faces) }];
    }
  });
}

export function windowDrawing(
  source: WindowFigure,
  width: number,
  faces: Faces,
): { readonly height: number; readonly ops: readonly PageOp[]; readonly captions: readonly string[] } {
  const figure = legibleFigure(source, faces);
  const scale = scaleOf(figure, width);
  const { view } = figure;
  const bottom = scale.y(view.bottom);
  const clip = {
    kind: "clip" as const,
    x: scale.x(view.left) - 1,
    y: TOP_ROOM - 1,
    width: (view.right - view.left) * scale.pt + 2,
    height: bottom - TOP_ROOM + 2,
  };
  const names = chipNames(figure, scale, faces, width);
  const legend = legendOps(figure, bottom + BOTTOM_ROOM, width, faces);
  return {
    captions: names.captions,
    height: names.height + bottom + BOTTOM_ROOM + legend.height,
    ops: [
      {
        ...clip,
        ops: insideOf(
          clip,
          [
            ...chipOps(figure, scale),
            ...frameOps(figure, scale),
            ...markerOps(figure, scale, faces),
            ...originLabel(figure, scale, faces),
            ...placementOps(figure, scale, faces),
          ],
          faces,
        ),
      },
      ...names.ops,
      ...scaleLabels(figure, scale, faces, bottom),
      ...legend.ops,
    ].map((op) => shifted(op, 0, names.height)),
  };
}

/** Normalise names before measuring their labels. */
function legibleFigure(figure: WindowFigure, faces: Faces): WindowFigure {
  const oneLine = (name: string) => faces.legible(name).replaceAll("\n", " ");
  return {
    ...figure,
    chips: figure.chips.map((chip) => ({ ...chip, name: oneLine(chip.name) })),
    jobs: figure.jobs.map((job) => ({ ...job, name: oneLine(job.name) })),
    markers: figure.markers.map((set) => ({ ...set, jobs: set.jobs.map(oneLine) })),
  };
}
