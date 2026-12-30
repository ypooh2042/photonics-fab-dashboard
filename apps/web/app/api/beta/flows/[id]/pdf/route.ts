import { z } from "zod";
import { chipIdSchema } from "@/lib/beta/flows";
import { flowDocument } from "@/lib/beta/pdf/flow-model";
import { pdfFileName, pdfResponse } from "@/lib/beta/pdf/respond";
import { flowSheetFor } from "@/lib/beta/pdf/sources";
import { voiceIn } from "@/lib/beta/pdf/voice";
import { defineFileRoute } from "@/lib/beta/route";
import { getServerLang } from "@/lib/i18n-server";

/**
 * A person's own flow as a PDF. `?jobs=0` leaves its saved e-beam Jobs out.
 *
 * The owner's alone, as the editor is: `readChipFlow` answers the same not_found
 * for somebody else's chip and for one that never existed.
 */
export const GET = defineFileRoute({
  params: z.object({ id: z.preprocess(Number, chipIdSchema) }),
  handler: async ({ id }, caller, request) => {
    const lang = await getServerLang();
    const voice = voiceIn(lang);
    const withJobs = new URL(request.url).searchParams.get("jobs") !== "0";
    const sheet = flowSheetFor(caller, id, lang, withJobs);
    return pdfResponse(flowDocument(sheet, voice), pdfFileName([sheet.name, voice.t("betaPdfFlowName")]));
  },
});
