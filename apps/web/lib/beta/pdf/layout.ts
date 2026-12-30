import type { DocBlock, Fact, PdfDocument, Table } from "./doc-model";
import { INK, shifted, type Faces, type PageOp, type Weight } from "./page-ops";
import { fitLines, widestWord } from "./text-fit";
import { windowDrawing } from "./window-drawing";

/**
 * A document's blocks as pages, before there is a PDF.
 *
 * EVERYTHING IS A STRIP, which is a piece that is never cut: a line of text, a
 * row of a table, a figure. A page takes strips until one does not fit. The
 * rules a page has to keep are said on the strip rather than looked for
 * afterwards: a heading is `held` to what comes under it, so it never closes a
 * page alone, and a table's row carries the header to print again above it when
 * it is the first row of a new page.
 */

/** A4 upright, in points. */
export const PAGE = { width: 595.28, height: 841.89, side: 36, top: 36, foot: 42 } as const;
export const BODY_WIDTH = PAGE.width - PAGE.side * 2;
export const BODY_HEIGHT = PAGE.height - PAGE.top - PAGE.foot;

const LEADING = 1.34;
const BODY = 11;
const CELL = 10.5;
const CELL_PAD_X = 4;
const CELL_PAD_Y = 2;
const HEADINGS = { 1: { size: 15, gap: 14 }, 2: { size: 13, gap: 10 }, 3: { size: 11, gap: 7 } } as const;

interface Strip {
  readonly height: number;
  /** Clear space above it, which the top of a page swallows. */
  readonly gap: number;
  readonly ops: readonly PageOp[];
  /** Stays on the page of the strip after it. */
  readonly held?: boolean;
  /** Printed again above this strip where it opens a page. */
  readonly header?: Strip;
}

/** Strips one page should hold together, or `null` for a forced new page. */
type Run = { readonly strips: readonly Strip[]; readonly together: boolean } | null;

interface TextLook {
  readonly size: number;
  readonly weight: Weight;
  readonly color: string;
}

function linesOf(faces: Faces, text: string, width: number, look: TextLook): readonly string[] {
  return fitLines(faces.legible(text), width, faces.measure(look.weight, look.size));
}

/** The lines of one cell, placed from its top left corner. */
function lineOps(lines: readonly string[], x: number, y: number, look: TextLook, end?: { readonly faces: Faces; readonly right: number }): readonly PageOp[] {
  return lines.map((text, at) => ({
    kind: "text",
    x: end === undefined ? x : end.right - end.faces.measure(look.weight, look.size)(text),
    y: y + at * look.size * LEADING,
    text,
    ...look,
  }));
}

function textStrips(faces: Faces, text: string, look: TextLook, gap: number, held = false): readonly Strip[] {
  return linesOf(faces, text, BODY_WIDTH, look).map((line, at) => ({
    height: look.size * LEADING,
    gap: at === 0 ? gap : 0,
    ops: lineOps([line], 0, 0, look),
    held,
  }));
}

function headingStrips(faces: Faces, level: 1 | 2 | 3, text: string): readonly Strip[] {
  const { size, gap } = HEADINGS[level];
  const look: TextLook = { size, weight: "semibold", color: INK.text };
  const strips = textStrips(faces, text, look, gap, true);
  if (level === 3) return strips;
  if (level === 2) {
    return linesOf(faces, text, BODY_WIDTH - 16, look).map((line, at) => {
      const height = size * LEADING + 5;
      return {
        height,
        gap: at === 0 ? gap : 0,
        held: true,
        ops: [
          { kind: "rect", x: 0, y: 0, width: BODY_WIDTH, height, fill: INK.wash },
          { kind: "rect", x: 0, y: 0, width: 3, height, fill: INK.text },
          ...lineOps([line], 9, 2, look),
        ],
      };
    });
  }
  const last = strips[strips.length - 1];
  const rule: PageOp = {
    kind: "line",
    x1: 0,
    y1: last.height + 2,
    x2: BODY_WIDTH,
    y2: last.height + 2,
    width: 0.8,
    color: INK.text,
  };
  return [...strips.slice(0, -1), { ...last, height: last.height + 4, ops: [...last.ops, rule] }];
}

/** A bar down the side and a word in bold, which survives a black and white printer. */
function warningStrips(faces: Faces, text: string, checklist: boolean): readonly Strip[] {
  // Only a slot checklist carries a continuation message. A solid banner
  // marks the count even on a monochrome printer.
  if (checklist) {
    const look: TextLook = { size: 12, weight: "semibold", color: INK.wash };
    return linesOf(faces, text, BODY_WIDTH - 20, look).map((line, at) => ({
      height: 24,
      gap: at === 0 ? 12 : 0,
      held: true,
      ops: [
        { kind: "rect", x: 0, y: 0, width: BODY_WIDTH, height: 24, fill: INK.text },
        ...lineOps([line], 10, 4, look),
      ],
    }));
  }
  const look: TextLook = { size: BODY, weight: "semibold", color: INK.text };
  const lines = linesOf(faces, text, BODY_WIDTH - 14, look);
  const step = look.size * LEADING;
  return lines.map((line, at) => ({
    height: step + (at === lines.length - 1 ? 3 : 0) + (at === 0 ? 3 : 0),
    gap: at === 0 ? 6 : 0,
    held: at < lines.length - 1,
    ops: [
      {
        kind: "rect",
        x: 0,
        y: 0,
        width: 3,
        height: step + (at === lines.length - 1 ? 3 : 0) + (at === 0 ? 3 : 0),
        fill: INK.text,
      },
      ...lineOps([line], 10, at === 0 ? 3 : 0, look),
    ],
  }));
}

/**
 * How much wider than its text a column is drawn. A table is not stretched to
 * the page past this: a letter at one edge and its coordinate at the other are
 * read across a gap, and that is how a figure is taken from the wrong row.
 */
const MOST_COLUMN_ROOM = 44;

/** Fit headers first and share the remaining space in proportion to the text that needs it. */
function columnWidths(faces: Faces, table: Table, available: number): readonly number[] {
  const pad = CELL_PAD_X * 2;
  const head = faces.measure("semibold", CELL);

  const wants = table.columns.map((column, at) => {
    const body = faces.measure(table.stepList && at < 2 ? "semibold" : "regular", CELL);
    const cells = table.rows.map((row) => faces.legible(row[at] ?? ""));
    const wide = (text: string) => Math.max(0, ...text.split("\n").map(body));
    const full = pad + Math.max(head(column.header), ...cells.map(wide));
    // Reserve a complete header before letting a filename or the last
    // column's long chip name claim the space other columns need.
    const header = pad + head(column.header);
    const word = Math.max(0, ...cells.map((cell) => widestWord(cell, body)));
    const floor = Math.max(header, pad + Math.min(available * 0.18, word));
    return { full, header, floor };
  });
  const total = (key: "full" | "floor" | "header") => wants.reduce((sum, want) => sum + want[key], 0);
  const full = total("full");
  if (full <= available) {
    const room = Math.min(MOST_COLUMN_ROOM, (available - full) / wants.length);
    return wants.map((want) => want.full + room);
  }
  const key = total("floor") > available ? "header" : "floor";
  const minimum = total(key);
  if (minimum >= available) return wants.map((want) => (want[key] / minimum) * available);
  const share = (available - minimum) / (full - minimum);
  return wants.map((want) => want[key] + (want.full - want[key]) * share);
}

/**
 * One row, as one strip. A row taller than a whole page is the one that is cut,
 * by whole lines: the other answer is text printed off the paper.
 */
function rowStrips(
  faces: Faces,
  cells: readonly string[],
  widths: readonly number[],
  table: Table,
  look: TextLook,
  headed: boolean,
): readonly Strip[] {
  const step = look.size * LEADING;
  const across = widths.reduce((sum, width) => sum + width, 0);
  const units = table.columns.map(({ header }) => headed && /\((?:mm|µm)\)/.test(header));
  const looks = widths.map((_, at): TextLook =>
    table.stepList && at < 2 ? { ...look, weight: "semibold" } : look,
  );
  const lines = widths.map((width, at) => linesOf(faces, cells[at] ?? "", width - CELL_PAD_X * 2 + 0.01, looks[at]));
  const tallest = Math.max(1, ...lines.map((one) => one.length));
  const most = Math.floor((BODY_HEIGHT - 60) / step);
  const lefts = widths.map((_, at) => widths.slice(0, at).reduce((sum, width) => sum + width, 0));
  return Array.from({ length: Math.ceil(tallest / most) }, (_, part) => {
    const shown = lines.map((one) => one.slice(part * most, (part + 1) * most));
    const height = Math.max(1, ...shown.map((one) => one.length)) * step + CELL_PAD_Y * 2;
    return {
      height,
      gap: 0,
      ops: [
        ...(headed ? [{ kind: "rect" as const, x: 0, y: 0, width: across, height, fill: INK.wash }] : []),
        // A dark cell picks out each measurement column, including its
        // unit. This distinguishes the chip's mm from the pattern's µm.
        ...units.flatMap((unit, at): PageOp[] =>
          unit
            ? [{ kind: "rect", x: lefts[at], y: 0, width: widths[at], height, fill: INK.muted }]
            : [],
        ),
        ...shown.flatMap((one, at) =>
          lineOps(
            one,
            lefts[at] + CELL_PAD_X,
            CELL_PAD_Y,
            units[at]
              ? { ...looks[at], color: INK.wash }
              : looks[at],
            table.columns[at]?.align === "end" ? { faces, right: lefts[at] + widths[at] - CELL_PAD_X } : undefined,
          ),
        ),
        { kind: "line", x1: 0, y1: height, x2: across, y2: height, width: 0.5, color: INK.rule },
      ],
    };
  });
}

function tableStrips(faces: Faces, table: Table, available = BODY_WIDTH): readonly Strip[] {
  const widths = columnWidths(faces, table, available);
  const header: Strip = {
    ...rowStrips(faces, table.columns.map((column) => column.header), widths, table, { size: CELL, weight: "semibold", color: INK.text }, true)[0],
    gap: 5,
    held: true,
  };
  const rows = table.rows.flatMap((row) =>
    rowStrips(faces, row, widths, table, { size: CELL, weight: "regular", color: INK.text }, false),
  );
  return [header, ...rows.map((row) => ({ ...row, header }))];
}

const FACT_LABEL = 0.4;

/**
 * Named values two to a line, read across. One whose value would need more than
 * two lines in half the page takes the whole line instead.
 */
function factStrips(faces: Faces, facts: readonly Fact[]): readonly Strip[] {
  const labelLook: TextLook = { size: CELL, weight: "regular", color: INK.muted };
  const valueLook: TextLook = { size: CELL, weight: "semibold", color: INK.text };
  const half = BODY_WIDTH / 2;
  const labelWidth = half * FACT_LABEL;
  const valueLines = (value: string, width: number) => linesOf(faces, value, width - CELL_PAD_X * 2, valueLook);
  const wide = (fact: Fact) => valueLines(fact.value, half - labelWidth).length > 2;
  const rows: (readonly Fact[])[] = [];
  for (const fact of facts) {
    const last = rows[rows.length - 1];
    if (last !== undefined && last.length === 1 && !wide(last[0]) && !wide(fact)) {
      rows[rows.length - 1] = [last[0], fact];
    } else {
      rows.push([fact]);
    }
  }
  const step = CELL * LEADING;
  return rows.flatMap((row, index) => {
    const across = row.length === 1 && wide(row[0]) ? BODY_WIDTH : half;
    const cells = row.map((fact) => ({
      labels: linesOf(faces, fact.label, labelWidth - CELL_PAD_X * 2, labelLook),
      values: valueLines(fact.value, across - labelWidth),
    }));
    const most = Math.floor((BODY_HEIGHT - 60) / step);
    const tallest = Math.max(...cells.flatMap((cell) => [cell.labels.length, cell.values.length]));
    return Array.from({ length: Math.ceil(tallest / most) }, (_, part): Strip => {
      const shown = cells.map((cell) => ({
        labels: cell.labels.slice(part * most, (part + 1) * most),
        values: cell.values.slice(part * most, (part + 1) * most),
      }));
      const height = Math.max(1, ...shown.flatMap((cell) => [cell.labels.length, cell.values.length])) * step + CELL_PAD_Y * 2;
      return {
        height,
        gap: index === 0 && part === 0 ? 5 : 0,
        ops: [
          ...shown.flatMap((cell, at) => [
            ...lineOps(cell.labels, at * half + CELL_PAD_X, CELL_PAD_Y, labelLook),
            ...lineOps(cell.values, at * half + labelWidth + CELL_PAD_X, CELL_PAD_Y, valueLook),
          ]),
          { kind: "line", x1: 0, y1: height, x2: BODY_WIDTH, y2: height, width: 0.5, color: INK.rule },
        ],
      };
    });
  });
}

function titleStrips(faces: Faces, text: string, note: string | undefined): readonly Strip[] {
  return [
    ...textStrips(faces, text, { size: 18, weight: "semibold", color: INK.text }, 0, true),
    ...(note === undefined
      ? []
      : textStrips(faces, note, { size: BODY, weight: "regular", color: INK.muted }, 2, true)),
  ];
}

function stripsOf(faces: Faces, block: Exclude<DocBlock, { kind: "together" | "pageBreak" }>): readonly Strip[] {
  switch (block.kind) {
    case "title":
      return titleStrips(faces, block.text, block.note);
    case "heading":
      return headingStrips(faces, block.level, block.text);
    case "facts":
      return factStrips(faces, block.facts);
    case "table":
      return tableStrips(faces, block);
    case "text":
      return textStrips(
        faces,
        block.text,
        block.tone === "meta"
          ? { size: CELL, weight: "regular", color: INK.muted }
          : { size: BODY, weight: "regular", color: INK.text },
        5,
      );
    case "warning":
      return warningStrips(faces, block.text, block.whenCut !== undefined);
    case "figure": {
      const { height, ops, captions } = windowDrawing(block.figure, BODY_WIDTH, faces);
      const look = { size: CELL, weight: "semibold", color: INK.text } as const;
      return [...captions.flatMap((name) => textStrips(faces, name, look, 2)), { height, ops, gap: 6 }];
    }
  }
}

/** A Job's two short coordinate tables can share a row. Keep the stacked
 * layout for long values, extra columns, or tables that need another page. */
function pairedTables(faces: Faces, blocks: readonly DocBlock[]): Strip | null {
  const gap = 18;
  const width = (BODY_WIDTH - gap) / 2;
  const ops: PageOp[] = [];
  let height = 0;
  for (const [at, block] of blocks.entries()) {
    if (block.kind !== "together" || block.blocks.length !== 2) return null;
    const [title, table] = block.blocks;
    if (title.kind !== "heading" || table.kind !== "table" || table.columns.length > 3) return null;
    const strips = [...stripsOf(faces, title), ...tableStrips(faces, table, width)];
    let y = 0;
    for (const strip of strips) {
      if (strip.height > CELL * LEADING + CELL_PAD_Y * 2 + 0.01) return null;
      if (y > 0) y += strip.gap;
      for (const op of strip.ops) ops.push(shifted(op, at * (width + gap), y));
      y += strip.height;
    }
    height = Math.max(height, y);
  }
  return height <= BODY_HEIGHT ? { height, gap: HEADINGS[3].gap, ops } : null;
}

/**
 * Blocks as runs. A `together` inside a `together` stays one run of its own
 * where the outer one is too tall for a page, which is how a step longer than a
 * page still keeps each of its tables whole.
 */
function runsOf(faces: Faces, blocks: readonly DocBlock[]): readonly Run[] {
  return blocks.flatMap((block, at): readonly Run[] => {
    if (block.kind === "facts" && blocks[at - 1]?.kind === "table") {
      // Keep the slot facts visually separate from the list of checks.
      const strips = factStrips(faces, block.facts).map((strip, index) => index ? strip : { ...strip, gap: 22 });
      return [{ strips, together: false }];
    }
    if (block.kind === "pageBreak") return [null];
    if (block.kind !== "together") return [{ strips: stripsOf(faces, block), together: false }];
    if (block.pairTables) {
      const pair = pairedTables(faces, block.blocks);
      if (pair) return [{ strips: [pair], together: true }];
    }
    const inner = runsOf(faces, block.blocks);
    const strips = inner.flatMap((run) => run?.strips ?? []);
    return heightOf(strips) <= BODY_HEIGHT && !inner.includes(null) ? [{ strips, together: true }] : inner;
  });
}

/** How tall strips are at the top of a page, where the first one's gap is swallowed. */
function heightOf(strips: readonly Strip[]): number {
  return strips.reduce((sum, strip, at) => sum + strip.height + (at === 0 ? 0 : strip.gap), 0);
}

/** The strips cut where a page may end: after one that is not held, and nowhere inside a run kept together. */
function chunksOf(runs: readonly Run[]): readonly (readonly Strip[] | null)[] {
  const chunks: (readonly Strip[] | null)[] = [];
  let open: readonly Strip[] = [];
  const close = () => {
    if (open.length > 0) chunks.push(open);
    open = [];
  };
  for (const run of runs) {
    if (run === null) {
      close();
      chunks.push(null);
      continue;
    }
    for (const [at, strip] of run.strips.entries()) {
      open = [...open, strip];
      const last = at === run.strips.length - 1;
      if (!strip.held && (last || !run.together)) close();
    }
  }
  close();
  return chunks;
}

/**
 * What a chunk taller than a page is let go as: cut after every strip that is
 * not held to the next, so a heading still keeps its table's first row, and into
 * single strips where even that is more than a page.
 */
function loosened(chunk: readonly Strip[]): readonly (readonly Strip[])[] {
  if (heightOf(chunk) <= BODY_HEIGHT) return [chunk];
  const parts = chunksOf([{ strips: chunk, together: false }]).filter((part) => part !== null);
  return parts.flatMap((part) => (heightOf(part) <= BODY_HEIGHT ? [part] : part.map((strip) => [strip])));
}

/**
 * The blocks with every warning that has something to say of the block under it
 * saying it, where the two do not end on one page.
 *
 * ASKED OF THE LAYOUT AND NOT COUNTED IN ROWS, by laying out the document up to
 * each of the two and comparing their pages: how many rows a page holds depends
 * on how the names in them break.
 */
function withCutsSaid(blocks: readonly DocBlock[], faces: Faces): readonly DocBlock[] {
  return blocks.reduce<readonly DocBlock[]>((said, block, at) => {
    if (block.kind !== "warning" || block.whenCut === undefined || at + 1 >= blocks.length) return [...said, block];
    const pagesTo = (upTo: readonly DocBlock[]) => pagesOfBlocks(upTo, faces).length;
    const upTo = [...said, block];
    return pagesTo(upTo) === pagesTo([...upTo, blocks[at + 1]])
      ? upTo
      : [...said, { ...block, text: `${block.text} ${block.whenCut}` }];
  }, []);
}

/** The strips of a document on their pages, in page coordinates. */
export function pagesOf(document: PdfDocument, faces: Faces): readonly (readonly PageOp[])[] {
  return pagesOfBlocks(withCutsSaid(document.blocks, faces), faces);
}

function pagesOfBlocks(blocks: readonly DocBlock[], faces: Faces): readonly (readonly PageOp[])[] {
  const pages: PageOp[][] = [[]];
  let y = 0;
  const put = (strip: Strip) => {
    const top = y === 0 ? 0 : y + strip.gap;
    const page = pages[pages.length - 1];
    for (const op of strip.ops) page.push(shifted(op, PAGE.side, PAGE.top + top));
    y = top + strip.height;
  };
  const turn = () => {
    if (y === 0) return;
    pages.push([]);
    y = 0;
  };
  for (const chunk of chunksOf(runsOf(faces, blocks))) {
    if (chunk === null) {
      turn();
      continue;
    }
    const fits = (strips: readonly Strip[]) =>
      y + (y === 0 ? 0 : strips[0].gap) + heightOf(strips) <= BODY_HEIGHT;
    for (const part of loosened(chunk)) {
      if (!fits(part)) turn();
      if (y === 0 && part[0].header !== undefined) put(part[0].header);
      part.forEach(put);
    }
  }
  return pages;
}

/** The foot of every page: what the document is, and where in it this page falls. */
export function footerOps(name: string, page: number, pages: number, faces: Faces): readonly PageOp[] {
  const look = { size: 8, weight: "regular" as const, color: INK.muted };
  const measure = faces.measure("regular", look.size);
  const count = `${page} / ${pages}`;
  const right = PAGE.side + BODY_WIDTH;
  const y = PAGE.height - PAGE.foot + 16;
  const room = BODY_WIDTH - measure(count) - 20;
  const lines = fitLines(faces.legible(name), room, measure);
  return [
    { kind: "line", x1: PAGE.side, y1: y - 5, x2: right, y2: y - 5, width: 0.5, color: INK.rule },
    { kind: "text", x: PAGE.side, y, text: lines.length === 1 ? lines[0] : `${lines[0]}…`, ...look },
    { kind: "text", x: right - measure(count), y, text: count, ...look },
  ];
}
