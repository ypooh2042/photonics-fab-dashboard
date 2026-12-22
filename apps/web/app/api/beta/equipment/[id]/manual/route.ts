import { readFile } from "node:fs/promises";
import { z } from "zod";
import { equipmentIdParamSchema } from "@/lib/beta/equipment";
import {
  MAX_EQUIPMENT_MANUAL_BYTES,
  equipmentManualAbsolutePath,
  findEquipmentManual,
  removeEquipmentManual,
  storeEquipmentManual,
} from "@/lib/beta/equipment-manuals";
import { AccountError } from "@/lib/beta/errors";
import { contentDispositionFor } from "@/lib/beta/layout-name";
import { defineFileRoute, defineFormRoute, defineRoute } from "@/lib/beta/route";
import { STEP_FILE_TYPE } from "@/lib/beta/step-files";

/**
 * A machine's 사용법 PDF. Any signed-in account downloads it; only an editor
 * writes it.
 *
 * ATTACHMENT, NEVER INLINE, unlike the photo next door. A PDF can carry script,
 * and saving it keeps it out of a viewer inside this origin; step-files.ts
 * carries the argument.
 */
export const GET = defineFileRoute({
  params: equipmentIdParamSchema,
  handler: async (params) => {
    const manual = findEquipmentManual(params.id);
    if (manual === null) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(equipmentManualAbsolutePath(manual));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": STEP_FILE_TYPE,
        "content-length": String(bytes.byteLength),
        "x-content-type-options": "nosniff",
        "content-disposition": contentDispositionFor(manual.originalFilename),
        "cache-control": "private, no-store",
      },
    });
  },
});

export const POST = defineFormRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: z.object({ file: z.file() }),
  handler: async ({ file }, params, editor) => {
    if (file.size > MAX_EQUIPMENT_MANUAL_BYTES) {
      throw new AccountError("equipment_manual_too_large", {
        byteSize: file.size,
        maxBytes: MAX_EQUIPMENT_MANUAL_BYTES,
      });
    }
    const stored = storeEquipmentManual(editor, params.id, file.name, Buffer.from(await file.arrayBuffer()));
    return { manual: { id: stored.id } };
  },
});

export const DELETE = defineRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: z.object({}),
  handler: async (_input, params, editor) => {
    removeEquipmentManual(editor, params.id);
    return { equipment: { id: params.id } };
  },
});
