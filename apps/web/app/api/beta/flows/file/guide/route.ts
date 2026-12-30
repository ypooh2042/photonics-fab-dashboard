import { flowFileGuide } from "@/lib/beta/flow-file-guide";
import { flowFileListsFor } from "@/lib/beta/flow-file-lists";
import { flowFileResponse } from "@/lib/beta/flow-file-response";
import { labToday } from "@/lib/beta/lab-time";
import { defineFileRoute } from "@/lib/beta/route";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";

/** The flow file's guide, written from the lists as they are at this moment. */
export const GET = defineFileRoute({
  handler: async (_params: undefined, designer) => {
    const lang = await getServerLang();
    const guide = flowFileGuide(flowFileListsFor(designer, []), lang, labToday());
    return flowFileResponse(guide, translate("betaFlowFileGuideName", lang), "text/markdown");
  },
});
