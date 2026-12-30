import { z } from "zod";
import { planFingerprint } from "@/lib/beta/flow-file-fingerprint";
import { MAX_FLOW_FILE_BODY_BYTES } from "@/lib/beta/flow-file-format";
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
 * text again and makes only the plan whose fingerprint this answered.
 */
export const POST = defineRoute({
  auth: "active",
  input: z.object({ text: z.string() }),
  maxBodyBytes: MAX_FLOW_FILE_BODY_BYTES,
  handler: async ({ text }, _params, designer): Promise<FlowFileAnswer> => {
    const lang = await getServerLang();
    const lists = flowFileListsFor(designer, listChipTags(designer));
    const read = checkFlowFile(text, lists, lang);
    if (!read.ok) return read;
    return {
      ok: true,
      preview: flowFilePreview(read.plan, lists, lang),
      notices: read.notices,
      more: read.more,
      layouts: lists.layouts,
      fingerprint: planFingerprint(read, lists),
    };
  },
});
