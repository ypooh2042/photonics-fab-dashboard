import { chooseEtchFit, etchFitChoiceInputSchema } from "@/lib/beta/etch-fit-choice";
import { flowStepIdParamSchema } from "@/lib/beta/flows";
import { defineRoute } from "@/lib/beta/route";

/** An equipment editor puts one measured etch in the fit or takes it out. The step is anybody's, as the machine's records are. */
export const POST = defineRoute({
  auth: "equipment_editor",
  params: flowStepIdParamSchema,
  input: etchFitChoiceInputSchema,
  handler: async (input, params, editor) => {
    chooseEtchFit(editor, params.id, input);
    return { step: { id: params.id, included: input.included } };
  },
});
