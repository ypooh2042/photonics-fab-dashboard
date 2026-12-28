import { defineRoute } from "@/lib/beta/route";
import { setTimetablePlacement, timetablePlacementSchema } from "@/lib/beta/slot-timetable-commands";

/**
 * Stops or starts the placement of one standing run. setTimetablePlacement is
 * where the office, the trail and the reason this is not a field of the schedule
 * save one level up are argued for.
 *
 * `auth: "active"` rather than "admin", as the two routes beside it have it: the
 * command narrows to AdminCaller itself.
 */
export const POST = defineRoute({
  auth: "active",
  input: timetablePlacementSchema,
  handler: async (command, _params, caller) => setTimetablePlacement(caller, command),
});
