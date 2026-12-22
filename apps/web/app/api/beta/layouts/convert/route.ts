import { kickLayoutAnalysis } from "@/lib/beta/layout-analysis-queue";
import { enqueueConversion, layoutIdSchema, toneConversionSchema } from "@/lib/beta/layouts";
import { defineRoute } from "@/lib/beta/route";

/**
 * The tone conversion: one layout this designer owns, in, and a second layout
 * of theirs, out.
 *
 * 레이아웃 타입 변환 기능은 내 레이아웃에 있는 카드에 변환 버튼을 옆에 추가해서
 * 하는 식이면 좋을듯. The old surface has this as a page of its own with its own
 * upload box, so a lab member who already had the file on the site uploaded it
 * again to convert it and then downloaded the result to a directory nothing
 * here knows about. The gesture is now an item of the card's ⁝ menu, and what
 * it leaves behind is a row.
 *
 * WHAT IT IS, BECAUSE THE NAME MISLEADS. It is neither a flag nor an inversion.
 * Per named layer the sidecar computes `region.sized(gap) − region`, a gap-wide
 * moat hugging each drawn polygon, and copies every other layer through
 * unchanged. docs/layout-design-rules.md section 7 holds the reason an inversion
 * is wrong: exposing the whole surrounding field is the right shape and an
 * e-beam write time nobody can afford.
 *
 * A NEW ROW AND NOT A DOWNLOAD, which is the decision this route exists to
 * carry. Answering with the bytes was the smaller change and it reopens the
 * defect 0047 was written to close: the output is a layout the designer will
 * book work against, and bytes that leave through a download land outside the
 * allowance /account prints. A fourth file column on the ORIGINAL row was
 * the other alternative and is worse: `fileIdsOf` counts three columns, and #126
 * is what a column remembered in one statement and not another costs, which is
 * bytes on the disk for ever against an allowance that says they are gone.
 * `idx_layouts_gds_file` is UNIQUE on `gds_file_id` besides, so the output needs
 * its own file row whatever shape the rest took.
 *
 * THE CONVERSION RUNS IN THE ANALYSIS QUEUE AND NOT HERE. This route checks
 * the press, writes a `waiting` row carrying the conversion, and answers; the
 * card says 분석 중 until the queue has converted the bytes and analyzed the
 * result. It ran here under a 45 s deadline, below nginx's 60 s, and the
 * analyzer does its klayout work one request at a time, so a press made while
 * a large upload was being analyzed answered 504 behind it, and a conversion
 * abandoned at the deadline went on holding the analyzer for minutes while
 * every queued upload waited. lib/beta/layouts.ts's `enqueueConversion` says
 * what the row holds and what it is charged.
 */
export const POST = defineRoute({
  auth: "active",
  input: toneConversionSchema.extend({ layoutId: layoutIdSchema }),
  handler: async ({ layoutId, ...conversion }, _params, caller) => {
    const layout = enqueueConversion(caller, layoutId, { kind: "tone", ...conversion });
    kickLayoutAnalysis();
    return { layoutId: layout.id, name: layout.originalFilename };
  },
});
