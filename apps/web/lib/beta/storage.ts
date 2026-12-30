import { rmSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { AccountError } from "./errors";
import type { FlowReader } from "./flow-shares";
import type { UserId } from "./ids";
import type { ActiveCaller } from "./session";
import type { SlotRunner } from "./slots";
import { STEP_ATTACHMENT_DIRECTORY } from "./step-attachment-directory";
import { STEP_PHOTO_DIRECTORY } from "./step-photo-directory";

/**
 * Byte accounting for the new surface. Unit 1 ships the reader, the quota
 * assertion and the ownership lookup. It ships no writer, so layout_files
 * stays empty until the unit that accepts uploads, which inherits the
 * accounting rather than inventing a second one.
 */

/**
 * 3 GiB. Raised from 2 GiB in 0012, because the owner's layouts run to 500 MB
 * and four of those is not an allowance.
 *
 * This is the one place the number lives. The users column carries a NOT NULL
 * DEFAULT of 2 GiB from 0001, and before 0012 the signup INSERT did not name
 * the column, so the schema decided every account's quota and this constant was
 * reached only when a SELECT found no row. accounts.ts now binds this value, so
 * the default is a backstop nothing reaches.
 */
export const DEFAULT_QUOTA_BYTES = 3 * 1024 * 1024 * 1024;

/**
 * One table of owned bytes, read as the two questions a storage line asks about
 * it. They are not the same question and the rows that answer them are not the
 * same rows, which is why `countedRows` exists rather than both figures coming
 * off `COUNT(*)`.
 *
 * `bytes` counts every row, previews included, because a preview occupies the
 * allowance exactly as the layout does. `countedRows` counts the layouts, which
 * is what the two pages printing the figure call it: the analyzer's preview is a
 * second file about the first rather than a second layout, and a dicing request
 * sheet is not a layout at all.
 */
interface OwnedByteTable {
  readonly table: string;
  /**
   * The predicate that leaves one row per layout. `FALSE` for a table holding
   * something that is not one, whose bytes are counted and whose rows are not.
   */
  readonly countedRows: string;
}

/**
 * Every table whose rows are bytes a person owns. Both figures are derived from
 * this list on every read, with no counter column anywhere: a counter would
 * have two writers, upload and delete, and would drift the first time either
 * crashed between the file operation and the counter update.
 *
 * schema-drift.test.ts reads sqlite_master and fails when a table carries
 * owner_user_id without appearing here, so a later unit cannot add owned bytes
 * that the quota silently does not count. Every table here must carry
 * owner_user_id, byte_size and deleted_at.
 */
const OWNED_BYTE_TABLE_SPECS: readonly OwnedByteTable[] = [
  // enqueueLayout writes exactly one `gds` row per layouts
  // row, in the same transaction as the layout itself, so this predicate is a
  // layout count, and a layout still being analyzed counts.
  { table: "layout_files", countedRows: "kind = 'gds'" },
  // The dicing request sheets, which 0047 gave an owner so they could be here.
  // F4: the allowance printed on /account could be walked around entirely
  // while these bytes sat outside it, because the 4 MiB cap is per step and
  // nothing caps the steps. No row here is a layout, so it adds bytes and no
  // count.
  { table: "step_files", countedRows: "FALSE" },
];

/** The table names alone, for the drift check that asks what the database holds. */
export const OWNED_BYTE_TABLES: readonly string[] = OWNED_BYTE_TABLE_SPECS.map((spec) => spec.table);

export interface StorageUsage {
  readonly usedBytes: number;
  readonly quotaBytes: number;
  /**
   * How many layouts this person has stored, not how many files those layouts
   * came to. D199: the page read `248.47 KiB / 3.00 GiB (12)` over six layouts
   * because this was a row count and each layout carries a preview row too.
   *
   * So `usedBytes` can move while this stands still, and from 0047 the dicing
   * request sheets are the second way that happens.
   */
  readonly layoutCount: number;
}

export interface LayoutFile {
  readonly id: number;
  readonly ownerUserId: UserId;
  readonly relativePath: string;
  readonly byteSize: number;
  readonly sha256: string;
  /** `png` and `svg` are the two shapes an analyzer preview arrives in; which one a layout got is this column, not the layouts row. */
  readonly kind: "gds" | "svg" | "png" | "derived";
  readonly createdAt: string;
}

// The two aggregates sit side by side in one query off one list, so the day a
// second table of owned bytes arrives it cannot answer one question and not the
// other.
const USAGE_SQL = OWNED_BYTE_TABLE_SPECS.map(
  (spec) =>
    `SELECT COALESCE(SUM(byte_size), 0) AS bytes,
            COALESCE(SUM(CASE WHEN ${spec.countedRows} THEN 1 ELSE 0 END), 0) AS counted
       FROM ${spec.table} WHERE owner_user_id = ? AND deleted_at IS NULL`,
).join(" UNION ALL ");

export function readStorageUsage(db: Database.Database, caller: ActiveCaller): StorageUsage {
  const rows = db.prepare(USAGE_SQL).all(...OWNED_BYTE_TABLE_SPECS.map(() => caller.userId)) as {
    bytes: number;
    counted: number;
  }[];
  const quota = db.prepare("SELECT storage_quota_bytes AS q FROM users WHERE id = ?").get(caller.userId) as
    | { q: number }
    | undefined;

  return {
    usedBytes: rows.reduce((total, row) => total + row.bytes, 0),
    layoutCount: rows.reduce((total, row) => total + row.counted, 0),
    quotaBytes: quota?.q ?? DEFAULT_QUOTA_BYTES,
  };
}

const USAGE_BY_OWNER_SQL = `SELECT owner_user_id, SUM(byte_size) AS bytes FROM (
  ${OWNED_BYTE_TABLE_SPECS.map(
    (spec) => `SELECT owner_user_id, byte_size FROM ${spec.table} WHERE deleted_at IS NULL`,
  ).join(" UNION ALL ")}
) GROUP BY owner_user_id`;

/** One query for the whole admin listing, so the page has no per-row read. */
export function readUsageByOwner(db: Database.Database): Map<number, StorageUsage["usedBytes"]> {
  const rows = db.prepare(USAGE_BY_OWNER_SQL).all() as { owner_user_id: number; bytes: number }[];
  return new Map(rows.map((row) => [row.owner_user_id, row.bytes]));
}

export function getStorageUsage(caller: ActiveCaller): StorageUsage {
  return readStorageUsage(getDb(), caller);
}

/**
 * How full an allowance is, as a name rather than a percentage, so the one
 * place the thresholds are decided is here and a page cannot invent its own.
 * The four levels are the four capacity colours the beta design system already
 * defines, which exist because capacity is this tool's core signal.
 */
export type StorageFillLevel = "ok" | "warn" | "over" | "full";

export function storageFillLevel(usage: StorageUsage): StorageFillLevel {
  // A zero allowance is full by definition, and dividing by it would not be.
  if (usage.quotaBytes <= 0) return "full";
  const fraction = usage.usedBytes / usage.quotaBytes;
  if (fraction >= 1) return "full";
  if (fraction >= 0.9) return "over";
  if (fraction >= 0.75) return "warn";
  return "ok";
}

/** The one place the quota policy is enforced. The unit that accepts uploads calls this before writing a byte. */
export function assertWithinQuota(caller: ActiveCaller, additionalBytes: number): void {
  const usage = getStorageUsage(caller);
  if (usage.usedBytes + additionalBytes > usage.quotaBytes) {
    throw new AccountError("quota_exceeded", {
      usedBytes: usage.usedBytes,
      quotaBytes: usage.quotaBytes,
      additionalBytes,
    });
  }
}

/**
 * Derived from DB_PATH rather than its own setting, so the data directory has
 * one source of truth that lib/db.ts already owns.
 */
export function betaDataRoot(): string {
  // The turbopackIgnore marker is the same one lib/db.ts carries on the same
  // expression. Without it the bundler reports this as a dynamic require it
  // cannot trace, which is a warning here and noise in every build log.
  const dbPath = path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    process.env.DB_PATH ?? "../../data/fab_dashboard.sqlite",
  );
  return path.dirname(dbPath);
}

/** The one directory every person's layout storage sits directly inside. */
export function layoutStorageRoot(): string {
  return path.join(betaDataRoot(), "layouts");
}

/**
 * Where the pictures a catalog entry carries live.
 *
 * Beside the layout root rather than inside it, because these bytes belong to
 * the lab rather than to a person: nothing under here is counted against an
 * allowance and removeLayoutStorageDir must never reach it when an account is
 * deleted. 0017 says why the rows are their own table for the same reason.
 */
export function catalogStorageRoot(): string {
  return path.join(betaDataRoot(), "catalog");
}

/** Where a machine's photo and manual live. The lab's bytes rather than a person's, like the catalog's, so no allowance counts them. */
export function equipmentStorageRoot(): string {
  return path.join(betaDataRoot(), "equipment");
}

/**
 * Where the document a dicing request goes out with lives.
 *
 * Beside the layout root rather than inside it, and the reason is the opposite
 * of the catalog's. These bytes are one designer's and 0047 put them inside that
 * person's allowance, but the stored name is `s<stepId>-<digest>.pdf`, so the
 * directory is flat and keyed on the step: there is no `step-requests/u<id>` for
 * a retirement to remove and removeLayoutStorageDir must still never reach in
 * here. account-removal.ts therefore reads the rows for their paths before the
 * transaction that deletes them and unlinks each one through
 * removeStepFileBytes, which carries this file's own containment check.
 */
export function stepRequestStorageRoot(): string {
  return path.join(betaDataRoot(), "step-requests");
}

/**
 * Where the documents 의뢰 시 유의사항 hands a designer live. The layout
 * template they draw on top of, and the dicing request forms.
 *
 * Beside the layout root rather than inside it, for the catalog's reason: these
 * bytes belong to the lab rather than to a person, so nothing under here is
 * counted against an allowance and removeLayoutStorageDir must never reach it
 * when an account is retired.
 *
 * Fixed files rather than a table because the lab has one of each and nothing
 * records which one a layout was drawn on or which form a commission went out
 * with. A row would be a second place to keep that in step with what is on
 * disk. design-rule-documents.ts names them and says what each one is served
 * as; this is only the directory they sit in.
 *
 * NOT IN GIT. This repository is public and all of them are the owner's own
 * documents, so they are placed on the live box by hand; deploy/README.md says
 * where. Without one the route answers 404, which is the whole of the failure.
 */
export function designRuleStorageRoot(): string {
  return path.join(betaDataRoot(), "design-rules");
}

/**
 * Where the photos inside the long process descriptions live.
 *
 * Beside the layout root rather than inside it, for the catalog's reason and the
 * design rules': these bytes belong to the lab rather than to a person, so
 * nothing under here is counted against an allowance and removeLayoutStorageDir
 * must never reach it when an account is retired.
 *
 * One directory per step type under this root, mirroring `docs/<type>/`, because
 * that folder is the owner's own unit: a picture arrives by being dropped into
 * one, which is also how the Obsidian embed beside it resolves. Five names sit
 * in two folders each, `emc_14.jpg` and `1.png` through `4.png`, byte-identical
 * today, and either copy of each can be replaced on its own.
 *
 * NOT IN GIT. `docs/**` image bytes are gitignored because the NNFC screenshots
 * carry a real name and an account id and this repository is public. So are the
 * seven markdown documents beside them, which left git in 3625045 for a reason of
 * their own, namely that they are the lab's teaching material. `{{adminName}}`
 * is still what keeps the admin's name and address out of a file either way.
 *
 * WHY THE TWO ROOTS DIFFER NOW THAT NEITHER IS IN GIT. The markdown is read
 * where the owner writes it, `docs/<type>/`, because that is what makes editing
 * in Obsidian and reloading the page the whole loop; lib/beta/step-descriptions.ts
 * holds that argument. The bytes are read from the data root instead, where every
 * other blob this app serves already lives and where `DB_PATH` moves the lot of
 * them together for a test or a second box. The price of the split is that the
 * copy here goes stale until somebody reruns deploy/README.md's command, and a
 * photo nobody has placed is a 404 from /api/beta/step-photos rather than a
 * broken page.
 */
export function stepPhotoStorageRoot(): string {
  return path.join(betaDataRoot(), STEP_PHOTO_DIRECTORY);
}

/**
 * Where the files the long process descriptions offer for download live. One
 * today, the photomask order form 포토리소그래피 links.
 *
 * Beside the photo root and shaped exactly like it, one directory per step
 * type, for every reason `stepPhotoStorageRoot` above gives. These bytes are
 * the lab's rather than a person's, so nothing under here is counted against an
 * allowance and `removeLayoutStorageDir` must never reach it. The folder is the
 * unit because that is how an Obsidian link beside the owner's prose resolves.
 *
 * `step-files` AND NOT `step-attachments`, WHICH IS A NAME COLLISION AND NOT A
 * PREFERENCE. `stepRequestStorageRoot` above already owns the dicing request
 * sheets, and lib/beta/step-files.ts is the module that writes them, so the
 * code for this one is lib/beta/step-attachments.ts and its route is
 * /api/beta/step-attachments. The directory keeps the owner's own spelling
 * because they placed the first file in it by hand and deploy/README.md is
 * where an operator reads the path. The two never meet on disk:
 * `step-requests/` is flat and per step, `step-files/<type>/` is per document.
 * The name itself is in lib/beta/step-attachment-directory.ts, a leaf with no
 * imports, so this file does not reach a formula typesetter for one string;
 * that file says what the import cost before it moved.
 *
 * NOT IN GIT, for the markdown's reason and the photos'. `data/` is gitignored
 * whole, so the form is placed on the box by hand and a file nobody has placed
 * is a 404 from /api/beta/step-attachments rather than a broken page.
 */
export function stepAttachmentStorageRoot(): string {
  return path.join(betaDataRoot(), STEP_ATTACHMENT_DIRECTORY);
}

/** Keyed on the immutable numeric id rather than the username, so a rename never orphans a file. */
export function layoutStorageDir(userId: UserId): string {
  return path.join(layoutStorageRoot(), `u${userId}`);
}

/**
 * Removes one person's whole layout directory, which was everything they had
 * stored until 0047 charged the dicing sheets to them as well; those are a flat
 * root and account-removal.ts unlinks them row by row.
 *
 * The path is derived from the id and never from a client value, and is still
 * checked against the root before
 * anything is unlinked: `u${userId}` is string interpolation, so an id that is
 * not the number the type claims turns it into a traversal. deleteSubmission on
 * the old surface calls rmSync on a stored path with no such check, and that is
 * the bug class this must not repeat.
 */
export function removeLayoutStorageDir(userId: UserId): void {
  const root = path.resolve(layoutStorageRoot());
  const dir = path.resolve(layoutStorageDir(userId));
  if (path.dirname(dir) !== root || path.basename(dir) !== `u${userId}`) {
    throw new Error(`refusing to remove ${dir}: it is not a direct child of ${root}`);
  }
  rmSync(dir, { recursive: true, force: true });
}

/** Every row, soft-deleted ones included: the question is whether this person ever owned bytes. */
export function countLayoutFileRows(db: Database.Database, userId: UserId): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?").get(userId) as {
    n: number;
  };
  return row.n;
}

/**
 * Drops the rows, not the files. Usage is derived from this table, so it has to
 * be the truth; the caller removes the directory after the transaction commits.
 */
export function deleteLayoutFileRows(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM layout_files WHERE owner_user_id = ?").run(userId);
}

interface LayoutFileRow {
  id: number;
  owner_user_id: number;
  relative_path: string;
  byte_size: number;
  sha256: string;
  kind: LayoutFile["kind"];
  created_at: string;
}

const SELECT_LAYOUT_FILES = `
  SELECT id, owner_user_id, relative_path, byte_size, sha256, kind, created_at
    FROM layout_files`;

function layoutFileFrom(row: LayoutFileRow | undefined): LayoutFile | null {
  if (!row) return null;
  return {
    id: row.id,
    ownerUserId: row.owner_user_id as UserId,
    relativePath: row.relative_path,
    byteSize: row.byte_size,
    sha256: row.sha256,
    kind: row.kind,
    createdAt: row.created_at,
  };
}

/**
 * The ownership check every new-surface download runs. Returning null for a
 * file owned by someone else rather than throwing forbidden keeps the two
 * cases, missing and not yours, indistinguishable to the caller.
 */
export function findOwnedLayoutFile(db: Database.Database, caller: ActiveCaller, id: number): LayoutFile | null {
  return layoutFileFrom(
    db
      .prepare(`${SELECT_LAYOUT_FILES} WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`)
      .get(id, caller.userId) as LayoutFileRow | undefined,
  );
}

/**
 * The same row for somebody whose authority over these bytes is the slot they
 * have to run rather than owning them.
 *
 * The proof is a parameter so a call site that never established it has nothing
 * to pass. runsSlotHoldingLayoutFile in lib/beta/bookings.ts is its one
 * producer, and it returns the proof rather than a boolean for exactly this.
 *
 * It keeps the `deleted_at` filter, which is not an authorization check: a
 * soft-deleted row's bytes are already unlinked, so serving one would be a 404
 * from the filesystem a moment later.
 */
export function findLayoutFileAsRunner(
  db: Database.Database,
  runner: SlotRunner,
  id: number,
): LayoutFile | null {
  return layoutFileFrom(
    db.prepare(`${SELECT_LAYOUT_FILES} WHERE id = ? AND deleted_at IS NULL`).get(id) as
      | LayoutFileRow
      | undefined,
  );
}

/**
 * The PNG preview of the layout a shared flow is drawn from.
 *
 * It takes no file id, so the proof opens one picture and there is no way to ask
 * it for the GDS or for another layout's. The owner clause is
 * SELECT_CHIP_SUMMARIES' second lock, for its reason.
 */
export function findPreviewFileAsReader(db: Database.Database, reader: FlowReader): LayoutFile | null {
  return layoutFileFrom(
    db
      .prepare(
        `${SELECT_LAYOUT_FILES}
          WHERE kind = 'png' AND deleted_at IS NULL
            AND id = (SELECT l.svg_file_id
                        FROM chips c JOIN layouts l ON l.id = c.layout_id AND l.owner_user_id = c.owner_user_id
                       WHERE c.id = ? AND l.deleted_at IS NULL AND l.analysis_state = 'ready')`,
      )
      .get(reader.chipId) as LayoutFileRow | undefined,
  );
}

export function layoutFileAbsolutePath(file: LayoutFile): string {
  return path.join(layoutStorageDir(file.ownerUserId), file.relativePath);
}
