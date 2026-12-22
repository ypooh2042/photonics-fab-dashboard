import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { removeStoredFile } from "./catalog-files";
import {
  equipmentGroupOf,
  machineGroupOfStep,
  EQUIPMENT_GROUPS,
  type EquipmentGroup,
  type EquipmentGroupKey,
} from "./equipment-groups";
import { AccountError } from "./errors";
import type { MachineCapabilities } from "./equipment-fit";
import {
  CARD_SPEC_MAX,
  ETCH_MATERIAL_MAX,
  ETCH_MATERIALS_MAX,
  keptMaterials,
  SAMPLE_SIZES,
  SUBSTRATE_KINDS,
  type SampleSize,
  type SubstrateKind,
} from "./equipment-facts";
import type { UserId } from "./ids";
import type { PersonNames } from "./person-name";
import type { EquipmentEditorCaller } from "./session";
import { DEPOSITION_METHODS, isCatalogKey, type CatalogKey, type StepType } from "./step-registry";
import { equipmentStorageRoot } from "./storage";

/**
 * The lab's machines: the registry and its commands.
 *
 * Slice 1 of three, and 2a: a flow step names one of these rows through
 * flow_steps.equipment_id (0063), and the two rules about that pairing,
 * `soleMachineFor` and `assertMachineFits`, live here beside the rows they
 * read. 2b: a machine says what it can run (0064), written with the machine
 * itself, and equipment-fit.ts is what reads it against a step. Slice 3: a
 * step also names the machine its 실측값 were read off (0065,
 * `assertMeasuringMachine`), and equipment-usage.ts derives each machine's
 * usage from finished flows; nothing here records use. 0069: a machine says
 * whether a lab member runs it directly, the sample sizes (0071) and the
 * substrates it takes, and an etch machine the materials it etches
 * (equipment-facts.ts).
 */

declare const equipmentIdBrand: unique symbol;
export type EquipmentId = number & { readonly [equipmentIdBrand]: true };

export const equipmentIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .transform((id) => id as EquipmentId),
});

/** A machine id inside a JSON body, where it arrives as a number. */
export const equipmentIdSchema: z.ZodType<EquipmentId> = z
  .number()
  .int()
  .positive()
  .transform((id) => id as EquipmentId);

export const NAME_MAX = 120;
export const INSTITUTION_MAX = 80;
export const INFO_MAX = 2000;
export const REASON_MAX = 500;
export const SPEC_ITEM_MAX = 80;
export const SPEC_VALUE_MAX = 200;
export const SPEC_ROWS_MAX = 40;
export const CAPABILITIES_MAX = 400;

export interface SpecRow {
  readonly item: string;
  readonly value: string;
  /** 카드에 표시: one of the few rows the list's card shows. The machine's own page shows every row. */
  readonly main: boolean;
}

export interface StatusChange {
  readonly by: PersonNames;
  /** A stored UTC timestamp; formatLabTime renders it. */
  readonly at: string;
}

/**
 * 사용 불가 always carries its reason and who said so, because nothing but a
 * change can make a machine unavailable. 사용 가능 carries a change only once
 * somebody has set it back.
 */
export type EquipmentStatus =
  | { readonly kind: "available"; readonly changed: StatusChange | null }
  | { readonly kind: "unavailable"; readonly reason: string; readonly changed: StatusChange };

export interface EquipmentPhotoRef {
  readonly id: number;
  /** Changes with the bytes, so a replaced photo is a new address; a replaced row can reuse its id. */
  readonly version: string;
}

export function photoVersionOf(sha256: string): string {
  return sha256.slice(0, 16);
}

/** The machine's 사용법 PDF as its page offers it; equipment-manuals.ts holds the bytes. */
export interface EquipmentManualRef {
  readonly byteSize: number;
  readonly filename: string;
}

export interface EquipmentSummary {
  readonly id: EquipmentId;
  readonly name: string;
  readonly institution: string | null;
  readonly status: EquipmentStatus;
  readonly capabilities: MachineCapabilities;
  /** 직접사용 가능: a lab member operates it themselves rather than handing the work to the facility. */
  readonly directUse: boolean;
}

export interface Equipment extends EquipmentSummary {
  readonly group: EquipmentGroup;
  readonly info: string | null;
  readonly spec: readonly SpecRow[];
  readonly photo: EquipmentPhotoRef | null;
  readonly manual: EquipmentManualRef | null;
  /** In SAMPLE_SIZES' order, empty where nobody said. */
  readonly sampleSizes: readonly SampleSize[];
  /** In SUBSTRATE_KINDS' order. */
  readonly substrates: readonly SubstrateKind[];
}

export interface EquipmentGroupListing {
  readonly group: EquipmentGroup;
  readonly machines: readonly EquipmentSummary[];
}

/**
 * What the add and edit dialog sends: every box as typed. The command trims,
 * turns a blank optional box into absent and drops fully empty spec rows, so
 * the module rather than the form is the authority on what is stored.
 */
export const equipmentDraftSchema = z.object({
  group: z.string().max(40),
  name: z.string().max(NAME_MAX * 2),
  institution: z.string().max(INSTITUTION_MAX * 2),
  info: z.string().max(INFO_MAX * 2),
  spec: z
    .array(
      z.object({
        item: z.string().max(SPEC_ITEM_MAX * 2),
        value: z.string().max(SPEC_VALUE_MAX * 2),
        main: z.boolean().default(false),
      }),
    )
    .max(SPEC_ROWS_MAX),
  /** Every option the machine links, across the catalogs its group lists. */
  capabilities: z.array(z.number().int().positive()).max(CAPABILITIES_MAX),
  method: z.enum(DEPOSITION_METHODS).nullable(),
  directUse: z.boolean(),
  sampleSizes: z.array(z.enum(SAMPLE_SIZES)).max(SAMPLE_SIZES.length * 2),
  substrates: z.array(z.enum(SUBSTRATE_KINDS)).max(SUBSTRATE_KINDS.length * 2),
  /** 식각 가능 물질, by name; only an etch machine may hold any. */
  etchMaterials: z.array(z.string().max(ETCH_MATERIAL_MAX * 2)).max(ETCH_MATERIALS_MAX),
});

export type EquipmentDraftInput = z.infer<typeof equipmentDraftSchema>;

export const equipmentStatusInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("available") }),
  z.object({ kind: z.literal("unavailable"), reason: z.string().max(REASON_MAX * 2) }),
]);

export type EquipmentStatusInput = z.infer<typeof equipmentStatusInputSchema>;

interface Draft {
  readonly group: EquipmentGroup;
  readonly name: string;
  readonly institution: string | null;
  readonly info: string | null;
  readonly spec: readonly SpecRow[];
  readonly capabilities: readonly number[];
  readonly method: (typeof DEPOSITION_METHODS)[number] | null;
  readonly directUse: boolean;
  readonly sampleSizes: readonly SampleSize[];
  readonly substrates: readonly SubstrateKind[];
  readonly etchMaterials: readonly string[];
}

function optional(raw: string, max: number, field: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) throw new AccountError("invalid_input", { field });
  return trimmed;
}

function specRowsOf(rows: EquipmentDraftInput["spec"]): readonly SpecRow[] {
  const kept: SpecRow[] = [];
  rows.forEach((row, index) => {
    const item = row.item.trim();
    const value = row.value.trim();
    if (item === "" && value === "") return;
    if (item === "" || value === "") throw new AccountError("equipment_spec_half_row", { row: index + 1 });
    if (item.length > SPEC_ITEM_MAX || value.length > SPEC_VALUE_MAX) {
      throw new AccountError("invalid_input", { row: index + 1 });
    }
    kept.push({ item, value, main: row.main });
  });
  if (kept.filter((row) => row.main).length > CARD_SPEC_MAX) throw new AccountError("invalid_input", { field: "spec" });
  return kept;
}

function draftOf(input: EquipmentDraftInput): Draft {
  const group = equipmentGroupOf(input.group);
  if (group === null) throw new AccountError("invalid_input", { field: "group" });
  const name = input.name.trim();
  if (name === "" || name.length > NAME_MAX) throw new AccountError("invalid_input", { field: "name" });
  if (input.method !== null && !group.statesMethod) throw new AccountError("invalid_input", { field: "method" });
  const etchMaterials = keptMaterials(input.etchMaterials);
  if (
    (etchMaterials.length > 0 && !group.etchesMaterials) ||
    etchMaterials.some((material) => material.length > ETCH_MATERIAL_MAX)
  ) {
    throw new AccountError("invalid_input", { field: "etchMaterials" });
  }
  return {
    group,
    name,
    institution: optional(input.institution, INSTITUTION_MAX, "institution"),
    info: optional(input.info, INFO_MAX, "info"),
    spec: specRowsOf(input.spec),
    capabilities: [...new Set(input.capabilities)],
    method: input.method,
    directUse: input.directUse,
    sampleSizes: SAMPLE_SIZES.filter((size) => input.sampleSizes.includes(size)),
    substrates: SUBSTRATE_KINDS.filter((kind) => input.substrates.includes(kind)),
    etchMaterials,
  };
}

/** Replaces the machine's sample sizes, substrates and etch materials with the draft's, inside the caller's transaction. */
function writeFacts(db: Database.Database, id: EquipmentId, draft: Draft): void {
  db.prepare("DELETE FROM equipment_sample_sizes WHERE equipment_id = ?").run(id);
  const sampleSize = db.prepare("INSERT INTO equipment_sample_sizes (equipment_id, size) VALUES (?, ?)");
  for (const size of draft.sampleSizes) sampleSize.run(id, size);
  db.prepare("DELETE FROM equipment_substrates WHERE equipment_id = ?").run(id);
  const substrate = db.prepare("INSERT INTO equipment_substrates (equipment_id, substrate) VALUES (?, ?)");
  for (const kind of draft.substrates) substrate.run(id, kind);
  db.prepare("DELETE FROM equipment_etch_materials WHERE equipment_id = ?").run(id);
  const material = db.prepare("INSERT INTO equipment_etch_materials (equipment_id, material) VALUES (?, ?)");
  for (const name of draft.etchMaterials) material.run(id, name);
}

/**
 * Replaces the machine's links with the draft's, inside the caller's
 * transaction. Every option has to exist and sit in a catalog the machine's
 * group lists. A retired option the machine already links is kept, so a
 * withdrawn recipe stays pinned where it was; a retired option cannot be newly
 * linked, for the reason the designer's own lists leave it out.
 */
function writeCapabilities(db: Database.Database, id: EquipmentId, draft: Draft): void {
  const linked = new Set(
    (db.prepare("SELECT option_id FROM equipment_capabilities WHERE equipment_id = ?").all(id) as {
      option_id: number;
    }[]).map((row) => row.option_id),
  );
  const read = db.prepare("SELECT catalog_key, retired_at FROM step_catalog_options WHERE id = ?");
  for (const optionId of draft.capabilities) {
    const row = read.get(optionId) as { catalog_key: string; retired_at: string | null } | undefined;
    const listed = row !== undefined && isCatalogKey(row.catalog_key) && draft.group.lists.includes(row.catalog_key);
    if (!listed || (row.retired_at !== null && !linked.has(optionId))) {
      throw new AccountError("invalid_input", { field: "capabilities", optionId });
    }
  }
  db.prepare("DELETE FROM equipment_capabilities WHERE equipment_id = ?").run(id);
  const insert = db.prepare("INSERT INTO equipment_capabilities (equipment_id, option_id) VALUES (?, ?)");
  for (const optionId of draft.capabilities) insert.run(id, optionId);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

function writing<T>(write: () => T): T {
  try {
    return write();
  } catch (error) {
    if (isUniqueViolation(error)) throw new AccountError("equipment_exists");
    throw error;
  }
}

interface MachineRow {
  id: number;
  group_key: string;
  name: string;
  institution: string | null;
  info: string | null;
  spec_json: string;
  status: "available" | "unavailable";
  status_reason: string | null;
  status_changed_at: string | null;
  deposition_method: string | null;
  direct_use: number;
  changer_name: string | null;
  changer_name_en: string | null;
  photo_id: number | null;
  photo_sha256: string | null;
  manual_byte_size: number | null;
  manual_filename: string | null;
}

const SELECT_MACHINE = `
  SELECT e.id, e.group_key, e.name, e.institution, e.info, e.spec_json,
         e.status, e.status_reason, e.status_changed_at, e.deposition_method,
         e.direct_use,
         u.display_name AS changer_name, u.display_name_en AS changer_name_en,
         p.id AS photo_id, p.sha256 AS photo_sha256,
         m.byte_size AS manual_byte_size, m.original_filename AS manual_filename
    FROM equipment e
    LEFT JOIN users u ON u.id = e.status_changed_by_user_id
    LEFT JOIN equipment_photos p ON p.equipment_id = e.id
    LEFT JOIN equipment_manuals m ON m.equipment_id = e.id`;

/** A row stored before 카드에 표시 existed carries no `main` and reads as unmarked. */
const storedSpecSchema = z.array(
  z.object({ item: z.string(), value: z.string(), main: z.boolean().default(false) }),
);

function groupOfRow(row: MachineRow): EquipmentGroup {
  const group = equipmentGroupOf(row.group_key);
  if (group === null) throw new Error(`equipment ${row.id} names group ${row.group_key}, which no registry knows`);
  return group;
}

function statusOf(row: MachineRow): EquipmentStatus {
  const changed: StatusChange | null =
    row.status_changed_at === null || row.changer_name === null
      ? null
      : { by: { displayName: row.changer_name, displayNameEn: row.changer_name_en }, at: row.status_changed_at };
  if (row.status === "available") return { kind: "available", changed };
  if (row.status_reason === null || changed === null) {
    throw new Error(`equipment ${row.id} is unavailable with no reason or no changer, which 0062 refuses`);
  }
  return { kind: "unavailable", reason: row.status_reason, changed };
}

type LinksByMachine = ReadonlyMap<number, MachineCapabilities["links"]>;

/** Every machine's links, or one machine's, grouped by catalog with each catalog's names in label order. */
function linksByMachine(db: Database.Database, only: EquipmentId | null): LinksByMachine {
  const rows = db
    .prepare(
      `SELECT c.equipment_id, c.option_id, o.catalog_key
         FROM equipment_capabilities c JOIN step_catalog_options o ON o.id = c.option_id
        WHERE ? IS NULL OR c.equipment_id = ?
        ORDER BY o.label COLLATE NOCASE, o.id`,
    )
    .all(only, only) as { equipment_id: number; option_id: number; catalog_key: string }[];
  const grouped = new Map<number, Partial<Record<CatalogKey, number[]>>>();
  for (const row of rows) {
    if (!isCatalogKey(row.catalog_key)) continue;
    const links = grouped.get(row.equipment_id) ?? {};
    links[row.catalog_key] = [...(links[row.catalog_key] ?? []), row.option_id];
    grouped.set(row.equipment_id, links);
  }
  return grouped;
}

function methodOf(row: MachineRow): MachineCapabilities["method"] {
  const method = DEPOSITION_METHODS.find((known) => known === row.deposition_method);
  if (row.deposition_method !== null && method === undefined) {
    throw new Error(`equipment ${row.id} states method ${row.deposition_method}, which 0064 refuses`);
  }
  return method ?? null;
}

interface MachineFacts {
  readonly links: LinksByMachine;
  readonly sampleSizes: ReadonlyMap<number, readonly SampleSize[]>;
  readonly substrates: ReadonlyMap<number, readonly SubstrateKind[]>;
  readonly etchable: ReadonlyMap<number, readonly string[]>;
}

/** Each machine's tokens out of a list the code knows, in that list's order. */
function knownByMachine<T extends string>(
  rows: readonly { equipment_id: number; token: string }[],
  known: readonly T[],
): ReadonlyMap<number, readonly T[]> {
  const held = new Map<number, Set<string>>();
  for (const row of rows) held.set(row.equipment_id, new Set([...(held.get(row.equipment_id) ?? []), row.token]));
  return new Map([...held].map(([id, tokens]) => [id, known.filter((token) => tokens.has(token))]));
}

/** Every machine's sample sizes, substrates and etch materials, or one machine's. */
function factsByMachine(db: Database.Database, only: EquipmentId | null): MachineFacts {
  const tokens = (select: string) =>
    db.prepare(`${select} WHERE ? IS NULL OR equipment_id = ?`).all(only, only) as {
      equipment_id: number;
      token: string;
    }[];
  const etchable = new Map<number, string[]>();
  for (const row of db
    .prepare(
      `SELECT equipment_id, material FROM equipment_etch_materials
        WHERE ? IS NULL OR equipment_id = ? ORDER BY material COLLATE NOCASE`,
    )
    .all(only, only) as { equipment_id: number; material: string }[]) {
    etchable.set(row.equipment_id, [...(etchable.get(row.equipment_id) ?? []), row.material]);
  }
  return {
    links: linksByMachine(db, only),
    sampleSizes: knownByMachine(tokens("SELECT equipment_id, size AS token FROM equipment_sample_sizes"), SAMPLE_SIZES),
    substrates: knownByMachine(tokens("SELECT equipment_id, substrate AS token FROM equipment_substrates"), SUBSTRATE_KINDS),
    etchable,
  };
}

function machineOf(row: MachineRow, facts: MachineFacts): Equipment {
  return {
    id: row.id as EquipmentId,
    group: groupOfRow(row),
    name: row.name,
    institution: row.institution,
    info: row.info,
    spec: storedSpecSchema.parse(JSON.parse(row.spec_json)),
    status: statusOf(row),
    capabilities: {
      links: facts.links.get(row.id) ?? {},
      method: methodOf(row),
      etchable: facts.etchable.get(row.id) ?? [],
    },
    directUse: row.direct_use === 1,
    sampleSizes: facts.sampleSizes.get(row.id) ?? [],
    substrates: facts.substrates.get(row.id) ?? [],
    photo:
      row.photo_id === null || row.photo_sha256 === null
        ? null
        : { id: row.photo_id, version: photoVersionOf(row.photo_sha256) },
    manual:
      row.manual_byte_size === null || row.manual_filename === null
        ? null
        : { byteSize: row.manual_byte_size, filename: row.manual_filename },
  };
}

/** Every machine whole, photo and spec included, or one group's, by name and then institution. */
export function listEquipment(only: EquipmentGroupKey | null): readonly Equipment[] {
  const db = getDb();
  const rows = db
    .prepare(
      `${SELECT_MACHINE} WHERE ? IS NULL OR e.group_key = ?
        ORDER BY e.name COLLATE NOCASE, COALESCE(e.institution, '') COLLATE NOCASE`,
    )
    .all(only, only) as MachineRow[];
  const facts = factsByMachine(db, null);
  return rows.map((row) => machineOf(row, facts));
}

/**
 * Every machine, one entry per group in registry order, with a group that holds
 * none left out. The summary alone, because the flow and slot pages hand it to
 * the browser and have no use for a photo or a spec.
 */
export function listEquipmentByGroup(): readonly EquipmentGroupListing[] {
  const machines = listEquipment(null);
  return EQUIPMENT_GROUPS.map((group) => ({
    group,
    machines: machines
      .filter((machine) => machine.group.key === group.key)
      .map(({ id, name, institution, status, capabilities, directUse }) => ({
        id,
        name,
        institution,
        status,
        capabilities,
        directUse,
      })),
  })).filter((entry) => entry.machines.length > 0);
}

export function readEquipment(id: EquipmentId): Equipment | null {
  return readMachine(getDb(), id);
}

function readMachine(db: Database.Database, id: EquipmentId): Equipment | null {
  const row = db.prepare(`${SELECT_MACHINE} WHERE e.id = ?`).get(id) as MachineRow | undefined;
  return row === undefined ? null : machineOf(row, factsByMachine(db, id));
}

export function requireMachine(db: Database.Database, id: EquipmentId): Equipment {
  const machine = readMachine(db, id);
  if (machine === null) throw new AccountError("not_found");
  return machine;
}

export function createEquipment(editor: EquipmentEditorCaller, input: EquipmentDraftInput): EquipmentId {
  const draft = draftOf(input);
  const db = getDb();
  return db.transaction(() => {
    const id = writing(
      () =>
        Number(
          db
            .prepare(
              `INSERT INTO equipment (group_key, name, institution, info, spec_json, deposition_method,
                                      direct_use, created_by_user_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              draft.group.key,
              draft.name,
              draft.institution,
              draft.info,
              JSON.stringify(draft.spec),
              draft.method,
              draft.directUse ? 1 : 0,
              editor.userId,
            ).lastInsertRowid,
        ) as EquipmentId,
    );
    writeCapabilities(db, id, draft);
    writeFacts(db, id, draft);
    return id;
  })();
}

/**
 * Replaces every field the dialog holds, the capabilities, the method and
 * 0069's facts included. The status, the photo and the manual have their own
 * commands.
 *
 * Moving a machine to another process is refused while a flow step names it,
 * as its machine or as its 측정 장비, because that step would then hold a
 * machine `assertMachineFits` or `assertMeasuringMachine` refuses. A
 * move that is allowed still refuses a link the new process does not list; the
 * dialog sends only the new process's catalogs, so that refusal is for a caller
 * other than the dialog.
 */
export function updateEquipment(editor: EquipmentEditorCaller, id: EquipmentId, input: EquipmentDraftInput): void {
  void editor;
  const draft = draftOf(input);
  const db = getDb();
  const changed = db.transaction(() => {
    const moved = db
      .prepare(
        `SELECT 1 FROM equipment e
           JOIN flow_steps s ON s.equipment_id = e.id OR s.measured_equipment_id = e.id
          WHERE e.id = ? AND e.group_key <> ? LIMIT 1`,
      )
      .get(id, draft.group.key);
    if (moved !== undefined) throw new AccountError("equipment_group_in_use");
    const written = writing(() =>
      db
        .prepare(
          `UPDATE equipment
              SET group_key = ?, name = ?, institution = ?, info = ?, spec_json = ?, deposition_method = ?,
                  direct_use = ?
            WHERE id = ?`,
        )
        .run(
          draft.group.key,
          draft.name,
          draft.institution,
          draft.info,
          JSON.stringify(draft.spec),
          draft.method,
          draft.directUse ? 1 : 0,
          id,
        ),
    );
    if (written.changes > 0) {
      writeCapabilities(db, id, draft);
      writeFacts(db, id, draft);
    }
    return written;
  })();
  if (changed.changes === 0) throw new AccountError("not_found");
}

export function setEquipmentStatus(
  editor: EquipmentEditorCaller,
  id: EquipmentId,
  input: EquipmentStatusInput,
): void {
  const reason = input.kind === "unavailable" ? input.reason.trim() : null;
  if (input.kind === "unavailable" && (reason === "" || (reason?.length ?? 0) > REASON_MAX)) {
    throw new AccountError("invalid_input", { field: "reason" });
  }
  const changed = getDb()
    .prepare(
      `UPDATE equipment
          SET status = ?, status_reason = ?, status_changed_by_user_id = ?, status_changed_at = datetime('now')
        WHERE id = ?`,
    )
    .run(input.kind, reason, editor.userId as UserId, id);
  if (changed.changes === 0) throw new AccountError("not_found");
}

/**
 * The machine a step of this type is born holding: the group's only machine,
 * available or not, where the registry says the group prefills. Null otherwise.
 */
export function soleMachineFor(db: Database.Database, stepType: string): EquipmentId | null {
  const group = equipmentGroupOf(stepType);
  if (group === null || !group.prefillsSoleMachine) return null;
  const rows = db.prepare("SELECT id FROM equipment WHERE group_key = ? LIMIT 2").all(group.key) as {
    id: number;
  }[];
  return rows.length === 1 ? (rows[0].id as EquipmentId) : null;
}

/**
 * Refuses a machine a step of this type may not name: a step type that picks no
 * machine, a machine that does not exist, and a machine of another group. A
 * machine marked 사용 불가 fits; the pane warns about it and nothing refuses it.
 */
export function assertMachineFits(db: Database.Database, stepType: StepType, id: EquipmentId): void {
  const group = machineGroupOfStep(stepType);
  const row = db.prepare("SELECT group_key FROM equipment WHERE id = ?").get(id) as
    | { group_key: string }
    | undefined;
  if (group === null || row === undefined || row.group_key !== group.key) {
    throw new AccountError("invalid_input", { field: "equipmentId", stepType, equipmentId: id });
  }
}

/** Refuses a 측정 장비 that is not a machine of the `measurement` group. 사용 불가 fits, as above. */
export function assertMeasuringMachine(db: Database.Database, id: EquipmentId): void {
  const row = db.prepare("SELECT group_key FROM equipment WHERE id = ?").get(id) as
    | { group_key: string }
    | undefined;
  if (row === undefined || row.group_key !== "measurement") {
    throw new AccountError("invalid_input", { field: "measuredEquipmentId", equipmentId: id });
  }
}

/**
 * Refused while a flow step names the machine, as its machine or as its 측정
 * 장비, because the step's record of what it ran on would go with it. The
 * photo's and the manual's rows go with the machine by cascade, and their files
 * are unlinked once the rows are gone.
 */
export function deleteEquipment(editor: EquipmentEditorCaller, id: EquipmentId): void {
  void editor;
  const db = getDb();
  const files = db.transaction(() => {
    const used = db
      .prepare("SELECT 1 FROM flow_steps WHERE equipment_id = ? OR measured_equipment_id = ? LIMIT 1")
      .get(id, id);
    if (used !== undefined) {
      throw new AccountError("equipment_in_use");
    }
    const stored = db
      .prepare(
        `SELECT relative_path FROM equipment_photos WHERE equipment_id = ?
         UNION ALL SELECT relative_path FROM equipment_manuals WHERE equipment_id = ?`,
      )
      .all(id, id) as { relative_path: string }[];
    if (db.prepare("DELETE FROM equipment WHERE id = ?").run(id).changes === 0) {
      throw new AccountError("not_found");
    }
    return stored;
  })();
  for (const file of files) removeStoredFile(equipmentStorageRoot(), file.relative_path);
}
