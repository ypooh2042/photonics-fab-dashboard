import { accountCommandSchema, runAccountCommand } from "@/lib/beta/admin-commands";
import { userIdParamSchema } from "@/lib/beta/ids";
import { defineRoute } from "@/lib/beta/route";

export const POST = defineRoute({
  auth: "admin",
  params: userIdParamSchema,
  input: accountCommandSchema,
  handler: async (input, params, admin) => runAccountCommand(admin, params.id, input),
});
