import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  DESIGN_RULE_DOCUMENTS,
  DESIGN_RULE_DOCUMENT_KEYS,
} from "@/lib/beta/design-rule-documents";
import { AccountError } from "@/lib/beta/errors";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";
import { contentDispositionFor } from "@/lib/beta/layout-name";
import { defineFileRoute } from "@/lib/beta/route";
import { designRuleStorageRoot } from "@/lib/beta/storage";

/**
 * The documents 의뢰 시 유의사항 hands a designer. The layout template every
 * e-beam commission is drawn on top of, the dicing mark a chip that gets cut
 * carries, and the two forms the dicing commission goes out with.
 *
 * ONE ROUTE OVER A CLOSED REGISTRY. The param is an enum of the keys of
 * DESIGN_RULE_DOCUMENTS, so an unknown segment is a 400 from the boundary and
 * the only paths this handler can be reached on are the ones the table names.
 * The filename reaching the filesystem is a literal out of that table and
 * never a value from the request, which is the property that makes a dynamic
 * segment safe here: no traversal is expressible, because nothing the caller
 * typed is joined to a path.
 *
 * A route rather than files under `public/`, for two reasons measured
 * elsewhere in this tree. The repository is public, so these four in
 * `public/` would be the owner's own documents published on the next push. And
 * `next start` reads the `public/` listing once at boot, so a file dropped
 * there on the live box 404s until the service is restarted, which is exactly
 * the operation this file exists to let the owner skip.
 *
 * `defineFileRoute` resolves an active caller before the handler runs, so these
 * reach signed-in readers only.
 *
 * A missing file is `not_found` and not a 500, the same answer
 * /api/beta/files/[id] gives when its stored bytes are gone. All four are
 * placed by hand (deploy/README.md), so absent is an ordinary state here.
 */
const documentParamSchema = z.object({
  document: z.enum(DESIGN_RULE_DOCUMENT_KEYS),
});

export const GET = defineFileRoute({
  params: documentParamSchema,
  handler: async (params) => {
    const { diskName, contentType, downloadName } = DESIGN_RULE_DOCUMENTS[params.document];

    let bytes: Buffer;
    try {
      bytes = await readFile(path.join(designRuleStorageRoot(), diskName));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": contentType,
        "content-length": String(bytes.byteLength),
        // The reader's own name for it, Korean being what the lab calls these.
        // The disk name is Latin so the operator can place the file over ssh;
        // the header is where the readable name belongs.
        "content-disposition": contentDispositionFor(translate(downloadName, await getServerLang())),
        "cache-control": "private, no-store",
      },
    });
  },
});
