import { equipmentIdParamSchema, equipmentStatusInputSchema, setEquipmentStatus } from "@/lib/beta/equipment";
import { defineRoute } from "@/lib/beta/route";

export const POST = defineRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: equipmentStatusInputSchema,
  handler: async (input, params, editor) => {
    setEquipmentStatus(editor, params.id, input);
    return { equipment: { id: params.id } };
  },
});
