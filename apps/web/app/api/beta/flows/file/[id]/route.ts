import { NextResponse } from "next/server";
import { z } from "zod";
import { flowFileOf } from "@/lib/beta/flow-file-store";
import type { ChipId } from "@/lib/beta/flows";
import { defineFileRoute } from "@/lib/beta/route";
import { getServerLang } from "@/lib/i18n-server";

/**
 * One of the reader's own flows as a flow file, with what the file could not say
 * beside it. The plan alone, which flow-file-write.ts lists.
 *
 * The text inside an answer and not as a download of its own, because a download
 * has nowhere to put the second half. useFlowFileDownload saves the text.
 */
export const GET = defineFileRoute({
  params: z.object({ id: z.coerce.number().int().positive().transform((id) => id as ChipId) }),
  handler: async ({ id }, designer) =>
    NextResponse.json(flowFileOf(designer, id, await getServerLang()), {
      headers: { "cache-control": "private, no-store" },
    }),
});
