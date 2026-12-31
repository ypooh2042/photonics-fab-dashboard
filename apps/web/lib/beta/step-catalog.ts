import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { detailsWriteSchema, readStoredDetails } from "./catalog-details";
import {
  entryVersion,
  listedEntryVersions,
  readEntryState,
  readSeenEntry,
  recordEntryChange,
  type CatalogEntryVersion,
} from "./catalog-entry-state";
import { picksOf, refuseUnlistedPicks, type CatalogPick } from "./catalog-choices";
import { catalogFileOf, removeCatalogFileBytes } from "./catalog-files";
import { nextEntryId } from "./catalog-ids";
import { choiceSchema, listedChoice, listedIdOf } from "./choice";
import {
  deleteOutcomeFor,
  revivalTarget,
  type ArchivedEntry,
  type DeleteOutcome,
  type EntryName,
} from "./catalog-lifecycle";
import { matchesDeleteConfirmName } from "./confirm-phrase";
import { AccountError } from "./errors";
import type { ActiveCaller, CatalogEditorCaller } from "./session";
import {
  CATALOG_KEYS,
  catalogKeySchema,
  catalogOptionIdSchema,
  catalogsOf,
  isCatalogKey,
  parseCatalogOptionId,
  spinCurveSchema,
  type CatalogDetails,
  type CatalogKey,
  type CatalogOption,
  type CatalogOptionId,
  type MaterialChoice,
  type SpinCurve,
  type StepMaterials,
  type StepType,
} from "./step-registry";

/**
 * The only module that issues SQL against step_catalog_options and the
 * developer_resists rows that configure them.
 *
 * The rows are the vocabulary half of the registry: which cleaning chemistries
 * the lab stocks and which resists it spins. A catalog editor adds to them from
 * inside the site and nothing here needs a deploy, which is the whole reason the table
 * exists.
 *
 * Two reads, because there are two different questions and conflating them is
 * how an archived option reaches a designer's choices. offeredOptions answers
 * "what is on the list", which is now the same list the process manager
 * manages and the designer picks from. resolveOptions answers "what is this
 * recorded id called", and it is the one that must never filter on archiving.
 *
 * There used to be a third, catalogForAdmin, which answered "what is on the
 * books, offered or not". Nothing asks that any more: an archived entry is off
 * the manager's list as well as the designer's, and the way back is to register
 * the name again rather than to find the row on a page.
 *
 * readStepMaterials is the write guard that sits on top of the first of those,
 * because what a step may name and what a designer may pick are the same
 * question asked by the server instead of by a form.
 */

/**
 * Every catalog key present, with an empty array for a catalog nobody has added
 * to yet. A full record rather than a sparse map, so the admin page renders the
 * empty catalogs too; a catalog that only appears once it has options is a
 * catalog the admin can never add the first option to.
 */
export type CatalogListing = Readonly<Record<CatalogKey, readonly CatalogOption[]>>;

interface OptionRow {
  id: number;
  catalog_key: string;
  label: string;
  label_en: string | null;
  details_json: string;
  paired_resists_json: string;
  image_file_id: number | null;
  spin_curve_json: string | null;
  retired_at: string | null;
  created_at: string;
}

/**
 * The pairing comes down with the row rather than in a read of its own, because
 * every page that lists developers needs it and a second query per page is a
 * second place to forget. json_group_array over no rows is '[]', so a developer
 * nobody has paired and a catalog that has no pairings read the same, which is
 * what lib/beta/developer-pairing.ts expects.
 */
const SELECT_OPTIONS = `
  SELECT o.id, o.catalog_key, o.label, o.label_en, o.details_json, o.spin_curve_json,
         o.retired_at, o.created_at,
         (SELECT json_group_array(resist_option_id)
            FROM developer_resists WHERE developer_option_id = o.id) AS paired_resists_json,
         (SELECT id FROM catalog_files WHERE option_id = o.id) AS image_file_id
    FROM step_catalog_options o`;

const KEY_PLACEHOLDERS = CATALOG_KEYS.map(() => "?").join(", ");

/**
 * The read side of a stored curve, with the shape enforced and none of the
 * bounds. layouts.ts draws the same line, parsing a stored layer array against
 * its own schema rather than the analyzer's.
 *
 * The two jobs pull opposite ways. spinCurveSchema guards the write and holds
 * an rpm under 12000 because that is a sane thing to type. A row already on
 * disk is history, and narrowing a bound later must not turn stored rows into a
 * page that throws for every reader with no migration having run.
 */
const storedSpinCurveSchema: z.ZodType<SpinCurve> = z
  .array(z.object({ rpm: z.number(), thicknessNm: z.number() }))
  .min(2)
  .transform((points) => [...points].sort((left, right) => left.rpm - right.rpm) as unknown as SpinCurve);

function optionFrom(row: OptionRow): CatalogOption {
  // A stored row is external data like any other, so both the key and the curve
  // are parsed rather than cast. An unknown key means somebody removed a
  // CatalogKey that rows still reference, which the union's CONSTRAINT forbids,
  // and failing here is better than rendering a page around a value no code
  // understands.
  if (!isCatalogKey(row.catalog_key)) {
    throw new Error(`step_catalog_options ${row.id} carries the unknown catalog key ${row.catalog_key}`);
  }
  return {
    id: row.id as CatalogOptionId,
    catalogKey: row.catalog_key,
    label: row.label,
    labelEn: row.label_en,
    details: readStoredDetails(row.catalog_key, JSON.parse(row.details_json)),
    pairedResistIds: (JSON.parse(row.paired_resists_json) as number[]).map((id) => id as CatalogOptionId),
    spinCurve:
      row.spin_curve_json === null ? null : storedSpinCurveSchema.parse(JSON.parse(row.spin_curve_json)),
    imageFileId: row.image_file_id,
    retiredAt: row.retired_at,
    createdAt: row.created_at,
  };
}

/** An entry as the page that edits it holds it: with the version its form sends back. */
export interface ManagedOption extends CatalogOption {
  readonly version: CatalogEntryVersion;
}

function group(rows: readonly OptionRow[]): CatalogListing {
  const listing = Object.fromEntries(CATALOG_KEYS.map((key) => [key, [] as CatalogOption[]])) as Record<
    CatalogKey,
    CatalogOption[]
  >;
  for (const row of rows) {
    const option = optionFrom(row);
    listing[option.catalogKey].push(option);
  }
  return listing;
}

/**
 * What is on the list: what a designer may pick right now, and what the process
 * manager manages. Archived options are excluded here and nowhere else, so a
 * page that renders either list cannot forget to filter them.
 *
 * The caller is the authorization and has no other use: the vocabulary is the
 * lab's rather than one person's, so nothing is filtered by who is asking. void
 * keeps the compiler from reporting it unused without weakening the signature.
 */
export function offeredOptions(caller: ActiveCaller): CatalogListing {
  void caller;
  const rows = getDb()
    .prepare(
      `${SELECT_OPTIONS}
        WHERE o.retired_at IS NULL AND o.catalog_key IN (${KEY_PLACEHOLDERS})
        ORDER BY o.label COLLATE NOCASE, o.id`,
    )
    .all(...CATALOG_KEYS) as OptionRow[];
  return group(rows);
}

/**
 * The same list for the page that edits it, each entry with its version. One
 * transaction, so a version never belongs to a later state than the boxes the
 * form opens with, which would let that form overwrite what it did not show.
 */
export function managedOptions(editor: CatalogEditorCaller): Readonly<Record<CatalogKey, readonly ManagedOption[]>> {
  const db = getDb();
  return db.transaction(() => {
    const versions = listedEntryVersions(db);
    const versioned = (option: CatalogOption): ManagedOption => {
      const version = versions.get(option.id);
      if (version === undefined) throw new Error(`catalog entry ${option.id} is listed and has no version`);
      return { ...option, version };
    };
    const listing = offeredOptions(editor);
    return Object.fromEntries(CATALOG_KEYS.map((key) => [key, listing[key].map(versioned)])) as Record<
      CatalogKey,
      ManagedOption[]
    >;
  })();
}

/**
 * What these recorded ids are called. Deliberately blind to archiving, because
 * this is the read a stored step uses: a step that names a chemistry the lab
 * stopped offering last year must still say what it was run with. A filter here
 * would turn every retired option into a blank in the process history, which is
 * the exact loss retire-not-delete exists to prevent.
 *
 * The seam for the unit that stores steps. Nothing renders a step yet, so this
 * has tests and no page.
 *
 * Asked in runs of MAX_RESOLVE_IDS, because each id becomes one bound parameter
 * and past SQLite's variable limit prepare throws rather than returning a short
 * answer. It used to throw past one run and leave each caller to stay under it.
 * Nothing bounds how many rows a flow's stages name, so a flow of 901 materials
 * made from a file (flow-file-read.ts) turned its owner's listing, its page and
 * its download into a 500, and the callers that did split their ids were each
 * remembering it alone.
 *
 * 900 and not 1000, so the headroom is to the 999 that SQLite's own
 * `SQLITE_MAX_VARIABLE_NUMBER` defaulted to before 3.32 rather than to the
 * 32766 this build actually allows. The bound exists to be wrong on the safe
 * side of a limit this code does not read.
 */
export const MAX_RESOLVE_IDS = 900;

export function resolveOptions(
  ids: readonly CatalogOptionId[],
): ReadonlyMap<CatalogOptionId, CatalogOption> {
  const runs = Array.from({ length: Math.ceil(ids.length / MAX_RESOLVE_IDS) }, (_, at) =>
    ids.slice(at * MAX_RESOLVE_IDS, (at + 1) * MAX_RESOLVE_IDS),
  );
  const rows = runs.flatMap(
    (run) =>
      getDb()
        .prepare(`${SELECT_OPTIONS} WHERE o.id IN (${run.map(() => "?").join(", ")})`)
        .all(...run) as OptionRow[],
  );
  return new Map(
    rows.map((row) => {
      const option = optionFrom(row);
      return [option.id, option] as const;
    }),
  );
}

/**
 * What a designer may name as a step's materials, read as either a map this
 * step type can hold or a refusal naming the catalog that failed.
 *
 * One rule, stated once: every key is a catalog this step type draws on, and
 * every value is either an option a designer may pick right now out of that
 * catalog, or the one this step already names there. Both refusals the owner
 * asked for fall out of that rather than needing a check of their own. An id
 * belonging to another catalog is in neither list, and nor is a retired option
 * no step named.
 *
 * THE SECOND CLAUSE IS RETIRE-NEVER-DELETE, AND IT WAS MEASURED RATHER THAN
 * ARGUED. Without it, the rule reads "every value is live", which refuses a
 * step that already names a retired option on every later save: a designer
 * changing the seconds on last year's clean would be told 400 and could only
 * get past it by dropping the chemistry out of the record. Keeping what you
 * already have is the whole point of retiring instead of deleting. Starting to
 * name something the lab stopped offering is still refused, which is the half
 * that has to hold.
 *
 * offeredOptions is asked rather than a narrower per-id query, and that is the
 * point rather than laziness. "Which options are live" already has exactly one
 * answer on this surface, and a second statement of it here would be the same
 * rule in two places: removing either one would leave the other still
 * refusing, so no test could tell that a check went missing. It is also the
 * exact list the picker renders, so what a designer is offered and what the
 * server accepts cannot drift apart.
 *
 * Two answers rather than a throw, because the two callers disagree about what
 * a refusal means. A designer's own choice is a 400. A pre-filled default
 * nobody typed is dropped, because a default that cannot be saved is worse than
 * no default.
 *
 * A TYPED ANSWER IS CHECKED AGAINST NOTHING, AND THAT IS THE POINT OF IT. The
 * owner's rule is that a material nobody published can still be named, so
 * there is no list for choiceSchema's typed arm to be on; the shape and the cap
 * are the whole guard. The catalog rule above still applies to it: a typed
 * resist on an etch step is refused, because the box it would be filed under is
 * not a box that step has.
 */
export type MaterialsReading =
  | { readonly kind: "materials"; readonly materials: StepMaterials }
  /** optionId is null when the value was not a usable choice at all, which is a different mistake from naming the wrong one. */
  | { readonly kind: "refused"; readonly catalogKey: string; readonly optionId: number | null };

export function readStepMaterials(
  caller: ActiveCaller,
  stepType: StepType,
  chosen: Readonly<Record<string, unknown>>,
  /** What the step being saved already names. Empty for a step that does not exist yet, which is what makes a default unable to inherit a retired option. */
  kept: StepMaterials,
): MaterialsReading {
  const entries = Object.entries(chosen);
  // No query for the empty case, which is most saves: a flow is laid out long
  // before anybody names a chemistry.
  if (entries.length === 0) return { kind: "materials", materials: {} };

  const draws = catalogsOf(stepType);
  const offered = offeredOptions(caller);
  const materials: Partial<Record<CatalogKey, MaterialChoice>> = {};

  for (const [key, value] of entries) {
    const catalogKey = draws.find((candidate) => candidate === key);
    if (catalogKey === undefined) return { kind: "refused", catalogKey: key, optionId: null };

    const parsed = choiceSchema.safeParse(value);
    if (!parsed.success) return { kind: "refused", catalogKey: key, optionId: null };
    if (parsed.data.kind === "typed") {
      materials[catalogKey] = parsed.data;
      continue;
    }
    const id = parseCatalogOptionId(parsed.data.optionId);
    if (id === null) return { kind: "refused", catalogKey: key, optionId: null };
    const allowed =
      offered[catalogKey].some((option) => option.id === id) || listedIdOf(kept[catalogKey]) === id;
    if (!allowed) return { kind: "refused", catalogKey: key, optionId: id };
    materials[catalogKey] = listedChoice(id);
  }
  return { kind: "materials", materials };
}

/**
 * The same rule, for a catalog a step names once per stage rather than once per
 * step.
 *
 * A recipe's stages each name their own materials, and a stage lives inside the
 * step's own parameters, so readStepMaterials never sees one: it walks a
 * materials map. Without this, `set_step` validated such an answer with
 * choiceSchema alone, which proves it is a positive integer and nothing about
 * whether it names a row. A caller could store a resist's id, an id from a
 * catalog nobody reads here, or an id that never existed, and
 * countOptionReferences would then count it, so any designer could make any
 * catalog entry undeletable. It was a deposition's per-layer metal that found
 * that hole, and those metals are stages now.
 *
 * The kept list is the one this step's stored stages already name, which is
 * retire-never-delete read from the same end readStepMaterials reads it from: a
 * designer changing a figure on last year's deposition must not be refused
 * because the lab withdrew the metal since.
 *
 * A typed answer is checked against nothing, for the reason the typed arm of a
 * materials box is: nothing published it, so there is no list it could be on.
 *
 * A verdict and not a map, which is the one difference from readStepMaterials.
 * That one answers with the materials to store, because it is what canonicalizes
 * them. A layer's metal was already canonicalized by choiceSchema inside the
 * step's own parameter schema, so there is nothing to hand back and handing
 * back a copy nobody reads would be a second shape to keep in step.
 */
export type StackedReading =
  | { readonly kind: "allowed" }
  | { readonly kind: "refused"; readonly catalogKey: string; readonly optionId: number | null };

export function readStackedChoices(
  caller: ActiveCaller,
  catalogKey: CatalogKey,
  chosen: readonly unknown[],
  kept: readonly MaterialChoice[],
): StackedReading {
  if (chosen.length === 0) return { kind: "allowed" };

  const offered = offeredOptions(caller);
  const keptIds = new Set(kept.map(listedIdOf).filter((id) => id !== undefined));

  for (const value of chosen) {
    const parsed = choiceSchema.safeParse(value);
    if (!parsed.success) return { kind: "refused", catalogKey, optionId: null };
    if (parsed.data.kind === "typed") continue;
    const id = parseCatalogOptionId(parsed.data.optionId);
    if (id === null) return { kind: "refused", catalogKey, optionId: null };
    if (!offered[catalogKey].some((option) => option.id === id) && !keptIds.has(id)) {
      return { kind: "refused", catalogKey, optionId: id };
    }
  }
  return { kind: "allowed" };
}

function readOption(db: Database.Database, id: CatalogOptionId): CatalogOption {
  const row = db.prepare(`${SELECT_OPTIONS} WHERE o.id = ?`).get(id) as OptionRow | undefined;
  if (!row) throw new AccountError("not_found");
  return optionFrom(row);
}

/**
 * A new option. labelEn is normalized here so NULL is the only stored
 * representation of "no English name", exactly as signup normalizes
 * displayNameEn: a blank box and an absent field are the same answer.
 *
 * The spin curve refusal is the schema's rather than the column's only in order
 * of arrival. The CHECK on spin_curve_json says the same thing, and both exist
 * for the reason layouts keeps two path guards: the one that answers the caller
 * clearly is not the one that has to be the last line of defence.
 *
 * `strictObject` AND NOT `object`, WHICH IS A WRITE THAT USED TO ANSWER 200 AND
 * STORE NOTHING. The details of this payload are nested under `details`, so a
 * caller that flattened them sent keys this level does not declare: `object`
 * dropped every one of them, `input.details` was then undefined, and
 * `details ?? {}` parsed clean. The entry was published with `details: {}` and
 * the caller was told it worked. The admin form always nests, so no reader could
 * reach it, and the cost landed on a script instead: six empty recipes and the
 * round that went looking for them. `choiceSchema` is `strictObject` per arm for
 * the same reason, which is that a field this surface silently ignores is a
 * field a caller believes it set.
 */
export const newCatalogOptionSchema = z
  .strictObject({
    catalogKey: catalogKeySchema,
    label: z.string().trim().min(1).max(64),
    labelEn: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((name) => (name === undefined || name.length === 0 ? null : name)),
    /** Parsed below against this catalog's own schema, which is the only place that knows which fields are legal here. */
    details: z.unknown().optional(),
    spinCurve: spinCurveSchema.nullish().transform((curve) => curve ?? null),
  })
  .transform((input, ctx) => {
    if (input.spinCurve !== null && input.catalogKey !== "resist") {
      ctx.addIssue({ code: "custom", message: "only a resist carries a spin curve" });
      return z.NEVER;
    }
    const details = detailsWriteSchema(input.catalogKey).safeParse(input.details ?? {});
    if (!details.success) {
      ctx.addIssue({ code: "custom", message: "those fields do not belong to this catalog" });
      return z.NEVER;
    }
    return { ...input, details: details.data as CatalogDetails };
  });

export type NewCatalogOption = z.infer<typeof newCatalogOptionSchema>;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}


/**
 * Every column that records a use of a catalog option, in the three shapes they
 * come in. A materials column is a JSON object keyed by catalog key, with the
 * answer as its value; a parameters column can nest one deeper, because a
 * recipe's stage names its material inside the step's own stage list. json_tree
 * is how both are asked, and NESTING_CONDITION below is where the two differ.
 * An `id` column holds the option id itself and is compared directly.
 *
 * This list is what tells an erase from an archive, so a column that records a
 * use and is missing here would let a delete take a row that a step still
 * names. schema-catalog-delete.test.ts reads the live schema and fails when a
 * materials column exists that this list does not carry, which is the guard for
 * the actual_materials column 0008 has already pre-committed to.
 *
 * developer_resists is deliberately absent. A pairing is this entry's own
 * configuration rather than a record of its use, and its rows go with the row
 * they configure, which is what the ON DELETE CASCADE in 0017 says.
 */
export const OPTION_REFERENCE_SOURCES = [
  { table: "flow_steps", column: "planned_materials", nesting: "materials" },
  // A recipe's stage names its material inside the step's own parameters
  // beside that stage's figures, so a parameter column records a use too, from
  // the unit that gave a deposition one metal per layer on. actual_params is here because a
  // coat's measured thickness names the resist it was spun from, as an optionId
  // inside the point, and json_tree over NULL yields no rows, so the other steps
  // cost nothing.
  { table: "flow_steps", column: "planned_params", nesting: "params" },
  { table: "flow_steps", column: "actual_params", nesting: "params" },
  /**
   * A recipe's own stages, which are the third place an option id can sit.
   *
   * A cleaning recipe names a solution per stage inside its details_json, so a
   * recipe IS a record that names materials, and without this a solution no
   * step had used yet could be erased out from under every recipe that named
   * it. `nesting: "params"` because a recipe's details hold minutes and degrees
   * beside the ids, so a top-level integer there is a figure that happens to
   * equal an id and only a value under `optionId` is one.
   *
   * schema-catalog-delete.test.ts's detector reads column names and finds this
   * one by its own third shape, because `details_json` is neither a materials
   * column nor a params column: the comment at the head of that file is the one
   * that said a later unit storing an id under a column named neither way would
   * have to be added here by hand, and this is it.
   */
  { table: "step_catalog_options", column: "details_json", nesting: "params" },
  /**
   * What a chip is made of, which is the fourth place an option id can sit and
   * the one place no step has to.
   *
   * 0046 took the substrate off the prep step and put it on the chip, because
   * `기판 없는 칩은 없다` and `createChip` starts every flow empty: a chip
   * minutes old has a substrate and no step at all. So this column is not a
   * copy of something `planned_materials` also holds. It is the record, and
   * without it here a manager deleting a substrate nothing had been run with
   * yet took the row out from under every chip made of it, leaving the box
   * naming an id no row carries.
   *
   * `nesting: "params"` for the same reason `details_json` uses it, and the
   * CHECK on this column makes the stricter arm safe to drop: it holds a
   * `Choice` object and nothing else, so a bare integer here is impossible and
   * only a value under `optionId` is an id. The typed arm names no row and is
   * counted as nothing, which is what `offersTypedChoice("substrate")` requires.
   */
  { table: "chips", column: "substrate", nesting: "params" },
  /**
   * A machine's capabilities (0064), the one source that is a plain id column
   * rather than JSON. A recipe pinned to a machine or a film a machine supports
   * is a record that names the option, so retiring it archives the row and the
   * link keeps reading its name on the machine's page.
   */
  { table: "equipment_capabilities", column: "option_id", nesting: "id" },
] as const;

/**
 * Where an option id sits inside each kind of JSON column, which is why the two
 * nestings need different conditions. An `id` column is the id itself and
 * needs no walk.
 *
 * A materials object holds nothing but answers, so an integer at the top level
 * is an id and that is the shape rows carried before 0018. A parameters object
 * holds seconds and nanometres and watts, so a top-level integer there is a
 * number that happens to equal an id: counting it would report an entry as used
 * by a step that never named it. Under an `optionId` key it is an id in both.
 */
const NESTING_CONDITION: Readonly<Record<"materials" | "params", string>> = {
  materials: "(json_tree.key = 'optionId' OR json_tree.path = '$')",
  params: "json_tree.key = 'optionId'",
};

/**
 * json_tree rather than json_each, because an id stopped being the whole value
 * of a materials key.
 *
 * 0018 made every answer a box carries a `{"kind":"listed","optionId":N}`
 * object, so json_each over the column now hands back that object's JSON text
 * and would equal no id ever again. Silently: a delete would stop seeing the
 * steps that name an entry, which is the one thing this count exists to
 * prevent. json_tree walks into the object and finds the id under its own key.
 *
 * Two arms, and the second is history. A bare integer at the top level is the
 * shape rows carried before 0018, and that file rewrote every one of them, so
 * `path = '$'` matches nothing in this database. It stays because this count is
 * the last thing between a delete and a step whose chemistry turns into a
 * blank, and a guard that only works if a migration ran is a guard with a
 * precondition nothing checks.
 *
 * Narrowed by where the value sits rather than by json_tree's `type`, and that
 * is measured rather than preferred. `type` reports how the JSON was written,
 * not what the value is: better-sqlite3 binds a JavaScript number as a REAL, so
 * an id written through `json_object('resist', ?)` is stored as `3.0` and comes
 * back as 'real'. A filter on 'integer' therefore counted nothing for exactly
 * the rows that matter. The equality is numeric and does the work; a text atom
 * cannot equal an integer in SQLite, so nothing else in the tree can match.
 */
const REFERENCE_COUNT_SQL = OPTION_REFERENCE_SOURCES.map(({ table, column, nesting }) =>
  nesting === "id"
    ? `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`
    : `SELECT COUNT(*) AS n FROM ${table}, json_tree(${table}.${column})
      WHERE json_tree.atom = ? AND ${NESTING_CONDITION[nesting]}`,
).join(" UNION ALL ");

/** How many stored steps and published conditions name this option. */
export function countOptionReferences(db: Database.Database, id: CatalogOptionId): number {
  const rows = db.prepare(REFERENCE_COUNT_SQL).all(...OPTION_REFERENCE_SOURCES.map(() => id)) as {
    n: number;
  }[];
  return rows.reduce((total, row) => total + row.n, 0);
}

function archivedIn(db: Database.Database, catalogKey: CatalogKey): ArchivedEntry[] {
  const rows = db
    .prepare(
      `SELECT id, label, label_en, retired_at
         FROM step_catalog_options
        WHERE catalog_key = ? AND retired_at IS NOT NULL`,
    )
    .all(catalogKey) as { id: number; label: string; label_en: string | null; retired_at: string }[];
  return rows.map((row) => ({
    id: row.id as CatalogOptionId,
    label: row.label,
    labelEn: row.label_en,
    archivedAt: row.retired_at,
  }));
}

/**
 * Registers an option under a name, which either makes a row or brings one
 * back.
 *
 * The revival is the whole of the owner's "같은 이름으로 다시 만들면 자동으로
 * 다시 제공되는 형태로 돌아온다", and it keeps the id. Inserting a second row
 * under the same name would also leave the lab offering the thing again, and
 * the live-uniqueness indexes are partial precisely so that it could, but then
 * the steps recorded before the archiving point at one id and the steps after
 * at another and "which runs used this resist" stops having one answer.
 *
 * Both paths can still hit a partial unique index, and both mean the same thing
 * to the person: something on the list already reads that way. They are the
 * guard rather than a SELECT first, because a check-then-write has a gap
 * between the two that two managers could both pass. The revival lookup inside
 * the transaction is not that check: it reads the archived half, which no index
 * constrains.
 */
export function addCatalogOption(
  editor: CatalogEditorCaller,
  input: NewCatalogOption,
): { readonly option: CatalogOption; readonly revived: boolean } {
  const db = getDb();
  const write = db.transaction((): { option: CatalogOption; revived: boolean } => {
    const target = revivalTarget(archivedIn(db, input.catalogKey), input);
    const curve = input.spinCurve === null ? null : JSON.stringify(input.spinCurve);
    const details = JSON.stringify(input.details);

    if (target !== null) {
      const before = readEntryState(db, target.id);
      if (before === null) throw new Error("the archived row vanished inside its own transaction");
      refuseUnlistedPicks(db, picksOf(input.catalogKey, input.details), picksOf(input.catalogKey, before.details));
      // The two names are taken literally and the measured curve is not. A
      // name is the identity the manager just typed, so a blank English box
      // means no English name exactly as it does on a fresh entry. A spin
      // curve is somebody's measurement, and a manager registering a name to
      // bring it back has no reason to be retyping one: COALESCE keeps what
      // the row holds unless this registration carried a curve of its own.
      // The fields are merged one level deep, for the reason COALESCE keeps the
      // curve: a field the manager left blank on the way back is a field they
      // did not retype, not one they cleared. A value they did give replaces the
      // old one whole. json_patch went inside it and left a typed answer holding
      // the id of the entry it replaced, which reads back as no answer.
      const held = db.prepare("SELECT details_json FROM step_catalog_options WHERE id = ?").pluck().get(target.id) as string;
      const merged = JSON.stringify({ ...(JSON.parse(held) as Record<string, unknown>), ...input.details });
      db.prepare(
        `UPDATE step_catalog_options
            SET label = ?,
                label_en = ?,
                details_json = ?,
                spin_curve_json = COALESCE(?, spin_curve_json),
                retired_at = NULL,
                retired_by_user_id = NULL
          WHERE id = ?`,
      ).run(input.label, input.labelEn, merged, curve, target.id);
      recordEntryChange(db, editor, target.id, "catalog_entry.revived", before, readEntryState(db, target.id));
      return { option: readOption(db, target.id), revived: true };
    }

    refuseUnlistedPicks(db, picksOf(input.catalogKey, input.details), []);
    const id = nextEntryId(db);
    db.prepare(
      `INSERT INTO step_catalog_options (id, catalog_key, label, label_en, details_json, spin_curve_json, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.catalogKey, input.label, input.labelEn, details, curve, editor.userId);
    recordEntryChange(db, editor, id, "catalog_entry.added", null, readEntryState(db, id));
    return { option: readOption(db, id), revived: false };
  });

  try {
    return write();
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AccountError("catalog_option_exists", { catalogKey: input.catalogKey });
    }
    throw error;
  }
}

/**
 * Optional so that leaving it out is answered by readSeenEntry, which tells the
 * reader to refresh, and not by the schema, which could only say the input was
 * wrong.
 */
export const catalogEntryVersionSchema = z.string().max(64).optional();

/**
 * What an edit may say: everything the pen beside the entry holds open.
 *
 * The fields arrive unparsed, because which ones are legal is a property of the
 * row rather than of the request and only a read can say which catalog this id
 * is in. renameCatalogOption parses them against that catalog's own schema,
 * which is the one place that can.
 *
 * THE CURVE AND THE PAIRING ARE HERE RATHER THAN BEHIND DOORS OF THEIR OWN, and
 * that is the pen deciding it rather than a preference. 짝이 되는 레지스트
 * 선택하는것도 그 펜 모양 수정 눌러서 편집하는 형태야, and 스핀커브 업로드하는
 * 기능도 그 펜 모양 수정 눌러서 편집하는 형태야. A pen is a draft with a 저장
 * and a 취소 under it, so what it holds has to land in one command: two
 * requests behind one button is a 취소 that undoes half of what the manager is
 * looking at, and a save that can leave the names written and the ticks not.
 * The PUT on /resists this replaced argued the other way, and its argument
 * ("a tick resending both names") was about a tick that wrote on its own and no
 * longer exists.
 */
export const renameCatalogOptionSchema = z.object({
  label: z.string().trim().min(1).max(64),
  labelEn: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((name) => (name === undefined || name.length === 0 ? null : name)),
  details: z.unknown().optional(),
  /** Absent for every catalog but a resist, and null for a resist whose curve the manager cleared. */
  spinCurve: spinCurveSchema.nullish(),
  /** Absent for every catalog but a developer. The whole set, the way the PUT took it. */
  resistIds: z.array(catalogOptionIdSchema).max(64).optional(),
  version: catalogEntryVersionSchema,
});

export type CatalogOptionRename = z.infer<typeof renameCatalogOptionSchema>;

/**
 * Changes what an entry is called.
 *
 * Narrowed to listed rows, because an archived row is not on any page and the
 * way to change what it is called is to register the new name, which either
 * brings it back or makes a row. The unique indexes answer a collision with
 * another listed entry, which is the same refusal an add gets and means the
 * same thing.
 *
 * A listed entry may be renamed onto an archived entry's name, and that is
 * deliberate rather than overlooked. The indexes constrain only the listed
 * half, so the two coexist exactly as they would have if the name had been
 * registered fresh, and catalog-lifecycle.ts decides which row the name brings
 * back later. Merging the two rows here instead would join two materials'
 * histories on a typo.
 */
export function renameCatalogOption(
  editor: CatalogEditorCaller,
  id: CatalogOptionId,
  input: CatalogOptionRename,
): ManagedOption {
  const db = getDb();
  return db.transaction(() => {
    const before = readSeenEntry(db, id, input.version);

    const details = detailsWriteSchema(before.catalogKey).safeParse(input.details ?? {});
    if (!details.success) throw new AccountError("invalid_input", { catalogKey: before.catalogKey });

    // Refused here rather than left to the column's CHECK and to
    // setDeveloperResists, so the answer names the thing that is wrong instead
    // of reporting a row nobody asked about as missing.
    if (input.spinCurve !== undefined && before.catalogKey !== "resist") {
      throw new AccountError("invalid_input", { catalogKey: before.catalogKey });
    }
    if (input.resistIds !== undefined && before.catalogKey !== "developer") {
      throw new AccountError("invalid_input", { catalogKey: before.catalogKey });
    }
    const written = details.data as CatalogDetails;
    refuseUnlistedPicks(db, picksOf(before.catalogKey, written), picksOf(before.catalogKey, before.details));

    try {
      // The whole object, not a patch. This form shows every box with what the
      // row holds in it, so what the manager is looking at is what gets stored
      // and emptying a box clears the value. The revival path merges instead,
      // because there the manager is registering a name rather than reading a
      // form and a blank box means they did not retype it.
      //
      // The curve obeys the same rule, which is the one thing about it worth
      // saying twice: an absent curve and a cleared one are the same answer
      // here, because the box was shown holding what the row held. The add
      // route's revival path COALESCEs instead, and says why.
      db.prepare(
        `UPDATE step_catalog_options
            SET label = ?, label_en = ?, details_json = ?, spin_curve_json = ?
          WHERE id = ? AND retired_at IS NULL`,
      ).run(
        input.label,
        input.labelEn,
        JSON.stringify(written),
        input.spinCurve === undefined || input.spinCurve === null ? null : JSON.stringify(input.spinCurve),
        id,
      );
      // Inside this transaction, so a pairing naming an entry that is no longer a
      // listed resist takes the names back out with it. Half a saved pen is the
      // state the pen exists to make unreachable.
      if (input.resistIds !== undefined) setDeveloperResists(editor, id, { resistIds: input.resistIds });
      recordEntryChange(db, editor, id, "catalog_entry.edited", before, readEntryState(db, id));
      // The version this save left, which the picture saved with it sends next.
      const version = entryVersion(db, id);
      if (version === null) throw new Error("the catalog row vanished inside its own transaction");
      return { ...readOption(db, id), version };
    } catch (error) {
      if (isUniqueViolation(error)) throw new AccountError("catalog_option_exists", { optionId: id });
      throw error;
    }
  })();
}

/**
 * Which listed developers would be left with no pairing at all if this entry's
 * row went, in label order.
 *
 * D21's write path. The cascade on `developer_resists` is 0017's and is right:
 * a pairing naming a row that no longer exists is not a fact. What is wrong is
 * that an emptied pairing changes what an exposure step offers and said so to
 * nobody. This is read inside `deleteCatalogOption`'s transaction and before the
 * `DELETE`, which is the only moment both halves of the answer exist at once.
 *
 * It needs no test for whether the id is a resist. `resist_option_id` only ever
 * names one, so deleting a developer or a solvent matches nothing here.
 *
 * `retired_at IS NULL` is the half that is a judgment rather than arithmetic. A
 * developer that is itself off the list is not on `offeredOptions`, so no
 * exposure step can reach it and nothing reopens for a designer; naming it
 * would send the manager to re-pair a row the page does not draw.
 *
 * BOTH NAMES AND NOT THE STORED ONE, which a second reader caught. `label` is
 * the primary name and the page picks between the two by the reader's
 * language, so returning it alone told an English manager to go and re-pair
 * developers under names that appear nowhere else on the page they are
 * reading. deleteCatalogOption one function down already settled this question
 * the same way, accepting either stored name because the manager may be
 * reading either.
 *
 * `COLLATE NOCASE, o.id` is the offered list's own ordering, so these names
 * come back in the order the rows under the message are drawn in. Bare
 * `ORDER BY` is binary and case-sensitive with no tiebreak, which is a
 * different order from the list it is talking about.
 */
function developersLeftUnpaired(db: Database.Database, id: CatalogOptionId): readonly EntryName[] {
  return db
    .prepare(
      `SELECT o.label AS label, o.label_en AS labelEn
         FROM step_catalog_options o
        WHERE o.retired_at IS NULL
          AND EXISTS (SELECT 1 FROM developer_resists p
                       WHERE p.developer_option_id = o.id AND p.resist_option_id = ?)
          AND NOT EXISTS (SELECT 1 FROM developer_resists q
                           WHERE q.developer_option_id = o.id AND q.resist_option_id <> ?)
        ORDER BY o.label COLLATE NOCASE, o.id`,
    )
    .all(id, id)
    .map((row) => row as EntryName);
}

/**
 * The developers this delete leaves reachable from no resist a designer can
 * choose, whichever arm it takes.
 *
 * D194, AND IT IS THE QUERY ABOVE WITH ONE JOIN ADDED. `developersFor` offers a
 * paired developer only against a resist in its own pairing, so a developer
 * whose every pairing points at a row off the list is offered against nothing a
 * designer can pick on a new step.
 *
 * THE JOIN IS WHY THIS IS NOT `developersLeftUnpaired` CALLED TWICE. That one
 * asks whether any OTHER pairing exists; this asks whether any other pairing
 * points at a row still on the list. A developer paired with this resist and
 * with one archived last month has another pairing and is still stranded, and
 * only this form sees it. That case is the one both readers of this wave built,
 * and it is reachable from the erased arm as well as the archived one, which is
 * why both arms of `DeleteOutcome` now carry this list.
 *
 * It reads the rows as they stand BEFORE the write, which is what lets
 * `q.resist_option_id <> ?` stand in for excluding the row being deleted: on
 * the archived arm the `UPDATE` has not run, and on the erased arm the `DELETE`
 * has not. `r.retired_at IS NULL` on the joined resist is what asks whether the
 * other pairings point anywhere a designer can reach; the outer
 * `o.retired_at IS NULL` is about the DEVELOPER, and skips one that is itself
 * off the list for the reason the query above gives.
 */
function developersLeftStranded(db: Database.Database, id: CatalogOptionId): readonly EntryName[] {
  return db
    .prepare(
      `SELECT o.label AS label, o.label_en AS labelEn
         FROM step_catalog_options o
        WHERE o.retired_at IS NULL
          AND EXISTS (SELECT 1 FROM developer_resists p
                       WHERE p.developer_option_id = o.id AND p.resist_option_id = ?)
          AND NOT EXISTS (SELECT 1 FROM developer_resists q
                            JOIN step_catalog_options r ON r.id = q.resist_option_id
                           WHERE q.developer_option_id = o.id
                             AND q.resist_option_id <> ?
                             AND r.retired_at IS NULL)
        ORDER BY o.label COLLATE NOCASE, o.id`,
    )
    .all(id, id)
    .map((row) => row as EntryName);
}

/**
 * Every developer whose pairing names this entry, listed or not.
 *
 * developer_resists is the one table where erasing an entry changes another
 * entry. Of the other foreign keys into step_catalog_options, catalog_files
 * cascades and holds the erased entry's own picture, and equipment_capabilities
 * does not cascade and is counted as a reference, so its entry is archived.
 */
function developersPairedWith(db: Database.Database, id: CatalogOptionId): readonly CatalogOptionId[] {
  return db
    .prepare("SELECT developer_option_id FROM developer_resists WHERE resist_option_id = ? ORDER BY developer_option_id")
    .pluck()
    .all(id) as CatalogOptionId[];
}

/**
 * Takes an entry off the list, which does one of two things.
 *
 * Nothing names it, so nothing is lost by taking the row with it: the name is
 * erased and the lab can register it fresh. Something names it, so the row
 * stays and only leaves the list: every step that was run with it still reads
 * the name it was run with, which is what 0005's retire-never-delete rule was
 * for, reached by the command the owner actually wanted. The caller is told
 * which happened, because the two mean different things to the manager.
 *
 * The count and the write are one transaction. Between a separate count and a
 * separate delete, a designer saving a step could name the option and have the
 * name erased out from under the row they just wrote.
 *
 * Refused unless `version` is the state the reader armed the delete over, so
 * nobody erases an edit they have not seen.
 *
 * Throws confirmation_name_mismatch unless confirmName is one of this entry's
 * two stored names. lib/beta/confirm-phrase.ts says why the check cannot live in
 * the browser.
 */
export function deleteCatalogOption(
  editor: CatalogEditorCaller,
  id: CatalogOptionId,
  confirmName: string,
  version: CatalogEntryVersion | undefined,
): { readonly outcome: DeleteOutcome; readonly option: CatalogOption } {
  const db = getDb();
  const removed = db.transaction(() => {
    const before = readSeenEntry(db, id, version);
    const option = readOption(db, id);
    if (!matchesDeleteConfirmName([option.label, option.labelEn], confirmName)) {
      throw new AccountError("confirmation_name_mismatch");
    }

    const outcome = deleteOutcomeFor({
      referenceCount: countOptionReferences(db, id),
      unpaired: developersLeftUnpaired(db, id),
      stranded: developersLeftStranded(db, id),
    });
    if (outcome.kind === "archived") {
      db.prepare(
        `UPDATE step_catalog_options
            SET retired_at = datetime('now'), retired_by_user_id = ?
          WHERE id = ? AND retired_at IS NULL`,
      ).run(editor.userId, id);
      recordEntryChange(db, editor, id, "catalog_entry.archived", before, readEntryState(db, id));
      return { outcome, option: readOption(db, id), picture: null };
    }

    // Read before the row goes, because the catalog_files row cascades with it
    // and the bytes on disk do not. An archive keeps both: the entry comes back
    // under its own id and its curve comes back with it.
    const picture = catalogFileOf(db, id);
    // The developers' pairings go with it too, and each of those is a change to
    // a developer that somebody will look for in that developer's own history.
    const paired = developersPairedWith(db, id).map((developer) => ({
      developer,
      before: readEntryState(db, developer),
    }));
    db.prepare("DELETE FROM step_catalog_options WHERE id = ?").run(id);
    recordEntryChange(db, editor, id, "catalog_entry.erased", before, null);
    for (const held of paired) {
      recordEntryChange(db, editor, held.developer, "catalog_entry.edited", held.before, readEntryState(db, held.developer));
    }
    return { outcome, option, picture };
  })();

  // After the commit, because the bytes do not come back with a rollback.
  if (removed.picture !== null) removeCatalogFileBytes(removed.picture);
  return { outcome: removed.outcome, option: removed.option };
}

/** What a pairing write says. renameCatalogOptionSchema is where it is parsed, because the pen is the only door it has. */
export interface DeveloperResists {
  readonly resistIds: readonly CatalogOptionId[];
}

/**
 * States which resists one developer develops, replacing whatever it said
 * before.
 *
 * A whole set rather than an add and a remove, because the manager is answering
 * one question on one screen and a pair of commands would make the page carry
 * the difference between what is ticked and what was. That is also what lets
 * renameCatalogOption call it inside its own transaction: the pen holds the
 * whole set open, so saving the pen is one replacement and not a diff.
 *
 * BOTH CATALOGS ARE CHECKED HERE because SQLite cannot. The foreign keys say
 * the two ids name catalog entries and nothing more; that one is a developer
 * and the others are resists is a rule about a column's value in another row,
 * which is the division 0008 made for a step's materials and 0017 repeats.
 *
 * A LISTED RESIST MAY BE STATED; ONE THAT HAS LEFT THE LIST MAY ONLY BE
 * CARRIED. The rule used to be "listed on both sides", which was right while a
 * tick was its own command: the manager pairing a developer with an entry no
 * designer can pick is stating something about nothing. It became a trap the
 * moment the pen started resending the whole set on every save. A resist a flow
 * step has used is archived rather than erased, its developer_resists row
 * survives deliberately, and the pen has no box for it, so a developer paired
 * with one could never be saved again: not its pairing, not its English name,
 * nothing. The refusal named no row the manager could see and no box could
 * clear it.
 *
 * Dropping it instead is the worse answer, not the easier one. developersFor
 * still reads that pairing against a step recorded while the resist was
 * offered, so losing it changes what an old chip's exposure step offers, and a
 * set that empties flips the developer from narrowed to offered against
 * everything.
 */
export function setDeveloperResists(
  editor: CatalogEditorCaller,
  developerId: CatalogOptionId,
  input: DeveloperResists,
): readonly CatalogOptionId[] {
  void editor;
  const db = getDb();
  return db.transaction(() => {
    const developer = readOption(db, developerId);
    if (developer.catalogKey !== "developer" || developer.retiredAt !== null) {
      throw new AccountError("not_found");
    }

    const wanted = [...new Set(input.resistIds)];
    const asPick = (id: CatalogOptionId): CatalogPick => ({ takes: ["resist"], id });
    refuseUnlistedPicks(db, wanted.map(asPick), developer.pairedResistIds.map(asPick));

    db.prepare("DELETE FROM developer_resists WHERE developer_option_id = ?").run(developerId);
    const insert = db.prepare(
      "INSERT INTO developer_resists (developer_option_id, resist_option_id) VALUES (?, ?)",
    );
    for (const resistId of wanted) insert.run(developerId, resistId);
    return wanted;
  })();
}
