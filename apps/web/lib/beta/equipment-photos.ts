import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import {
  IMAGE_REFUSALS,
  MAX_CATALOG_IMAGE_BYTES,
  imageExtensionOf,
  readImage,
  removeStoredFile,
  type CatalogImageType,
} from "./catalog-files";
import { photoVersionOf, requireMachine, type EquipmentId } from "./equipment";
import { AccountError } from "./errors";
import type { EquipmentEditorCaller } from "./session";
import { equipmentStorageRoot } from "./storage";

/**
 * A machine's one photo. The rules about the bytes are the catalog picture's,
 * imported rather than restated: the same cap, the same three raster formats
 * sniffed from the bytes, the same refusal codes.
 */

export interface EquipmentPhoto {
  readonly id: number;
  readonly equipmentId: EquipmentId;
  readonly relativePath: string;
  readonly byteSize: number;
  readonly contentType: CatalogImageType;
  /** The `v` in the photo's address, as `EquipmentPhotoRef` carries it. */
  readonly version: string;
}

interface PhotoRow {
  id: number;
  equipment_id: number;
  relative_path: string;
  byte_size: number;
  content_type: CatalogImageType;
  sha256: string;
}

function photoOf(row: PhotoRow): EquipmentPhoto {
  return {
    id: row.id,
    equipmentId: row.equipment_id as EquipmentId,
    relativePath: row.relative_path,
    byteSize: row.byte_size,
    contentType: row.content_type,
    version: photoVersionOf(row.sha256),
  };
}

export function findEquipmentPhoto(equipmentId: EquipmentId): EquipmentPhoto | null {
  const row = getDb()
    .prepare(
      "SELECT id, equipment_id, relative_path, byte_size, content_type, sha256 FROM equipment_photos WHERE equipment_id = ?",
    )
    .get(equipmentId) as PhotoRow | undefined;
  return row === undefined ? null : photoOf(row);
}

export function equipmentPhotoAbsolutePath(photo: EquipmentPhoto): string {
  return path.join(equipmentStorageRoot(), photo.relativePath);
}

/**
 * Stores the photo, replacing whatever the machine had. The machine is checked
 * before a byte is written, and the old file is unlinked only after the row is
 * replaced, which is storeCatalogImage's order and its reason.
 */
export function storeEquipmentPhoto(
  editor: EquipmentEditorCaller,
  equipmentId: EquipmentId,
  filename: string,
  bytes: Buffer,
): EquipmentPhoto {
  const db = getDb();
  requireMachine(db, equipmentId);

  const reading = readImage(filename, bytes);
  if (reading.kind === "refused") {
    throw new AccountError(IMAGE_REFUSALS[reading.reason], {
      byteSize: bytes.byteLength,
      maxBytes: MAX_CATALOG_IMAGE_BYTES,
    });
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const relativePath = `e${equipmentId}-${sha256.slice(0, 16)}${imageExtensionOf(reading.contentType)}`;
  mkdirSync(equipmentStorageRoot(), { recursive: true });
  writeFileSync(path.join(equipmentStorageRoot(), relativePath), bytes);

  const previous = findEquipmentPhoto(equipmentId);
  const stored = db.transaction(() => {
    db.prepare("DELETE FROM equipment_photos WHERE equipment_id = ?").run(equipmentId);
    db.prepare(
      `INSERT INTO equipment_photos (equipment_id, relative_path, byte_size, sha256, content_type, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(equipmentId, relativePath, bytes.byteLength, sha256, reading.contentType, editor.userId);
    const row = findEquipmentPhoto(equipmentId);
    if (row === null) throw new Error("the equipment photo row vanished inside its own transaction");
    return row;
  })();

  if (previous !== null && previous.relativePath !== relativePath) {
    removeStoredFile(equipmentStorageRoot(), previous.relativePath);
  }
  return stored;
}

export function removeEquipmentPhoto(editor: EquipmentEditorCaller, equipmentId: EquipmentId): void {
  void editor;
  const db = getDb();
  requireMachine(db, equipmentId);
  const previous = findEquipmentPhoto(equipmentId);
  if (previous === null) return;
  db.prepare("DELETE FROM equipment_photos WHERE equipment_id = ?").run(equipmentId);
  removeStoredFile(equipmentStorageRoot(), previous.relativePath);
}
