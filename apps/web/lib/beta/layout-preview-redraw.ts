import { readFile } from "node:fs/promises";
import type Database from "better-sqlite3";
import { analyzeLayout } from "./layout-analysis";
import { previewPngOf, replaceLayoutPreview, type PreviewRedrawRow, type RetiredPreview } from "./layouts";

/**
 * What one layout's turn of scripts/redraw-layout-preview.ts came to.
 *
 * `has_png` is the idempotent arm: a layout that already has the preview a
 * card may draw is left alone without its GDS being read, unless the run was
 * told to redraw anyway. `no_png` and `unreadable` are the two ways a turn ends
 * with nothing written, and the run counts them as failures.
 */
export type RedrawOutcome =
  | { readonly kind: "has_png"; readonly fileId: number }
  | { readonly kind: "would_store"; readonly bytes: number }
  | {
      readonly kind: "stored";
      readonly bytes: number;
      readonly fileId: number;
      readonly retired: RetiredPreview;
    }
  | { readonly kind: "no_png" }
  | { readonly kind: "unreadable"; readonly reason: string };

export interface RedrawOptions {
  /** Redraw a layout that already has a PNG preview, for a change in how the analyzer frames one. */
  readonly force: boolean;
  /** Call the analyzer and report the bytes, and write nothing. */
  readonly dryRun: boolean;
}

/**
 * Redraws one ready layout's preview out of its stored GDS.
 *
 * Only the preview moves. The analysis also answers layers, an extent and a
 * pattern document, and none of them is written: they are already on the row,
 * and the question this answers is what the card draws, not what the layout
 * is. `ready` stays `ready`.
 */
export async function redrawLayoutPreview(
  db: Database.Database,
  layout: PreviewRedrawRow,
  options: RedrawOptions,
): Promise<RedrawOutcome> {
  if (layout.previewKind === "png" && layout.previewFileId !== null && !options.force) {
    return { kind: "has_png", fileId: layout.previewFileId };
  }

  let png: Buffer | null;
  try {
    png = previewPngOf(await analyzeLayout(await readFile(layout.gdsPath), layout.originalFilename));
  } catch (error) {
    return { kind: "unreadable", reason: error instanceof Error ? error.message : String(error) };
  }
  if (png === null) return { kind: "no_png" };
  if (options.dryRun) return { kind: "would_store", bytes: png.byteLength };

  const { fileId, retired } = replaceLayoutPreview(db, layout, png);
  return { kind: "stored", bytes: png.byteLength, fileId, retired };
}
