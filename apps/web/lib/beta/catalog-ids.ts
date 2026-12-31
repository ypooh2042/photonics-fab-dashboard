import type Database from "better-sqlite3";
import { CATALOG_AUDIT_ENTITY } from "./audit";
import type { CatalogOptionId } from "./step-registry";

/**
 * The next number for a catalog entry and for the picture one carries, never one
 * that has been used.
 *
 * SQLite would give the highest erased number to the next row. A form, an armed
 * delete or a picture's link opened over the erased row would then be about the
 * new one, and so would an id in the trail. Every erase and every replaced
 * picture leaves its number in audit_log, so the two maxima together are past
 * all of them. AUTOINCREMENT would say the same thing and needs both tables
 * rebuilt under the foreign keys that point at them.
 *
 * What was erased before the catalog kept a trail left no number anywhere, so
 * one of those can still be used again once. No open form holds one: a page from
 * then sends no version, which readSeenEntry refuses.
 *
 * Called inside the transaction that inserts, so nobody takes the number between
 * the two.
 */
export function nextEntryId(db: Database.Database): CatalogOptionId {
  const { next } = db
    .prepare(
      `SELECT 1 + MAX(
                COALESCE((SELECT MAX(id) FROM step_catalog_options), 0),
                COALESCE((SELECT MAX(entity_id) FROM audit_log WHERE entity_type = ?), 0)
              ) AS next`,
    )
    .get(CATALOG_AUDIT_ENTITY) as { next: number };
  return next as CatalogOptionId;
}

/** json_extract throws over text that is not JSON, so json_valid goes first. */
const PICTURE_OF = (column: string) =>
  `COALESCE(CASE WHEN json_valid(${column}) THEN json_extract(${column}, '$.pictureFileId') END, 0)`;

export function nextPictureId(db: Database.Database): number {
  const { next } = db
    .prepare(
      `SELECT 1 + MAX(
                COALESCE((SELECT MAX(id) FROM catalog_files), 0),
                COALESCE((SELECT MAX(MAX(${PICTURE_OF("before_json")}, ${PICTURE_OF("after_json")}))
                            FROM audit_log WHERE entity_type = ?), 0)
              ) AS next`,
    )
    .get(CATALOG_AUDIT_ENTITY) as { next: number };
  return next;
}
