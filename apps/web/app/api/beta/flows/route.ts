import { flowCommandSchema, runFlowCommand } from "@/lib/beta/flows";
import { defineRoute } from "@/lib/beta/route";

/**
 * Every write a designer makes to their own chips and flows. The listing and
 * the editor's own read are server components, so there is no GET here and no
 * second copy of those queries behind one.
 *
 * One route for seventeen commands, because the command is the thing being
 * validated and runFlowCommand is the one exhaustive dispatch. Seventeen routes
 * would be seventeen places to forget an ownership read.
 */
export const POST = defineRoute({
  auth: "active",
  input: flowCommandSchema,
  handler: async (command, _params, designer) => runFlowCommand(designer, command),
});
