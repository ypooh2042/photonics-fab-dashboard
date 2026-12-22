import { runSlotCommand, slotCommandSchema } from "@/lib/beta/slots";
import { defineRoute } from "@/lib/beta/route";

/**
 * Open, edit and close a slot. The listing is the page's own server-component
 * read, so there is no GET here and no second copy of that query behind one.
 *
 * `auth: "active"` rather than "operator", because closing is not an operator
 * act. runSlotCommand narrows to OperatorCaller for open and edit, and openSlot
 * and editSlot will not accept anything weaker, so the grant check is still a
 * type the compiler holds up rather than a line somebody has to remember.
 */
export const POST = defineRoute({
  auth: "active",
  input: slotCommandSchema,
  handler: async (command, _params, operator) => ({ slot: runSlotCommand(operator, command) }),
});
