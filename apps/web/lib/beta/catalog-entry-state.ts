import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { CATALOG_AUDIT_ENTITY, recordCatalogAudit, type CatalogAuditAction } from "./audit";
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
  /** The stored picture's sha256. */
  readonly picture: string | null;
  /** Its catalog_files id, in the trail so that nextPictureId never gives it to another picture. */
  readonly pictureFileId: number | null;
  readonly retiredAt: string | null;
  /**
   * What the entries this one points at were called when it was read. A row that
   * is erased later takes its name with it, and the trail still has to say it.
   */
  readonly names: Readonly<Record<string, { readonly label: string; readonly labelEn: string | null }>>;
}

/** What the entry itself says. The names belong to other rows, and renaming one of those is no change to this one. */
type EntryContent = Omit<CatalogEntryState, "names">;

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
  picture_file_id: number | null;
  last_change: number | null;
}

const SELECT_STATE = `
  SELECT o.id, o.catalog_key, o.label, o.label_en, o.details_json, o.spin_curve_json, o.retired_at,
         (SELECT json_group_array(resist_option_id)
            FROM developer_resists WHERE developer_option_id = o.id) AS paired_json,
         f.sha256 AS picture, f.id AS picture_file_id, c.last_change
    FROM step_catalog_options o
    LEFT JOIN catalog_files f ON f.option_id = o.id
    LEFT JOIN (SELECT entity_id, MAX(id) AS last_change
                 FROM audit_log WHERE entity_type = '${CATALOG_AUDIT_ENTITY}' GROUP BY entity_id) c
      ON c.entity_id = o.id`;

function contentFrom(row: StateRow): EntryContent {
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
    pictureFileId: row.picture_file_id,
    retiredAt: row.retired_at,
  };
}

function stateFrom(db: Database.Database, row: StateRow): CatalogEntryState {
  const content = contentFrom(row);
  return { ...content, names: namesIn(db, content) };
}

/** The entry as it stands, archived or not, or null when no row has this id. */
export function readEntryState(db: Database.Database, id: CatalogOptionId): CatalogEntryState | null {
  const row = db.prepare(`${SELECT_STATE} WHERE o.id = ?`).get(id) as StateRow | undefined;
  return row === undefined ? null : stateFrom(db, row);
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
 * A FINGERPRINT OF WHAT THE ENTRY SAYS TOGETHER WITH THE ID OF ITS LAST
 * audit_log LINE, because each misses what the other sees. A migration or a
 * script writes no line, and the content still moves. An entry changed and then
 * changed back, or archived and brought back by its name, says what it said
 * before, and only the line's id has moved: the reader of the old form has not
 * seen that somebody decided to put it back. A save that changes nothing writes
 * no line, so it still leaves every open form good.
 */
export type CatalogEntryVersion = string;

function versionOf(row: StateRow): CatalogEntryVersion {
  const content = canonical({ id: row.id, lastChange: row.last_change, ...contentFrom(row) });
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
  if (row.retired_at !== null) throw new AccountError("not_found");
  return stateFrom(db, row);
}

/** Every option id the entry points at: in a box, a stage, a selectivity row or the pairing. */
function idsNamedBy(state: EntryContent): readonly number[] {
  const walk = (value: unknown): readonly number[] => {
    if (Array.isArray(value)) return value.flatMap(walk);
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([key, held]) =>
      key === "optionId" && typeof held === "number" ? [held] : walk(held),
    );
  };
  return [...new Set([...walk(state.details), ...state.pairedResistIds])];
}

function namesIn(db: Database.Database, content: EntryContent): CatalogEntryState["names"] {
  const name = db.prepare("SELECT id, label, label_en AS labelEn FROM step_catalog_options WHERE id = ?");
  return Object.fromEntries(
    idsNamedBy(content).flatMap((id) => {
      const row = name.get(id) as CatalogRowName | undefined;
      return row === undefined ? [] : [[String(id), { label: row.label, labelEn: row.labelEn }]];
    }),
  );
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
    before: before === null ? null : { ...before },
    after: after === null ? null : { ...after },
  });
}
