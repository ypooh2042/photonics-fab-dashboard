import { defineRoute } from "@/lib/beta/route";
import { runTimetableCommand, timetableCommandSchema } from "@/lib/beta/slot-timetable-commands";

/**
 * Reschedules one of the lab's standing runs. runTimetableCommand is where the
 * authority, the audit row and the decision not to move an already placed slot
 * are each argued for.
 *
 * The run is in the body rather than in the path, which is /api/beta/slots's
 * shape and not /api/beta/notices/[listKey]'s. The body is a discriminated union
 * on the run, so a dicing run's arm has no time of day in it at all, and a path
 * segment would put the discriminant out of reach of the schema that needs it.
 *
 * `auth: "active"` rather than "operator", exactly as the slots route has it:
 * runTimetableCommand narrows to OperatorCaller and writeTimetableSchedule is
 * reached only through it, so the grant check is a type the compiler holds up
 * rather than a line somebody has to remember here.
 *
 * No GET. The form is a server-component read, matching every other read on
 * this surface, so a handler here could only be a second copy of that query.
 */
export const POST = defineRoute({
  auth: "active",
  input: timetableCommandSchema,
  handler: async (command, _params, caller) => ({ timetable: runTimetableCommand(caller, command) }),
});
