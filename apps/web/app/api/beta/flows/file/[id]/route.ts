import { z } from "zod";
import { flowFileResponse } from "@/lib/beta/flow-file-response";
import { flowFileOf } from "@/lib/beta/flow-file-store";
import type { ChipId } from "@/lib/beta/flows";
import { defineFileRoute } from "@/lib/beta/route";
import { getServerLang } from "@/lib/i18n-server";

/** One of the reader's own flows as a flow file. The plan alone, which flow-file-write.ts lists. */
export const GET = defineFileRoute({
  params: z.object({ id: z.coerce.number().int().positive().transform((id) => id as ChipId) }),
  handler: async ({ id }, designer) => {
    const { name, text } = flowFileOf(designer, id, await getServerLang());
    return flowFileResponse(text, `${name}.json`, "application/json");
  },
});
