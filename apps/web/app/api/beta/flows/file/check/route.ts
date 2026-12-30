import { z } from "zod";
import { flowFileListsFor } from "@/lib/beta/flow-file-lists";
import { flowFilePreview, type FlowFileAnswer } from "@/lib/beta/flow-file-preview";
import { checkFlowFile } from "@/lib/beta/flow-file-read";
import { listChipTags } from "@/lib/beta/flows";
import { defineRoute } from "@/lib/beta/route";
import { getServerLang } from "@/lib/i18n-server";

/**
 * What a flow file would make, or everything wrong with it, in the reader's
 * language. Writes nothing.
 *
 * A file that is wrong is a 200 with its problems: the question was answered.
 * Making the flow is `create_chip_from_file` on the flows route, which reads the
 * text again.
 */
export const POST = defineRoute({
  auth: "active",
  input: z.object({ text: z.string() }),
  handler: async ({ text }, _params, designer): Promise<FlowFileAnswer> => {
    const lang = await getServerLang();
    const lists = flowFileListsFor(designer, listChipTags(designer));
    const read = checkFlowFile(text, lists, lang);
    return read.ok ? { ok: true, preview: flowFilePreview(read.plan, lists, lang), notices: read.notices } : read;
  },
});
