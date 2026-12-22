import { createEquipment, equipmentDraftSchema } from "@/lib/beta/equipment";
import { defineRoute } from "@/lib/beta/route";

/**
 * The machine registry, as resources rather than one command endpoint: the
 * collection takes an add, `[id]` takes an edit and a delete, and the status
 * and the photo are sub-resources because each is written on its own.
 */
export const POST = defineRoute({
  auth: "equipment_editor",
  input: equipmentDraftSchema,
  handler: async (input, _params, editor) => ({ equipment: { id: createEquipment(editor, input) } }),
});
