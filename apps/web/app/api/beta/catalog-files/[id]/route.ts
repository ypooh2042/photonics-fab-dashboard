import { readFile } from "node:fs/promises";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { catalogFileAbsolutePath, findCatalogFile } from "@/lib/beta/catalog-files";
import { AccountError } from "@/lib/beta/errors";
import { defineFileRoute } from "@/lib/beta/route";

/**
 * The picture on a catalog entry, served to anybody signed in.
 *
 * NO OWNERSHIP CHECK, AND THAT IS THE DIFFERENCE FROM /api/beta/files/[id].
 * That route serves a designer's own layout and its lookup is by id AND owner,
 * so somebody else's file is indistinguishable from one that does not exist.
 * These bytes are the lab's vocabulary: the process manager uploads one spin
 * curve and every designer choosing that resist has to see it. The check that
 * remains is the one that matters here, which is that the caller is a live
 * account, and defineFileRoute is where that happens.
 *
 * The content type is the column, which is the type the bytes were sniffed as
 * on the way in rather than anything the uploader claimed. nosniff is beside it
 * so a browser cannot decide otherwise, and 0017 explains why the set of three
 * leaves SVG out.
 */
const fileIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const GET = defineFileRoute({
  params: fileIdParamSchema,
  handler: async (params, caller) => {
    void caller;
    const file = findCatalogFile(getDb(), params.id);
    if (!file) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(catalogFileAbsolutePath(file));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": file.contentType,
        "content-length": String(bytes.byteLength),
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
        "cache-control": "private, no-store",
      },
    });
  },
});
