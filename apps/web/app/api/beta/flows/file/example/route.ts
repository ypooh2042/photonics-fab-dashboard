import { exampleFlowFile } from "@/lib/beta/flow-file-example";
import { flowFileResponse } from "@/lib/beta/flow-file-response";
import { defineFileRoute } from "@/lib/beta/route";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";

export const GET = defineFileRoute({
  handler: async () => {
    const lang = await getServerLang();
    return flowFileResponse(exampleFlowFile(lang), translate("betaFlowFileExampleName", lang), "application/json");
  },
});
