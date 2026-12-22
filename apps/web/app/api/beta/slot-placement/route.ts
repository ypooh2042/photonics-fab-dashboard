import { z } from "zod";
import { defineRoute } from "@/lib/beta/route";
import { runPlacementNow } from "@/lib/beta/slot-timetable-commands";

/**
 * Lays down the 공정 슬롯 the lab's standing runs call for, now, because
 * somebody pressed it. runPlacementNow is where the grant, the horizon, the
 * decision to write no audit row and the argument that a pressed button is not
 * the page read scripts/place-slots.ts rejects are each made.
 *
 * ITS OWN ROUTE AND NOT A SECOND SHAPE OF /api/beta/slot-timetables. That one
 * takes a discriminated union on the run and restates one row's whole schedule;
 * this takes nothing at all and writes no schedule. Folding them would put a
 * command with no fields into a union keyed on a field it has none of.
 *
 * AN EMPTY BODY, which the logout route spells the same way. There is nothing to
 * say: the horizon is the placer's own figure and the start is the lab's today,
 * so a caller who could name either would be a caller who could lay the lab's
 * slots on days nobody agreed to.
 *
 * `auth: "active"` rather than "operator", exactly as the slots route and the
 * timetables route have it: runPlacementNow narrows to OperatorCaller and the
 * placer is reached only through it, so the grant check is a type the compiler
 * holds up rather than a line somebody has to remember here.
 */
export const POST = defineRoute({
  auth: "active",
  input: z.object({}),
  handler: async (_input, _params, caller) => ({ placement: runPlacementNow(caller) }),
});
