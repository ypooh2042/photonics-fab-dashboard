import { passwordChangeSchema, setOwnPassword } from "@/lib/beta/auth-flows";
import { AccountError } from "@/lib/beta/errors";
import { defineRoute } from "@/lib/beta/route";
import { resolveSession } from "@/lib/beta/session";

// The only route whose auth level is "session" rather than "active", which is
// how a reset_required account gets back to active.
export const POST = defineRoute({
  auth: "session",
  input: passwordChangeSchema,
  handler: async (input, _params, caller) => {
    const outcome = await resolveSession();
    if (outcome.kind !== "active" && outcome.kind !== "password_change_only") {
      throw new AccountError("unauthorized");
    }
    setOwnPassword(caller, outcome.token, input);
    return { next: "/account" };
  },
});
