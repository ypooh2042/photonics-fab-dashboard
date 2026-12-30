import type { WindowFigure } from "./window-figure";

/**
 * What a printed document says, before anything decides where on a page it goes.
 *
 * The three documents of this feature are each built as one of these, and that
 * is what their tests read: which facts are printed, in whose words, and which
 * are left out. `layout.ts` turns one into pages and `render.ts` into a file.
 *
 * The reader's language and units are settled here. The layout can highlight
 * a measurement header but does not translate it or convert its values.
 */

/** One named value, `작업 전류` and `5 nA`. */
export interface Fact {
  readonly label: string;
  readonly value: string;
}

export interface Column {
  readonly header: string;
  /** `end` for a column of figures, which are read down their last digit. */
  readonly align?: "start" | "end";
}

export interface Table {
  /** Emphasise the step number and process in the opening list. */
  readonly stepList?: boolean;
  readonly columns: readonly Column[];
  readonly rows: readonly (readonly string[])[];
}

export type DocBlock =
  | { readonly kind: "title"; readonly text: string; readonly note?: string }
  /** 1 opens a part of the document, 2 a step or a Job, 3 a table. */
  | { readonly kind: "heading"; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: "facts"; readonly facts: readonly Fact[] }
  | ({ readonly kind: "table" } & Table)
  | { readonly kind: "text"; readonly text: string; readonly tone?: "body" | "meta" }
  /** Something the reader has to act on or know before they work from the page. */
  | {
      readonly kind: "warning";
      readonly text: string;
      /** Said after the text where the block that follows does not end on the same page. */
      readonly whenCut?: string;
    }
  | { readonly kind: "figure"; readonly figure: WindowFigure }
  /** Kept on one page where one page can hold it. */
  | { readonly kind: "together"; readonly blocks: readonly DocBlock[]; readonly pairTables?: boolean }
  | { readonly kind: "pageBreak" };

export interface PdfDocument {
  /** What the document is, printed at the foot of every page and set as the file's own title. */
  readonly name: string;
  readonly blocks: readonly DocBlock[];
}

/** Every block, with the ones inside a `together` lifted out. */
export function flatBlocks(blocks: readonly DocBlock[]): readonly DocBlock[] {
  return blocks.flatMap((block) => (block.kind === "together" ? flatBlocks(block.blocks) : [block]));
}

/** `facts` as a block, or nothing where every one of them was empty. */
export function factsBlock(facts: readonly (Fact | null)[]): readonly DocBlock[] {
  const said = facts.filter((fact) => fact !== null && fact.value !== "") as readonly Fact[];
  return said.length === 0 ? [] : [{ kind: "facts", facts: said }];
}

/**
 * A table without the columns no row answers, or nothing where there is no row.
 *
 * An empty column is a heading over a blank strip, and a reader working from
 * paper cannot tell a blank nobody filled from one that failed to print.
 */
export function tableBlock(table: Table): readonly DocBlock[] {
  if (table.rows.length === 0) return [];
  const kept = table.columns.map((_, at) => table.rows.some((row) => row[at] !== ""));
  return [
    {
      kind: "table",
      ...(table.stepList ? { stepList: true } : {}),
      columns: table.columns.filter((_, at) => kept[at]),
      rows: table.rows.map((row) => row.filter((_, at) => kept[at])),
    },
  ];
}
