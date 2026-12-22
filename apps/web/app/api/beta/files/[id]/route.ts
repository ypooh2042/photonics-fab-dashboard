import { readFile } from "node:fs/promises";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { runsSlotHoldingLayoutFile } from "@/lib/beta/bookings";
import { AccountError } from "@/lib/beta/errors";
import { parseUserId } from "@/lib/beta/ids";
import { contentDispositionFor } from "@/lib/beta/layout-name";
import { awaitsConversion, downloadNameFor } from "@/lib/beta/layouts";
import { defineFileRoute } from "@/lib/beta/route";
import {
  findLayoutFileAsRunner,
  findOwnedLayoutFile,
  layoutFileAbsolutePath,
  type LayoutFile,
} from "@/lib/beta/storage";

// Keyed on LayoutFile["kind"] rather than on a repeated union, so a later kind
// of stored file is a compile error here instead of a download served as the
// wrong type.
const CONTENT_TYPE: Readonly<Record<LayoutFile["kind"], string>> = {
  gds: "application/octet-stream",
  svg: "image/svg+xml",
  png: "image/png",
  derived: "application/octet-stream",
};

const fileIdParamSchema = z.object({
  id: z
    .unknown()
    .transform((raw) => parseUserId(raw))
    .refine((parsed): parsed is NonNullable<typeof parsed> => parsed !== null),
});

/**
 * The first download on the new surface, and deliberately the nearest example
 * a later unit will copy. The lookup is by id AND owner in one statement, so
 * "may this caller have this file" is a join rather than a heuristic, and a
 * file belonging to somebody else is indistinguishable from one that does not
 * exist.
 *
 * The old /api/queue/[id]/download and /api/photos/[id] carry no such check,
 * and unit 1 does not add one: their rows have no owner at all, so any check
 * writable today would reduce to allowing everyone, which reads like security
 * in review and enforces nothing.
 *
 * ORDER MATTERS ONLY FOR COST. The owner's own lookup is one indexed statement
 * and runs first; the runner's walks the bookings of the layout this file
 * belongs to and runs only when the first found nothing. Both refusals are the
 * same not_found, so which one refused is not observable.
 *
 * THE RUNNER READS ONE LAYOUT'S THREE FILES. Its GDS, its pattern document and
 * its preview, which is what JobMaker draws a commissioned pattern from;
 * runsSlotHoldingLayoutFile says why that is the whole of the grant.
 *
 * A CONVERSION'S LINK TO ITS SOURCE IS NOT SERVED. Until the queue converts it,
 * a converted layout's GDS row names the source's bytes, and handing those out
 * under the `_positive` name would be a file that says it is something it is
 * not. It answers the same not_found as a file that does not exist.
 */
export const GET = defineFileRoute({
  params: fileIdParamSchema,
  handler: async (params, caller) => {
    const db = getDb();
    const runner = runsSlotHoldingLayoutFile(db, caller, params.id);
    const file =
      findOwnedLayoutFile(db, caller, params.id) ??
      (runner === null ? null : findLayoutFileAsRunner(db, runner, params.id));
    if (!file || awaitsConversion(file.id)) throw new AccountError("not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(layoutFileAbsolutePath(file));
    } catch {
      throw new AccountError("not_found");
    }

    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": CONTENT_TYPE[file.kind],
        "content-length": String(bytes.byteLength),
        // The name the owner gave the layout, not the storage name. Both come
        // through lib/beta/layout-name.ts, which is also what parses a rename,
        // so what a designer may type and what this header may say are one rule.
        "content-disposition": contentDispositionFor(downloadNameFor(file)),
        "cache-control": "private, no-store",
      },
    });
  },
});
