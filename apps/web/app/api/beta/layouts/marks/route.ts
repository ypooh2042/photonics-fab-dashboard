import { z } from "zod";
import { alignMarksSchema } from "@/lib/beta/align-marks";
import { kickLayoutAnalysis } from "@/lib/beta/layout-analysis-queue";
import { enqueueConversion, layoutIdSchema } from "@/lib/beta/layouts";
import { defineRoute } from "@/lib/beta/route";

/**
 * 정렬 마크 추가: one layout this designer owns, in, and a second layout of
 * theirs with the marks drawn into it, out.
 *
 * Designers draw their own alignment marks on the marker layer now, where they
 * suit the layout, rather than taking the lab's from a template file. Drawing a
 * 3 mm cross with 676 brackets by hand is the tedious part, so the site draws
 * them at the centres the designer gives.
 *
 * THE TONE CONVERSION'S SHAPE, FOR ITS REASONS. A new row rather than a download
 * or an edit in place, because the output is a layout the designer books work
 * against and the original stays bookable; the merge runs in the analysis queue
 * rather than here, because the analyzer works one request at a time. convert's
 * route says why each of those, and `enqueueConversion` says what the row holds
 * and what it is charged.
 */
export const POST = defineRoute({
  auth: "active",
  input: z.object({ layoutId: layoutIdSchema, marks: alignMarksSchema }),
  handler: async ({ layoutId, marks }, _params, caller) => {
    const layout = enqueueConversion(caller, layoutId, { kind: "marks", marks });
    kickLayoutAnalysis();
    return { layoutId: layout.id, name: layout.originalFilename };
  },
});
