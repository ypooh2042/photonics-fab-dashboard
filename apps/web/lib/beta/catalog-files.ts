import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { readEntryState, readSeenEntry, recordEntryChange, type CatalogEntryVersion } from "./catalog-entry-state";
import { nextPictureId } from "./catalog-ids";
import { AccountError } from "./errors";
import type { CatalogEditorCaller } from "./session";
import { catalogStorageRoot } from "./storage";
import type { CatalogOptionId } from "./step-registry";

/**
 * The picture a catalog entry carries, which today is one resist's measured
 * spin curve.
 *
 * WHY THERE IS A WHOLE MODULE FOR ONE IMAGE. An upload is a boundary, and this
 * one is a boundary into the lab's own data directory and back out through a
 * URL every signed-in designer can open. Three things have to be true of every
 * byte that goes in, and they are stated once here rather than at the route:
 * the file is small enough to be a chart, it is an image format a browser will
 * render as a picture and not as a document, and the name it is stored under
 * came from this module rather than from whoever uploaded it.
 *
 * SVG IS REFUSED AND THAT IS A SECURITY CONTROL RATHER THAN A PREFERENCE. An
 * SVG is a document: served inline it runs script in this site's own origin,
 * with the session cookie of whoever opened it. The download route serves these
 * inline because an <img> is the whole point, so the format has to be one that
 * cannot carry script. Three raster formats cover every way somebody exports a
 * chart.
 */

/**
 * 4 MiB.
 *
 * A spin curve is a chart, not a layout, so the 3 GiB allowance and the 1 GiB
 * per-layout cap next door are the wrong order of magnitude to reason from.
 * The figure is a judgement rather than a measurement, and the judgement is
 * this: an exported plot is small, and the way a measurement in somebody's
 * notebook actually reaches this page is a photograph of it, which is the
 * larger of the two by an order of magnitude. Four mebibytes is meant to take
 * the photograph and refuse anything that is plainly not a chart. Raise it the
 * first time a real upload is refused; nothing here depends on the number.
 *
 * These bytes are the lab's rather than one person's, so they are deliberately
 * outside the per-account allowance: 0017 says why the table carries no
 * owner_user_id.
 */
export const MAX_CATALOG_IMAGE_BYTES = 4 * 1024 * 1024;

/** What this surface will serve back, which is the same list 0017's CHECK pins. */
export const CATALOG_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type CatalogImageType = (typeof CATALOG_IMAGE_TYPES)[number];

const EXTENSIONS: Readonly<Record<CatalogImageType, readonly string[]>> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
};

/**
 * What the bytes actually are, read from their own leading bytes.
 *
 * The extension is what somebody typed and the browser's content type is what
 * their client claimed; neither is evidence. This is, and it is also where the
 * stored content_type comes from, so the header the download route sends
 * describes the bytes it is sending.
 */
export function sniffImageType(bytes: Buffer): CatalogImageType | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** The extension a stored picture of this type is written under. */
export function imageExtensionOf(contentType: CatalogImageType): string {
  return EXTENSIONS[contentType][0];
}

/** Whether the name ends in an extension this surface serves, which is the cheap refusal before any bytes are read. */
export function hasImageExtension(filename: string): boolean {
  const extension = path.extname(filename).toLowerCase();
  return CATALOG_IMAGE_TYPES.some((type) => EXTENSIONS[type].includes(extension));
}

/**
 * Both answers about one upload, as one reading.
 *
 * The extension and the sniff have to agree, which is a third rule neither of
 * them states alone. A PNG uploaded as `curve.webp` is somebody's mistake and
 * costs nothing to refuse; it is also the shape of the attempt that stores one
 * thing and gets it served as another.
 */
export type ImageReading =
  | { readonly kind: "image"; readonly contentType: CatalogImageType }
  | { readonly kind: "refused"; readonly reason: "empty" | "too_large" | "not_an_image" | "mismatched" };

export function readImage(filename: string, bytes: Buffer): ImageReading {
  if (bytes.byteLength === 0) return { kind: "refused", reason: "empty" };
  if (bytes.byteLength > MAX_CATALOG_IMAGE_BYTES) return { kind: "refused", reason: "too_large" };
  if (!hasImageExtension(filename)) return { kind: "refused", reason: "not_an_image" };

  const contentType = sniffImageType(bytes);
  if (contentType === null) return { kind: "refused", reason: "not_an_image" };

  const extension = path.extname(filename).toLowerCase();
  if (!EXTENSIONS[contentType].includes(extension)) return { kind: "refused", reason: "mismatched" };
  return { kind: "image", contentType };
}

export interface CatalogFile {
  readonly id: number;
  readonly optionId: CatalogOptionId;
  readonly relativePath: string;
  readonly byteSize: number;
  readonly contentType: CatalogImageType;
}

interface FileRow {
  id: number;
  option_id: number;
  relative_path: string;
  byte_size: number;
  content_type: CatalogImageType;
}

const SELECT_FILE = `SELECT id, option_id, relative_path, byte_size, content_type FROM catalog_files`;

function fileFrom(row: FileRow): CatalogFile {
  return {
    id: row.id,
    optionId: row.option_id as CatalogOptionId,
    relativePath: row.relative_path,
    byteSize: row.byte_size,
    contentType: row.content_type,
  };
}

/** The file one entry carries, or null. Used by every page that renders the picture. */
export function catalogFileOf(db: Database.Database, optionId: CatalogOptionId): CatalogFile | null {
  const row = db.prepare(`${SELECT_FILE} WHERE option_id = ?`).get(optionId) as FileRow | undefined;
  return row === undefined ? null : fileFrom(row);
}

/** Every entry that has one, for a page that lists entries and must not ask once per row. */
export function catalogFilesByOption(db: Database.Database): ReadonlyMap<number, CatalogFile> {
  const rows = db.prepare(SELECT_FILE).all() as FileRow[];
  return new Map(rows.map((row) => [row.option_id, fileFrom(row)]));
}

export function findCatalogFile(db: Database.Database, id: number): CatalogFile | null {
  const row = db.prepare(`${SELECT_FILE} WHERE id = ?`).get(id) as FileRow | undefined;
  return row === undefined ? null : fileFrom(row);
}

export function catalogFileAbsolutePath(file: CatalogFile): string {
  return path.join(catalogStorageRoot(), file.relativePath);
}

/**
 * Its own too-large code rather than the shared `file_too_large`, because that
 * one's sentence names a figure of its own and would tell a manager 32 MiB is
 * allowed directly under a box whose hint says 4.
 */
export const IMAGE_REFUSALS = {
  empty: "catalog_image_unreadable",
  too_large: "catalog_image_too_large",
  not_an_image: "catalog_image_unreadable",
  mismatched: "catalog_image_unreadable",
} as const;

/**
 * Which entries may carry a picture. Only a resist today, which is the rule
 * newCatalogOptionSchema already states for a typed spin curve: the two are the
 * same fact measured two ways, so they answer to the same list. 0017 says why
 * the table itself does not pin it.
 */
const CARRIES_A_PICTURE: readonly string[] = ["resist"];

/**
 * Stores the picture for one entry, replacing whatever it had.
 *
 * THE ROW IS CHECKED BEFORE A BYTE IS WRITTEN. Without that, an id naming no
 * entry wrote four mebibytes to disk and then died on the foreign key, which
 * answers 500 and leaves a file nothing references. The three things the row
 * has to say are that it is still the entry the form was opened on, that it is
 * on the list, and that it is a catalog whose entries carry a picture at all.
 *
 * The stored name is built here out of the entry's id and the digest of the
 * bytes, so nothing a caller sent ever reaches a path. The old file is unlinked
 * after the row is replaced, not before: a crash between the two leaves a file
 * nothing references, which costs disk, where the other order leaves a row
 * pointing at nothing, which costs a broken picture on every reader's page.
 *
 * The bytes do not go away with a rollback, so a command that fails after
 * writing them takes them off again, and only when it was the one that put them
 * there: the name is built from the content, so a file already under it is one
 * something else may be using.
 */
export function storeCatalogImage(
  editor: CatalogEditorCaller,
  optionId: CatalogOptionId,
  filename: string,
  bytes: Buffer,
  version: CatalogEntryVersion | undefined,
): CatalogFile {
  const db = getDb();
  let created: string | null = null;
  const write = db.transaction(() => {
    const before = readSeenEntry(db, optionId, version);
    if (!CARRIES_A_PICTURE.includes(before.catalogKey)) {
      throw new AccountError("invalid_input", { catalogKey: before.catalogKey });
    }

    const reading = readImage(filename, bytes);
    if (reading.kind === "refused") {
      throw new AccountError(IMAGE_REFUSALS[reading.reason], {
        byteSize: bytes.byteLength,
        maxBytes: MAX_CATALOG_IMAGE_BYTES,
      });
    }

    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const extension = imageExtensionOf(reading.contentType);
    const relativePath = `o${optionId}-${sha256.slice(0, 16)}${extension}`;

    mkdirSync(catalogStorageRoot(), { recursive: true });
    const target = path.join(catalogStorageRoot(), relativePath);
    if (!existsSync(target)) created = relativePath;
    writeFileSync(target, bytes);

    const held = catalogFileOf(db, optionId);
    // The picture already there, sent again. The row and the trail stay as they
    // are, and the bytes were still written, which mends a file lost off the disk.
    if (held !== null && before.picture === sha256) return { stored: held, previous: null };

    // Read before the old row goes, because the trail has its number only once this change is recorded.
    const nextId = nextPictureId(db);
    db.prepare("DELETE FROM catalog_files WHERE option_id = ?").run(optionId);
    db.prepare(
      `INSERT INTO catalog_files (id, option_id, relative_path, byte_size, sha256, content_type, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(nextId, optionId, relativePath, bytes.byteLength, sha256, reading.contentType, editor.userId);
    recordEntryChange(db, editor, optionId, "catalog_entry.pictured", before, readEntryState(db, optionId));
    const row = catalogFileOf(db, optionId);
    if (row === null) throw new Error("the catalog file row vanished inside its own transaction");
    return { stored: row, previous: held };
  });

  const { stored, previous } = (() => {
    try {
      return write();
    } catch (error) {
      if (created !== null) removeStoredFile(catalogStorageRoot(), created);
      throw error;
    }
  })();

  if (previous !== null && previous.relativePath !== stored.relativePath) removeCatalogFileBytes(previous);
  return stored;
}

/**
 * Unlinks one stored picture, after checking the path is a direct child of the
 * root it is supposed to be in.
 *
 * The path is built by this module and never by a caller, and it is still
 * checked, for the reason removeLayoutStorageDir gives: `o${optionId}` is
 * string interpolation, so an id that is not the number the type claims turns
 * it into a traversal, and deleteSubmission on the old surface is the bug this
 * must not repeat.
 */
export function removeCatalogFileBytes(file: CatalogFile): void {
  removeStoredFile(catalogStorageRoot(), file.relativePath);
}

/** The unlink itself, shared with a machine's photo and manual, which are stored the same way under their own root. */
export function removeStoredFile(storageRoot: string, relativePath: string): void {
  const root = path.resolve(storageRoot);
  const target = path.resolve(path.join(root, relativePath));
  if (path.dirname(target) !== root) {
    throw new Error(`refusing to remove ${target}: it is not a direct child of ${root}`);
  }
  rmSync(target, { force: true });
}
