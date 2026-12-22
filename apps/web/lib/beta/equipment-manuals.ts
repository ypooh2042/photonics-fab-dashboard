import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import { removeStoredFile } from "./catalog-files";
import { requireMachine, type EquipmentId } from "./equipment";
import { AccountError } from "./errors";
import type { EquipmentEditorCaller } from "./session";
import { hasPdfExtension, looksLikePdf } from "./step-files";
import { equipmentStorageRoot } from "./storage";

/**
 * A machine's one 사용법 PDF, stored the way its photo is (equipment-photos.ts)
 * and read as a PDF the way a dicing request is. step-files.ts says why the
 * route hands it out as an attachment and never inline.
 */

/**
 * 64 MiB. The largest manual the owner holds is about 37 MiB, scanned pages and
 * all. The refusal's sentence names this number in both languages.
 */
export const MAX_EQUIPMENT_MANUAL_BYTES = 64 * 1024 * 1024;

const FILENAME_MAX = 255;

export interface EquipmentManual {
  readonly id: number;
  readonly equipmentId: EquipmentId;
  readonly relativePath: string;
  readonly byteSize: number;
  /** What the download is called. Never part of a path. */
  readonly originalFilename: string;
}

interface ManualRow {
  id: number;
  equipment_id: number;
  relative_path: string;
  byte_size: number;
  original_filename: string;
}

export function findEquipmentManual(equipmentId: EquipmentId): EquipmentManual | null {
  const row = getDb()
    .prepare(
      "SELECT id, equipment_id, relative_path, byte_size, original_filename FROM equipment_manuals WHERE equipment_id = ?",
    )
    .get(equipmentId) as ManualRow | undefined;
  if (row === undefined) return null;
  return {
    id: row.id,
    equipmentId: row.equipment_id as EquipmentId,
    relativePath: row.relative_path,
    byteSize: row.byte_size,
    originalFilename: row.original_filename,
  };
}

export function equipmentManualAbsolutePath(manual: EquipmentManual): string {
  return path.join(equipmentStorageRoot(), manual.relativePath);
}

/**
 * The name within the column's bound, its extension kept. Cut by code point,
 * because half a surrogate pair cannot be encoded into the download's header.
 */
function boundedPdfName(name: string): string {
  if (name.length <= FILENAME_MAX) return name;
  const extension = path.extname(name);
  let stem = "";
  for (const character of path.basename(name, extension)) {
    if (stem.length + character.length + extension.length > FILENAME_MAX) break;
    stem += character;
  }
  return `${stem}${extension}`;
}

/**
 * Stores the manual, replacing whatever the machine had, in storeEquipmentPhoto's
 * order: the machine is checked before a byte is written, and the old file is
 * unlinked only after the row is replaced.
 */
export function storeEquipmentManual(
  editor: EquipmentEditorCaller,
  equipmentId: EquipmentId,
  filename: string,
  bytes: Buffer,
): EquipmentManual {
  const db = getDb();
  requireMachine(db, equipmentId);

  if (bytes.byteLength > MAX_EQUIPMENT_MANUAL_BYTES) {
    throw new AccountError("equipment_manual_too_large", {
      byteSize: bytes.byteLength,
      maxBytes: MAX_EQUIPMENT_MANUAL_BYTES,
    });
  }
  const name = filename.trim();
  if (!hasPdfExtension(name) || !looksLikePdf(bytes)) throw new AccountError("equipment_manual_unreadable");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const relativePath = `m${equipmentId}-${sha256.slice(0, 16)}.pdf`;
  mkdirSync(equipmentStorageRoot(), { recursive: true });
  writeFileSync(path.join(equipmentStorageRoot(), relativePath), bytes);

  const previous = findEquipmentManual(equipmentId);
  const stored = db.transaction(() => {
    db.prepare("DELETE FROM equipment_manuals WHERE equipment_id = ?").run(equipmentId);
    db.prepare(
      `INSERT INTO equipment_manuals (equipment_id, relative_path, byte_size, sha256, original_filename, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(equipmentId, relativePath, bytes.byteLength, sha256, boundedPdfName(name), editor.userId);
    const row = findEquipmentManual(equipmentId);
    if (row === null) throw new Error("the equipment manual row vanished inside its own transaction");
    return row;
  })();

  if (previous !== null && previous.relativePath !== relativePath) {
    removeStoredFile(equipmentStorageRoot(), previous.relativePath);
  }
  return stored;
}

export function removeEquipmentManual(editor: EquipmentEditorCaller, equipmentId: EquipmentId): void {
  void editor;
  const db = getDb();
  requireMachine(db, equipmentId);
  const previous = findEquipmentManual(equipmentId);
  if (previous === null) return;
  db.prepare("DELETE FROM equipment_manuals WHERE equipment_id = ?").run(equipmentId);
  removeStoredFile(equipmentStorageRoot(), previous.relativePath);
}
