import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { recordCatalogAudit, type CatalogAuditAction } from "./audit";
import { readStoredDetails, type CatalogRowName } from "./catalog-details";
import { AccountError } from "./errors";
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
  created_at: string;
  paired_json: string;
  picture: string | null;
}

const SELECT_STATE = `
  SELECT o.id, o.catalog_key, o.label, o.label_en, o.details_json, o.spin_curve_json, o.retired_at, o.created_at,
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

/**
 * Which state of an entry a form was opened on, as the one value the page sends
 * back with a save, a delete or a picture.
 *
 * A FINGERPRINT OF WHAT THE ENTRY SAYS AND NOT THE ID OF ITS LAST audit_log
 * LINE, which was the other candidate. The trail has no line for every way an
 * entry moves: erasing a resist takes it out of a developer's pairing by the
 * cascade, and a migration or a script writes no line at all, so a form open
 * over either would have passed. The content cannot miss one. `created_at` is
 * in it because SQLite gives an erased entry's id to the next one registered,
 * and two entries a form confuses that way were registered at different times.
 * An entry changed and then changed back reads as unchanged, which is right:
 * nobody's edit is lost by saving over it.
 */
export type CatalogEntryVersion = string;

function versionOf(row: StateRow): CatalogEntryVersion {
  const content = canonical({ id: row.id, createdAt: row.created_at, ...stateFrom(row) });
  return createHash("sha256").update(content).digest("hex").slice(0, 32);
}

/** The version of every entry on the list, for the page that opens the forms. */
export function listedEntryVersions(db: Database.Database): ReadonlyMap<number, CatalogEntryVersion> {
  const rows = db.prepare(`${SELECT_STATE} WHERE o.retired_at IS NULL`).all() as StateRow[];
  return new Map(rows.map((row) => [row.id, versionOf(row)]));
}

/** One entry's version, archived or not, or null when no row has this id. */
export function entryVersion(db: Database.Database, id: CatalogOptionId): CatalogEntryVersion | null {
  const row = db.prepare(`${SELECT_STATE} WHERE o.id = ?`).get(id) as StateRow | undefined;
  return row === undefined ? null : versionOf(row);
}

/**
 * The entry a command is about, once it is the one its form was opened on.
 *
 * Called inside the transaction that writes, so nothing can move between the
 * comparison and the write. A request with no version came from a window opened
 * before the site asked for one, and its page can only be refreshed; a version
 * that no longer matches is somebody else's change, and a row that is gone is
 * the same answer, because a delete is a change too.
 */
export function readSeenEntry(
  db: Database.Database,
  id: CatalogOptionId,
  seen: CatalogEntryVersion | undefined,
): CatalogEntryState {
  if (seen === undefined) throw new AccountError("stale_state", { optionId: id });
  const row = db.prepare(`${SELECT_STATE} WHERE o.id = ?`).get(id) as StateRow | undefined;
  if (row === undefined || versionOf(row) !== seen) {
    throw new AccountError("catalog_entry_changed", { optionId: id });
  }
  const state = stateFrom(row);
  if (state.retiredAt !== null) throw new AccountError("not_found");
  return state;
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
