import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { flowStepIdParamSchema } from "@/lib/beta/flows";
import { defineFormRoute, defineRoute } from "@/lib/beta/route";
import {
  MAX_STEP_FILE_BYTES,
  removeStepRequestDocument,
  storeStepRequestDocument,
} from "@/lib/beta/step-files";

/**
 * The document a dicing request goes out with, uploaded by the designer whose
 * chip the step belongs to.
 *
 * `auth: "active"` and not `"catalog_editor"`, which is the difference from the
 * catalog's image route: a spin curve is the lab's, and the site admin or a
 * process operator uploads it, and this sheet is one designer's statement about
 * one step of their own chip. The ownership check is the step's chip, inside
 * storeStepRequestDocument, because only a read can say whose chip it is.
 *
 * The step is named by the path and nowhere else, so the URL and the body
 * cannot name different steps with nothing deciding between them.
 *
 * `flow-steps` rather than `flows`, because `[id]` here is a step. Every other
 * write on this surface posts to `/api/beta/flows` with a `stepId` in the body,
 * so a sibling under that prefix whose segment meant a step would have had one
 * word mean two things; this matches `flow_steps`, the table, and
 * `/api/beta/step-files/[id]` next door, which serves what this stores.
 *
 * Every rule about the bytes is in lib/beta/step-files.ts rather than here, so
 * the cap, the format and the extension check are stated once and the route is
 * the door rather than the policy.
 */
const uploadSchema = z.object({ file: z.file() });

export const POST = defineFormRoute({
  auth: "active",
  params: flowStepIdParamSchema,
  input: uploadSchema,
  handler: async ({ file }, params, caller) => {
    // Refused before the digest and the sniff, not before the bytes: the
    // multipart body is already in memory by the time any handler runs. What
    // this buys is the code that names the limit rather than a generic refusal.
    // lib/beta/step-files.ts says what would actually cap a large body.
    if (file.size > MAX_STEP_FILE_BYTES) {
      throw new AccountError("step_file_too_large", {
        byteSize: file.size,
        maxBytes: MAX_STEP_FILE_BYTES,
      });
    }
    const stored = storeStepRequestDocument(
      caller,
      params.id,
      file.name,
      Buffer.from(await file.arrayBuffer()),
    );
    return { fileId: stored.id };
  },
});

/**
 * Takes the sheet off the step again. D25.
 *
 * `defineRoute` and not `defineFormRoute` beside it, because there is nothing
 * to send: the step is in the path and the caller is in the session, which is
 * the whole of what a removal names. The empty object is the body every other
 * verb-less write on this surface posts.
 *
 * No confirmation phrase in the body, which is the decision
 * `removeStepRequestDocument` carries the argument for. The question is asked
 * on the page, by the can and the warning under it, and this is the door.
 */
export const DELETE = defineRoute({
  auth: "active",
  params: flowStepIdParamSchema,
  input: z.object({}),
  handler: async (_input, params, caller) => {
    removeStepRequestDocument(caller, params.id);
    return { removed: true };
  },
});
