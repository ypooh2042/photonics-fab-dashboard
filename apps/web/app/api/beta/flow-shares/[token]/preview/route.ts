import { readFile } from "node:fs/promises";
import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { readSharedPreview } from "@/lib/beta/flow-shares";
import { defineFileRoute } from "@/lib/beta/route";
import { layoutFileAbsolutePath } from "@/lib/beta/storage";

/**
 * The layout picture on a shared flow's page.
 *
 * Its own route and not a third arm of /api/beta/files/[id]. That one takes a
 * file id, and a link holder must never be somebody who can name a file: this
 * takes the token and answers with the one PNG it stands for. A link that does
 * not open and a flow with no picture are the same not_found.
 */
export const GET = defineFileRoute({
  params: z.object({ token: z.string() }),
  handler: async ({ token }, caller) => {
    const file = readSharedPreview(caller, token);
    if (file === null) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(layoutFileAbsolutePath(file));
    } catch {
      throw new AccountError("not_found");
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "image/png",
        "content-length": String(bytes.byteLength),
        // no-store, so a stopped link's picture does not come back out of a cache.
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    });
  },
});
