import { z } from "zod";
import { kickLayoutAnalysis } from "@/lib/beta/layout-analysis-queue";
import { layoutIdSchema, retryLayoutAnalysis } from "@/lib/beta/layouts";
import { defineRoute } from "@/lib/beta/route";

/**
 * 다시 분석: a failed layout back in the analysis queue. Answers the state the
 * layout is in afterwards, which for a second press is whatever the first left.
 */
const retrySchema = z.object({ layoutId: layoutIdSchema });

export const POST = defineRoute({
  auth: "active",
  input: retrySchema,
  handler: async ({ layoutId }, _params, caller) => {
    const layout = retryLayoutAnalysis(caller, layoutId);
    kickLayoutAnalysis();
    return { layoutId: layout.id, analysis: layout.analysis };
  },
});
