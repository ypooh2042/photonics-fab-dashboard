import { z } from "zod";
import {
  deleteEquipment,
  equipmentDraftSchema,
  equipmentIdParamSchema,
  updateEquipment,
} from "@/lib/beta/equipment";
import { defineRoute } from "@/lib/beta/route";

export const PATCH = defineRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: equipmentDraftSchema,
  handler: async (input, params, editor) => {
    updateEquipment(editor, params.id, input);
    return { equipment: { id: params.id } };
  },
});

export const DELETE = defineRoute({
  auth: "equipment_editor",
  params: equipmentIdParamSchema,
  input: z.object({}),
  handler: async (_input, params, editor) => {
    deleteEquipment(editor, params.id);
    return { equipment: { id: params.id } };
  },
});
