import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { defineFileRoute } from "@/lib/beta/route";
import { DESCRIBED_STEP_TYPES } from "@/lib/beta/step-description-markup";
import { findStepPhoto } from "@/lib/beta/step-photos";
import { stepPhotoStorageRoot } from "@/lib/beta/storage";

/**
 * The photos inside the long process descriptions on /steps/<type>.
 *
 * ONE ROUTE OVER A CLOSED REGISTRY, which is what /api/beta/design-rules/[document]
 * does and for its reasons. Those are three fixed documents and these are
 * sixty-six across eleven folders, and that pair of numbers is why the registry is
 * derived from the documents themselves rather than written down: it has moved
 * with every publish and a list here would have been wrong by the next one; lib/beta/step-photos.ts holds it and says
 * why a route beats `public/` here.
 *
 * NOTHING THE CALLER TYPED REACHES A PATH. The step type is an enum of the
 * described types at the boundary. The file name is looked up in that type's own
 * list and the literal found there is what is joined, so the set of openable
 * paths is exactly the names the published documents embed and no traversal is
 * expressible. A pair that names no photo is `not_found` before any read.
 *
 * `defineFileRoute` resolves an active caller before the handler runs, so these
 * reach signed-in readers only.
 *
 * A missing file is `not_found` and not a 500, the same answer the design rules
 * give. The bytes are gitignored because the NNFC screenshots carry a real name
 * and an account id and this repository is public, so they are placed by hand
 * (deploy/README.md) and absent is an ordinary state here.
 */
const photoParamSchema = z.object({
  type: z.enum(DESCRIBED_STEP_TYPES),
  file: z.string().min(1).max(200),
});

export const GET = defineFileRoute({
  params: photoParamSchema,
  handler: async (params) => {
    const photo = findStepPhoto(params.type, params.file);
    if (photo === null) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(path.join(stepPhotoStorageRoot(), photo.stepType, photo.file));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": photo.contentType,
        "content-length": String(bytes.byteLength),
        // So a browser cannot decide these bytes are something other than the
        // image the registry says they are, which is the header the catalog's
        // own file route carries for the same reason.
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
        "cache-control": "private, no-store",
      },
    });
  },
});
