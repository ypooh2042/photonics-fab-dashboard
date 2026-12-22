import { signup, signupSchema } from "@/lib/beta/accounts";
import { defineRoute } from "@/lib/beta/route";

export const POST = defineRoute({
  auth: "public",
  input: signupSchema,
  handler: async (input) => signup(input),
});
