import { z } from "zod";
import { logOut } from "@/lib/beta/auth-flows";
import { defineRoute } from "@/lib/beta/route";
import { clearSessionCookie, resolveSession } from "@/lib/beta/session";

export const POST = defineRoute({
  auth: "session",
  input: z.object({}),
  handler: async () => {
    const outcome = await resolveSession();
    if (outcome.kind === "active" || outcome.kind === "password_change_only") logOut(outcome.token);
    await clearSessionCookie();
    return { ok: true };
  },
});
