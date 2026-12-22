import { recommendationCommandSchema, runRecommendationCommand } from "@/lib/beta/recommended-jobs";
import { defineRoute } from "@/lib/beta/route";

/** 추천 Job 생성: `preview` answers what would be made and writes nothing, `create` makes it. */
export const POST = defineRoute({
  auth: "active",
  input: recommendationCommandSchema,
  handler: async (command, _params, caller) => runRecommendationCommand(caller, command),
});
