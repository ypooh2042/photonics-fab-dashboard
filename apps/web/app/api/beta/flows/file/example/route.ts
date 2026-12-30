import { exampleFlowFile } from "@/lib/beta/flow-file-example";
import { flowFileListsFor } from "@/lib/beta/flow-file-lists";
import { flowFileResponse } from "@/lib/beta/flow-file-response";
import { defineFileRoute } from "@/lib/beta/route";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";

export const GET = defineFileRoute({
  handler: async (_params: undefined, designer) => {
    const lang = await getServerLang();
    const example = exampleFlowFile(lang, flowFileListsFor(designer, []));
    return flowFileResponse(example, translate("betaFlowFileExampleName", lang), "application/json");
  },
});
