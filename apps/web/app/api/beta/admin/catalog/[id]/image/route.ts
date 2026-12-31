import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { MAX_CATALOG_IMAGE_BYTES, storeCatalogImage } from "@/lib/beta/catalog-files";
import { defineFormRoute } from "@/lib/beta/route";
import { catalogEntryVersionSchema } from "@/lib/beta/step-catalog";
import { catalogOptionIdParamSchema } from "@/lib/beta/step-registry";

/**
 * The picture one catalog entry carries, which today is a resist's spin curve.
 *
 * The entry is named by the path and nowhere else. It rode in the form field
 * first, which left the URL and the body able to name different entries with
 * nothing deciding between them; defineFormRoute parses route params now, so
 * this reads its id the way every other route on this surface does.
 *
 * Every rule about the bytes is in lib/beta/catalog-files.ts rather than here,
 * so the cap, the formats and the extension check are stated once and the route
 * is the door rather than the policy.
 */
const uploadSchema = z.object({ file: z.file(), version: catalogEntryVersionSchema });

export const POST = defineFormRoute({
  auth: "catalog_editor",
  params: catalogOptionIdParamSchema,
  input: uploadSchema,
  handler: async ({ file, version }, params, editor) => {
    // Refused before the bytes are read, so an oversized upload is not
    // materialised in memory to be rejected afterwards.
    if (file.size > MAX_CATALOG_IMAGE_BYTES) {
      throw new AccountError("catalog_image_too_large", {
        byteSize: file.size,
        maxBytes: MAX_CATALOG_IMAGE_BYTES,
      });
    }
    const stored = storeCatalogImage(
      editor,
      params.id,
      file.name,
      Buffer.from(await file.arrayBuffer()),
      version,
    );
    return { fileId: stored.id };
  },
});
