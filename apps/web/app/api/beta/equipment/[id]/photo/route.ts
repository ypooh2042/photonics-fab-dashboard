import { readFile } from "node:fs/promises";
import { z } from "zod";
import { MAX_CATALOG_IMAGE_BYTES } from "@/lib/beta/catalog-files";
import { equipmentIdParamSchema } from "@/lib/beta/equipment";
import {
  equipmentPhotoAbsolutePath,
  findEquipmentPhoto,
  removeEquipmentPhoto,
  storeEquipmentPhoto,
} from "@/lib/beta/equipment-photos";
import { AccountError } from "@/lib/beta/errors";
import { defineFileRoute, defineFormRoute, defineRoute } from "@/lib/beta/route";

/**
 * A machine's photo. Any signed-in account reads it, because the registry is
 * shared information; only an editor writes it. Served inline under the type
 * the bytes were sniffed as, with nosniff beside it, as the catalog picture is.
 *
 * The browser keeps the photo when `v` names the bytes being sent, because a
 * replaced photo is a new address and the list draws every photo again on each
 * tab. Any other address could answer with other bytes later, so it is not kept.
 */
export const GET = defineFileRoute({
  params: equipmentIdParamSchema,
  handler: async (params, _reader, request) => {
    const photo = findEquipmentPhoto(params.id);
    if (photo === null) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(equipmentPhotoAbsolutePath(photo));
    } catch {
      throw new AccountError("not_found");
    }

    const current = new URL(request.url).searchParams.get("v") === photo.version;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": photo.contentType,
        "content-length": String(bytes.byteLength),
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
        "cache-control": current ? "private, max-age=31536000, immutable" : "private, no-store",
      },
    });
  },
});

export const POST = defineFormRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: z.object({ file: z.file() }),
  handler: async ({ file }, params, editor) => {
    if (file.size > MAX_CATALOG_IMAGE_BYTES) {
      throw new AccountError("catalog_image_too_large", { byteSize: file.size, maxBytes: MAX_CATALOG_IMAGE_BYTES });
    }
    const stored = storeEquipmentPhoto(editor, params.id, file.name, Buffer.from(await file.arrayBuffer()));
    return { photo: { id: stored.id } };
  },
});

export const DELETE = defineRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: z.object({}),
  handler: async (_input, params, editor) => {
    removeEquipmentPhoto(editor, params.id);
    return { equipment: { id: params.id } };
  },
});
