import { z } from "zod";
import { batchIdSchema } from "@/lib/beta/ebeam-jobs";
import { pdfFileName, pdfResponse } from "@/lib/beta/pdf/respond";
import { batchDocument } from "@/lib/beta/pdf/slot-model";
import { batchSheetFor } from "@/lib/beta/pdf/sources";
import { voiceIn } from "@/lib/beta/pdf/voice";
import { defineFileRoute } from "@/lib/beta/route";
import { getServerLang } from "@/lib/i18n-server";

/** One Batch as a PDF, for whoever may open it in the 모의 JobMaker: its owner, or the 담당자 of its slot. */
export const GET = defineFileRoute({
  params: z.object({ id: z.preprocess(Number, batchIdSchema) }),
  handler: async ({ id }, caller) => {
    const voice = voiceIn(await getServerLang());
    const sheet = batchSheetFor(caller, id, voice);
    return pdfResponse(batchDocument(sheet, voice), pdfFileName([sheet.loading.name, "e-beam Job"]));
  },
});
