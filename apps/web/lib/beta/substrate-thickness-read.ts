import type Database from "better-sqlite3";
import { prepThicknessUm } from "./substrate-thickness";

/**
 * A chip's substrate thickness off its nearest chip prep before `position`, or
 * its last one where no position is given, or null.
 *
 * READ OFF THE PREP STEP AND NOT `chips.substrate`. That column is what the chip
 * was started on and is NULL on chips older than 0046; the prep step is where
 * the designer states and corrects it.
 *
 * It imports none of flows.ts, slots.ts or bookings.ts, so booking-guards.ts may
 * use it.
 */
export function readSubstrateThicknessUm(
  db: Database.Database,
  chipId: number,
  position: number | null,
): number | null {
  const row = db
    .prepare(
      `SELECT p.planned_params, o.details_json
         FROM flow_steps p
         LEFT JOIN step_catalog_options o
           ON o.id = json_extract(p.planned_materials, '$.substrate.optionId')
          AND o.catalog_key = 'substrate'
        WHERE p.chip_id = ? AND p.step_type = 'chip_prep' AND (? IS NULL OR p.position < ?)
        ORDER BY p.position DESC LIMIT 1`,
    )
    .get(chipId, position, position) as
    | { planned_params: string; details_json: string | null }
    | undefined;
  return row === undefined
    ? null
    : prepThicknessUm(
        JSON.parse(row.planned_params),
        row.details_json === null ? null : JSON.parse(row.details_json),
      );
}
