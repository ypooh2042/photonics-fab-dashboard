import { currentAddressHash, logIn, loginSchema } from "@/lib/beta/auth-flows";
import { defineRoute } from "@/lib/beta/route";
import { writeSessionCookie } from "@/lib/beta/session";

export const POST = defineRoute({
  auth: "public",
  input: loginSchema,
  handler: async (input) => {
    const grant = logIn(input, await currentAddressHash());
    await writeSessionCookie(grant.token);
    return { next: grant.next };
  },
});
