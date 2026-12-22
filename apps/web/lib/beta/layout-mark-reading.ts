import { readFile } from "node:fs/promises";
import type Database from "better-sqlite3";
import { analyzeLayout } from "./layout-analysis";
import { recordAlignMarks, type MarkReadingRow } from "./layouts";

/**
 * What one layout's turn of scripts/read-align-marks.ts came to. `no_marks`
 * and `unreadable` end with nothing written, and the run counts them as
 * failures; `already_read` is a row filled since it was selected.
 */
export type MarkReadingOutcome =
  | { readonly kind: "would_store"; readonly count: number }
  | { readonly kind: "stored"; readonly count: number }
  | { readonly kind: "already_read" }
  | { readonly kind: "no_marks" }
  | { readonly kind: "unreadable"; readonly reason: string };

/**
 * Reads one ready layout's alignment marks out of its stored GDS through
 * `/analyze`, and writes only 0061's column. The analysis also answers layers,
 * an extent and drawings; they are already on the row and none is written.
 */
export async function readLayoutMarks(
  db: Database.Database,
  layout: MarkReadingRow,
  options: { readonly dryRun: boolean },
): Promise<MarkReadingOutcome> {
  let marks;
  try {
    marks = (await analyzeLayout(await readFile(layout.gdsPath), layout.originalFilename)).align_marks;
  } catch (error) {
    return { kind: "unreadable", reason: error instanceof Error ? error.message : String(error) };
  }
  if (marks === undefined) return { kind: "no_marks" };
  if (options.dryRun) return { kind: "would_store", count: marks.length };
  return recordAlignMarks(db, layout.id, marks) ? { kind: "stored", count: marks.length } : { kind: "already_read" };
}
