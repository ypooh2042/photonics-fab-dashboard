import { z } from "zod";
import { getDb } from "@/lib/db";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { CATALOG_AUDIT_ENTITY, type CatalogAuditAction } from "./audit";
import { detailFieldsOf } from "./catalog-details";
import { readStoredChoice } from "./choice";
import type { RenderField } from "./flow-fields";
import { formatLabTime } from "./lab-time";
import { nameListedChoice } from "./material-view";
import { displayNameFor } from "./person-name";
import type { CatalogEditorCaller } from "./session";
import {
  CATALOG_LABELS,
  catalogKeySchema,
  catalogKeysOfRole,
  labelFor,
  type CatalogKey,
  type CatalogRole,
} from "./step-registry";

/**
 * The trail audit.ts writes for the catalog, as the lines under each tab.
 *
 * A stored payload is history: a field may have left the table since, and a row
 * may have been written by hand. So nothing here throws over one. A side that
 * does not read contributes nothing, and the line says as much as is left.
 */

export const CATALOG_HISTORY_LIMIT = 50;

const ACTION_WORDS: Readonly<Record<CatalogAuditAction, DictKey>> = {
  "catalog_entry.added": "betaCatalogHistoryAdded",
  "catalog_entry.revived": "betaCatalogHistoryRevived",
  "catalog_entry.edited": "betaCatalogHistoryEdited",
  "catalog_entry.archived": "betaCatalogHistoryArchived",
  "catalog_entry.erased": "betaCatalogHistoryErased",
  "catalog_entry.pictured": "betaCatalogHistoryPictured",
};

const nameSchema = z.object({ label: z.string(), labelEn: z.string().nullable().catch(null) });

const sideSchema = z.object({
  catalogKey: catalogKeySchema,
  label: z.string().min(1).nullable().catch(null),
  labelEn: z.string().nullable().catch(null),
  details: z.record(z.string(), z.unknown()).catch({}),
  pairedResistIds: z.unknown().optional(),
  spinCurve: z.unknown().optional(),
  names: z.record(z.string(), nameSchema).catch({}),
});

type Side = z.infer<typeof sideSchema>;

function readSide(json: string | null): Side | null {
  if (json === null) return null;
  try {
    const parsed = sideSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** One change, in the reader's language and ready to print. */
export interface CatalogHistoryLine {
  readonly id: number;
  readonly when: string;
  readonly who: string;
  readonly what: string;
  /** The catalog the entry is in, as this page heads it. */
  readonly catalog: string;
  /** What the entry was called once the change was made. */
  readonly entry: string;
  /**
   * What the change moved, one phrase per box. An edit has these, and so does a
   * revival, whose form writes the other boxes too. A registration and an erase
   * have one side, and a picture or an archive moves nothing a box holds.
   */
  readonly changes: readonly string[];
}

const absent = (value: unknown) => value === undefined || value === null;

/** Key order aside, because details keep whatever order they were sent in. */
function same(left: unknown, right: unknown): boolean {
  if (absent(left) && absent(right)) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return left === right;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) =>
    same((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  );
}

/**
 * One box's value in the words its form uses, or null for a box that holds a
 * list, whose change is said and not spelled out.
 */
function wordOf(
  field: RenderField,
  side: Side,
  lang: Lang,
  t: (key: DictKey) => string,
): string | null {
  const value = side.details[field.key];
  if (field.kind === "flag") return t(value === true ? "betaCatalogHistoryTicked" : "betaCatalogHistoryUnticked");
  if (absent(value)) return t("betaCatalogHistoryBlank");
  if (field.kind === "choice") {
    const choice = readStoredChoice(value);
    if (choice === null) return null;
    return nameListedChoice((id) => side.names[String(id)], lang, t)(choice);
  }
  if (field.kind === "pick") {
    const pick = field.picks.find((held) => held.value === value);
    if (pick !== undefined) return t(pick.label);
  }
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function changesBetween(
  before: Side,
  after: Side,
  lang: Lang,
  t: (key: DictKey) => string,
): readonly string[] {
  const moved = (caption: DictKey, from: string | null, to: string | null) =>
    from === null || to === null
      ? `${t(caption)} ${t("betaCatalogHistoryListChanged")}`
      : `${t(caption)}: ${from} → ${to}`;
  const blank = t("betaCatalogHistoryBlank");
  return [
    ...(before.label === after.label
      ? []
      : [moved("betaCatalogFieldLabel", before.label ?? blank, after.label ?? blank)]),
    ...(before.labelEn === after.labelEn
      ? []
      : [moved("betaCatalogFieldLabelEn", before.labelEn ?? blank, after.labelEn ?? blank)]),
    ...detailFieldsOf(after.catalogKey).flatMap((field) => {
      if (same(before.details[field.key], after.details[field.key])) return [];
      const from = LISTS.has(field.kind) ? null : wordOf(field, before, lang, t);
      const to = LISTS.has(field.kind) ? null : wordOf(field, after, lang, t);
      return [moved(field.label, from, to)];
    }),
    ...(same(before.spinCurve, after.spinCurve) ? [] : [moved("betaCatalogFieldSpinCurve", null, null)]),
    ...(same(before.pairedResistIds, after.pairedResistIds)
      ? []
      : [moved("betaCatalogPairHeading", null, null)]),
  ];
}

/** The kinds that hold several values, so a list emptied reads as changed and not as a value going to blank. */
const LISTS: ReadonlySet<RenderField["kind"]> = new Set<RenderField["kind"]>([
  "recipeStages",
  "gasFlows",
  "resistSelectivities",
]);

interface HistoryRow {
  id: number;
  action: CatalogAuditAction;
  created_at: string;
  before_json: string | null;
  after_json: string | null;
  display_name: string | null;
  display_name_en: string | null;
}

/** The catalog a row is about, asked of whichever side reads. json_extract throws over text that is not JSON, so json_valid goes first. */
const KEY_OF = (column: string) =>
  `CASE WHEN json_valid(${column}) THEN json_extract(${column}, '$.catalogKey') END`;

/**
 * The newest changes to one tab's catalogs, newest first.
 *
 * The name is read off the person's row and not off the trail, which is where
 * every other page reads one: a retired account keeps its row and its name. A
 * row no account wrote says the name is not known.
 */
export function readCatalogHistory(
  editor: CatalogEditorCaller,
  role: CatalogRole,
  lang: Lang,
): readonly CatalogHistoryLine[] {
  void editor;
  const keys: readonly CatalogKey[] = catalogKeysOfRole(role);
  const actions = Object.keys(ACTION_WORDS);
  const marks = (values: readonly unknown[]) => values.map(() => "?").join(", ");
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.action, a.created_at, a.before_json, a.after_json, u.display_name, u.display_name_en
         FROM audit_log a
         LEFT JOIN users u ON a.actor = 'user:' || u.id
        WHERE a.entity_type = ?
          AND a.action IN (${marks(actions)})
          AND COALESCE(${KEY_OF("a.after_json")}, ${KEY_OF("a.before_json")}) IN (${marks(keys)})
        ORDER BY a.id DESC
        LIMIT ?`,
    )
    .all(CATALOG_AUDIT_ENTITY, ...actions, ...keys, CATALOG_HISTORY_LIMIT) as HistoryRow[];

  const t = (key: DictKey) => translate(key, lang);
  return rows.flatMap((row) => {
    const before = readSide(row.before_json);
    const after = readSide(row.after_json);
    const shown = after ?? before;
    if (shown === null) return [];
    return [
      {
        id: row.id,
        when: formatLabTime(row.created_at),
        who:
          row.display_name === null
            ? t("betaCatalogHistoryNobody")
            : displayNameFor({ displayName: row.display_name, displayNameEn: row.display_name_en }, lang),
        what: t(ACTION_WORDS[row.action]),
        catalog: t(CATALOG_LABELS[shown.catalogKey]),
        entry:
          shown.label === null
            ? t("betaFlowMaterialMissing")
            : labelFor({ label: shown.label, labelEn: shown.labelEn }, lang),
        // Asked of every line with two sides and not of the edits alone, because
        // bringing an entry back can rewrite its English name and its boxes.
        changes: before !== null && after !== null ? changesBetween(before, after, lang, t) : [],
      },
    ];
  });
}
