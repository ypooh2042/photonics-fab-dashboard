import type { Measure } from "./text-fit";

/**
 * One thing put on a page, in points from its top left corner.
 *
 * What `layout.ts` answers with and all `render.ts` can draw, so where
 * everything falls is settled, and tested, before a PDF exists.
 */
export type PageOp =
  | {
      readonly kind: "text";
      readonly x: number;
      /** The top of the line, not its baseline. */
      readonly y: number;
      readonly text: string;
      readonly size: number;
      readonly weight: Weight;
      readonly color: string;
    }
  | {
      readonly kind: "line";
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly width: number;
      readonly color: string;
      readonly dash?: readonly number[];
    }
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly fill?: string;
      readonly stroke?: { readonly width: number; readonly color: string; readonly dash?: readonly number[] };
    }
  /** Draws nothing outside its own rectangle. */
  | {
      readonly kind: "clip";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly ops: readonly PageOp[];
    };

export type Weight = "regular" | "semibold";

/** The two faces a document is set in, as much of them as laying it out needs. */
export interface Faces {
  readonly measure: (weight: Weight, size: number) => Measure;
  /** The text with every character the faces cannot draw spelled out instead. */
  readonly legible: (text: string) => string;
}

/** Black, and three greys that stay apart on a black and white printer. */
export const INK = { text: "#111111", muted: "#555555", rule: "#bbbbbb", wash: "#eeeeee" } as const;

/** The same thing further down the page. */
export function shifted(op: PageOp, dx: number, dy: number): PageOp {
  switch (op.kind) {
    case "line":
      return { ...op, x1: op.x1 + dx, x2: op.x2 + dx, y1: op.y1 + dy, y2: op.y2 + dy };
    case "clip":
      return { ...op, x: op.x + dx, y: op.y + dy, ops: op.ops.map((inner) => shifted(inner, dx, dy)) };
    default:
      return { ...op, x: op.x + dx, y: op.y + dy };
  }
}
