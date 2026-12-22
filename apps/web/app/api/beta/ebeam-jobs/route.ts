import { ebeamJobCommandSchema, runEbeamJobCommand } from "@/lib/beta/ebeam-jobs";
import { defineRoute } from "@/lib/beta/route";

/**
 * Every write the e-beam Job builder makes, and the one question it asks that
 * writes nothing.
 *
 * ONE ROUTE FOR SIXTEEN COMMANDS, which is what /api/beta/flows does and for its
 * reason: the command is the thing being validated, runEbeamJobCommand is the one
 * exhaustive dispatch, and sixteen routes would be sixteen places to forget an
 * ownership read. The old builder is thirteen route files and twenty-two
 * handlers.
 *
 * NO GET, AND HERE THAT IS LOAD-BEARING RATHER THAN A CONVENTION. Four of the old
 * tool's reads created rows, and section 8 item 9 of the spec refuses to carry
 * that over; with the builder's reads being server components calling
 * `readLoading`, there is no handler a repeated draw could reach. Every command
 * answers with the whole loading, so a page that just wrote does not read.
 */
export const POST = defineRoute({
  auth: "active",
  input: ebeamJobCommandSchema,
  handler: async (command, _params, caller) => runEbeamJobCommand(caller, command),
});
