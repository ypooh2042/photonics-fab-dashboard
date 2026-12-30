import { flowShareCommandSchema, runFlowShareCommand } from "@/lib/beta/flow-shares";
import { defineRoute } from "@/lib/beta/route";

/** Making and stopping the link to one of the caller's own flows. Opening it is the page at /share/[token]. */
export const POST = defineRoute({
  auth: "active",
  input: flowShareCommandSchema,
  handler: async (command, _params, designer) => runFlowShareCommand(designer, command),
});
