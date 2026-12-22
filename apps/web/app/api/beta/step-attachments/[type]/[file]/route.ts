import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { contentDispositionFor } from "@/lib/beta/layout-name";
import { defineFileRoute } from "@/lib/beta/route";
import { findStepAttachment } from "@/lib/beta/step-attachments";
import { DESCRIBED_STEP_TYPES } from "@/lib/beta/step-description-markup";
import { stepAttachmentStorageRoot } from "@/lib/beta/storage";

/**
 * The files the long process descriptions on /steps/<type> offer for
 * download. One today, the photomask order form 포토리소그래피 links from the
 * sentence that explains how to fill it in.
 *
 * ONE ROUTE OVER A CLOSED REGISTRY DERIVED FROM THE DOCUMENT, which is
 * /api/beta/step-photos/[type]/[file]'s shape and lib/beta/step-attachments.ts
 * holds the argument for both. Nothing the caller typed reaches a path: the step
 * type is an enum of the seven described types at the boundary, and the file
 * name is looked up in that type's own list so the literal found there is what
 * is joined.
 *
 * `defineFileRoute` resolves an active caller before the handler runs, so these
 * reach signed-in readers only.
 *
 * TWO THINGS DIFFER FROM THE PHOTO ROUTE AND BOTH ARE ABOUT THE HEADER. The
 * disposition is an attachment rather than `inline`, because a photo exists to
 * be looked at inside the page and a spreadsheet exists to be saved and filled
 * in; it is also the control that keeps a browser from opening an office
 * document in a viewer inside this origin, which is lib/beta/step-files.ts's
 * own argument for the dicing sheets. And the name is Korean, so it goes out
 * through `contentDispositionFor`, which carries both the ASCII fallback and
 * the RFC 5987 `filename*` every current browser actually reads;
 * /api/beta/design-rules/[document] made that choice first and its docblock
 * says what a bare percent-encoded `filename` cost.
 *
 * A missing file is `not_found` and not a 500, the same answer the photos and
 * the design rules give. `data/` is gitignored whole, so the bytes are placed
 * on the box by hand (deploy/README.md) and absent is an ordinary state here.
 */
const attachmentParamSchema = z.object({
  type: z.enum(DESCRIBED_STEP_TYPES),
  file: z.string().min(1).max(200),
});

export const GET = defineFileRoute({
  params: attachmentParamSchema,
  handler: async (params) => {
    const attachment = findStepAttachment(params.type, params.file);
    if (attachment === null) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(
        path.join(stepAttachmentStorageRoot(), attachment.stepType, attachment.file),
      );
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": attachment.contentType,
        "content-length": String(bytes.byteLength),
        // So a browser cannot decide these bytes are something other than the
        // office document the registry says they are.
        "x-content-type-options": "nosniff",
        "content-disposition": contentDispositionFor(attachment.file),
        "cache-control": "private, no-store",
      },
    });
  },
});
