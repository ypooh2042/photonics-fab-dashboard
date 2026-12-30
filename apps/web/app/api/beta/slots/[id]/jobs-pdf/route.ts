import { z } from "zod";
import { AccountError } from "@/lib/beta/errors";
import { pdfFileName, pdfResponse } from "@/lib/beta/pdf/respond";
import { slotDocument } from "@/lib/beta/pdf/slot-model";
import { slotSheetFor } from "@/lib/beta/pdf/sources";
import { voiceIn } from "@/lib/beta/pdf/voice";
import { defineFileRoute } from "@/lib/beta/route";
import { slotIdSchema } from "@/lib/beta/slots";
import { getServerLang } from "@/lib/i18n-server";

/**
 * Every e-beam Job saved for one slot as a PDF, for whoever runs the slot.
 *
 * A slot with none answers not_found rather than a document with nothing to
 * type in: the slot page offers no download then, so this is a link kept from
 * before the last Batch was deleted.
 */
export const GET = defineFileRoute({
  params: z.object({ id: z.preprocess(Number, slotIdSchema) }),
  handler: async ({ id }, caller) => {
    const voice = voiceIn(await getServerLang());
    const sheet = slotSheetFor(caller, id, voice);
    if (sheet.loadings.length === 0) throw new AccountError("not_found");
    return pdfResponse(slotDocument(sheet, voice), pdfFileName([sheet.onDate, sheet.process, "e-beam Job"]));
  },
});
