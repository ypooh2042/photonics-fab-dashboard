import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { hasLayoutExtension, MAX_LAYOUT_BYTES } from "@/lib/beta/layout-analysis";
import { kickLayoutAnalysis } from "@/lib/beta/layout-analysis-queue";
import { deleteLayout, enqueueLayout, layoutIdSchema, renameLayout } from "@/lib/beta/layouts";
import { defineFormRoute, defineRoute } from "@/lib/beta/route";

/**
 * Upload, rename and delete for a designer's own layouts. The listing is the
 * page's own server-component read, so there is no GET here and no second copy
 * of the query behind one.
 *
 * Upload is deliberately permissive. It checks that the file has a layout's
 * extension and that the person has room for it, and nothing else. Whether the
 * analyzer can read it is the analysis queue's answer, which arrives on the
 * card after the upload has ended. The
 * chip size, the usable extent, the field grid and the align markers are an
 * operator's slot requirements, checked when work is booked into a slot, so a
 * designer running their own process is bound by none of them and a layout that
 * satisfies no slot is still a perfectly good layout.
 */

const uploadSchema = z.object({ file: z.file() });

/**
 * The name arrives as a string and nothing more. What a name may be is
 * lib/beta/layout-name.ts's one rule, and completing a missing extension needs
 * the name the layout has now, which only the row knows; splitting half the
 * rule into a refinement here would give the surface two places to read it from
 * and one of them would go stale.
 */
const renameSchema = z.object({ layoutId: layoutIdSchema, name: z.string() });

const deleteSchema = z.object({ layoutId: layoutIdSchema });

export const POST = defineFormRoute({
  auth: "active",
  input: uploadSchema,
  handler: async ({ file }, _params, caller) => {
    // The cap and the extension are refused here rather than in the schema so
    // each answers with the code that tells the designer what to do about it:
    // 413 too large, 400 wrong kind of file. A zod refinement would flatten
    // both into one invalid_input.
    if (file.size === 0) throw new AccountError("layout_unreadable", { emptyFile: true });
    if (file.size > MAX_LAYOUT_BYTES) {
      throw new AccountError("file_too_large", { byteSize: file.size, maxBytes: MAX_LAYOUT_BYTES });
    }
    if (!hasLayoutExtension(file.name)) throw new AccountError("layout_unreadable", { badExtension: true });

    // Buffer.from over the ArrayBuffer is a view, not a second copy.
    const gds = Buffer.from(await file.arrayBuffer());
    // tone: null, and 0050 says why that is an answer rather than a gap. The
    // analyzer reads shapes; nothing in a GDS says which resist a designer drew
    // them for, and this form does not ask.
    const layout = enqueueLayout(caller, { originalFilename: file.name, gds, tone: null });
    // The upload answers now and the analysis runs after it, one at a time
    // across the whole server; lib/beta/layout-analysis-queue.ts says why.
    kickLayoutAnalysis();
    return { layoutId: layout.id };
  },
});

export const PATCH = defineRoute({
  auth: "active",
  input: renameSchema,
  handler: async ({ layoutId, name }, _params, caller) => {
    const layout = renameLayout(caller, layoutId, name);
    // The stored name back, not the one that was sent, because a missing
    // extension was completed and the page has to render what is now true.
    return { layoutId: layout.id, name: layout.originalFilename };
  },
});

export const DELETE = defineRoute({
  auth: "active",
  input: deleteSchema,
  handler: async ({ layoutId }, _params, caller) => {
    deleteLayout(caller, layoutId);
    return { deleted: layoutId };
  },
});
