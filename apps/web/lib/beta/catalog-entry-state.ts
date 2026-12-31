import type Database from "better-sqlite3";
import { recordCatalogAudit, type CatalogAuditAction } from "./audit";
import { readStoredDetails, type CatalogRowName } from "./catalog-details";
import type { CatalogEditorCaller } from "./session";
import { isCatalogKey, type CatalogDetails, type CatalogKey, type CatalogOptionId } from "./step-registry";

/**
 * Everything one catalog entry says, as one value two of them can be compared by.
 *
 * step-catalog.ts and catalog-files.ts both change an entry and neither holds
 * all of it: the first writes the row and the pairing, the second the picture.
 * What the trail records and what counts as a change are asked of the whole
 * entry, so the whole entry is read here.
 */
export interface CatalogEntryState {
  readonly catalogKey: CatalogKey;
  readonly label: string;
  readonly labelEn: string | null;
  readonly details: CatalogDetails;
  readonly pairedResistIds: readonly number[];
  readonly spinCurve: unknown;
  /** The stored picture's sha256. Not its catalog_files id, which SQLite hands to the next picture when the newest one is replaced. */
  readonly picture: string | null;
  readonly retiredAt: string | null;
}

interface StateRow {
  id: number;
  catalog_key: string;
  label: string;
  label_en: string | null;
  details_json: string;
  spin_curve_json: string | null;
  retired_at: string | null;
  paired_json: string;
  picture: string | null;
}

const SELECT_STATE = `
  SELECT o.id, o.catalog_key, o.label, o.label_en, o.details_json, o.spin_curve_json, o.retired_at,
         (SELECT json_group_array(resist_option_id)
            FROM developer_resists WHERE developer_option_id = o.id) AS paired_json,
         (SELECT sha256 FROM catalog_files WHERE option_id = o.id) AS picture
    FROM step_catalog_options o`;

function stateFrom(row: StateRow): CatalogEntryState {
  if (!isCatalogKey(row.catalog_key)) {
    throw new Error(`step_catalog_options ${row.id} carries the unknown catalog key ${row.catalog_key}`);
  }
  return {
    catalogKey: row.catalog_key,
    label: row.label,
    labelEn: row.label_en,
    details: readStoredDetails(row.catalog_key, JSON.parse(row.details_json)),
    pairedResistIds: [...(JSON.parse(row.paired_json) as number[])].sort((left, right) => left - right),
    spinCurve: row.spin_curve_json === null ? null : JSON.parse(row.spin_curve_json),
    picture: row.picture,
    retiredAt: row.retired_at,
  };
}

/** The entry as it stands, archived or not, or null when no row has this id. */
export function readEntryState(db: Database.Database, id: CatalogOptionId): CatalogEntryState | null {
  const row = db.prepare(`${SELECT_STATE} WHERE o.id = ?`).get(id) as StateRow | undefined;
  return row === undefined ? null : stateFrom(row);
}

/**
 * JSON with every object's keys in one order. details_json keeps the order a
 * form happened to send, and json_patch on a revival makes another, so two equal
 * entries can be spelled two ways.
 */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, held: unknown) =>
    typeof held === "object" && held !== null && !Array.isArray(held)
      ? Object.fromEntries([...Object.entries(held)].sort(([left], [right]) => (left < right ? -1 : 1)))
      : held,
  );
}

/** Every option id the entry points at: in a box, a stage, a selectivity row or the pairing. */
function idsNamedBy(state: CatalogEntryState): readonly number[] {
  const walk = (value: unknown): readonly number[] => {
    if (Array.isArray(value)) return value.flatMap(walk);
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([key, held]) =>
      key === "optionId" && typeof held === "number" ? [held] : walk(held),
    );
  };
  return [...new Set([...walk(state.details), ...state.pairedResistIds])];
}

/**
 * The entry as the trail keeps it, with the names of what it points at beside
 * the ids. An erased entry's id goes to the next one registered, so an id read
 * back a year later may name something else.
 */
function recorded(db: Database.Database, state: CatalogEntryState): Record<string, unknown> {
  const name = db.prepare("SELECT id, label, label_en AS labelEn FROM step_catalog_options WHERE id = ?");
  const names = Object.fromEntries(
    idsNamedBy(state).flatMap((id) => {
      const row = name.get(id) as CatalogRowName | undefined;
      return row === undefined ? [] : [[String(id), { label: row.label, labelEn: row.labelEn }]];
    }),
  );
  return { ...state, names };
}

/**
 * Writes one change into the trail, and nothing when the entry reads the same on
 * both sides. Called inside the transaction that made the change, so neither
 * stands without the other.
 */
export function recordEntryChange(
  db: Database.Database,
  editor: CatalogEditorCaller,
  id: CatalogOptionId,
  action: CatalogAuditAction,
  before: CatalogEntryState | null,
  after: CatalogEntryState | null,
): void {
  if (canonical(before) === canonical(after)) return;
  recordCatalogAudit(db, { kind: "user", userId: editor.userId }, {
    action,
    entryId: id,
    before: before === null ? null : recorded(db, before),
    after: after === null ? null : recorded(db, after),
  });
}
