import { readFile } from "node:fs/promises";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AccountError } from "@/lib/beta/errors";
import { defineFileRoute } from "@/lib/beta/route";
import {
  STEP_FILE_TYPE,
  findOwnedStepFile,
  stepFileAbsolutePath,
} from "@/lib/beta/step-files";

/**
 * A dicing request document, served to the designer whose chip the step is on.
 *
 * AN ATTACHMENT AND NOT INLINE, WHICH IS THE ONE DELIBERATE DIFFERENCE FROM
 * /api/beta/catalog-files/[id]. That route serves a picture inline because an
 * <img> is the whole point of it, and 0017 made the format set three raster
 * types so that nothing it serves can carry script. A PDF can, by design, and
 * every browser ships a viewer that will run some of it; served inline that
 * viewer runs in this site's own origin with the session cookie of whoever
 * opened it. The format is not negotiable, because the facility takes a PDF, so
 * the header is the control: `attachment` makes the browser save the file and
 * hand it to whatever the person opens it with, outside this origin, and
 * `nosniff` stops the browser deciding otherwise. The filename in the header is
 * the one the designer uploaded, sent twice: a plain `filename=` an older
 * client reads, stripped to the ASCII that is safe inside a quoted string, and
 * a `filename*=` an RFC 5987 reader prefers, which is what carries a Korean
 * name. `encodeURIComponent` alone is not that encoding, because it leaves
 * `!'()*` unescaped and `attr-char` excludes all five.
 *
 * THE OWNERSHIP CHECK IS THE OTHER DIFFERENCE. findOwnedStepFile joins to the
 * chip, so somebody else's document is indistinguishable from one that does not
 * exist. A catalog picture has no such check because it is the lab's
 * vocabulary; this is one person's request sheet.
 */
const fileIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

/**
 * The two spellings of one filename, with every character a quoted string or
 * `attr-char` cannot carry taken out or escaped.
 *
 * The plain form keeps printable ASCII and loses the rest, so a name that is
 * entirely Korean falls back to a generic one rather than to nothing; a client
 * that reads `filename*=` never sees it. `encodeURIComponent` is extended with
 * the five characters RFC 5987 excludes and it does not.
 */
function contentDisposition(filename: string): string {
  const stripped = filename.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "").trim();
  // A name with no ASCII in it strips down to `.pdf` or to nothing, and neither
  // is a filename, so the generic one stands in. A client that reads
  // `filename*=` never sees this half.
  const plain = /[A-Za-z0-9]/.test(stripped.replace(/\.pdf$/i, "")) ? stripped : "request.pdf";
  const encoded = encodeURIComponent(filename).replace(
    /['()*!]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

export const GET = defineFileRoute({
  params: fileIdParamSchema,
  handler: async (params, caller) => {
    const file = findOwnedStepFile(getDb(), caller, params.id);
    if (!file) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(stepFileAbsolutePath(file));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": STEP_FILE_TYPE,
        "content-length": String(bytes.byteLength),
        "x-content-type-options": "nosniff",
        "content-disposition": contentDisposition(file.originalFilename),
        "cache-control": "private, no-store",
      },
    });
  },
});
