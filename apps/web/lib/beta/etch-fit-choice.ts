import { z } from "zod";
import { getDb } from "@/lib/db";
import { AccountError } from "./errors";
import { fitPointOf } from "./etch-fit";
import { measuredEtches } from "./etch-records";
import type { FlowStepId } from "./flows";
import type { EquipmentEditorCaller } from "./session";

/**
 * A person's word on whether one measured etch is in the fit (0073).
 *
 * The step's chip is not touched, its `updated_at` included: the choice is about
 * the machine's fit and changes nothing in the designer's flow.
 */

export const etchFitChoiceInputSchema = z.object({ included: z.boolean() });
export type EtchFitChoiceInput = z.infer<typeof etchFitChoiceInputSchema>;

export function chooseEtchFit(editor: EquipmentEditorCaller, stepId: FlowStepId, input: EtchFitChoiceInput): void {
  const db = getDb();
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM flow_steps WHERE id = ?").get(stepId) === undefined) throw new AccountError("not_found");
    const record = measuredEtches({ stepId }).records.at(0);
    if (record === undefined || fitPointOf(record.measurement) === null) {
      throw new AccountError("invalid_input", { field: "stepId" });
    }
    db.prepare(
      `INSERT INTO etch_fit_choices (step_id, included, chosen_by_user_id) VALUES (?, ?, ?)
       ON CONFLICT (step_id) DO UPDATE
          SET included = excluded.included, chosen_by_user_id = excluded.chosen_by_user_id, chosen_at = datetime('now')`,
    ).run(stepId, input.included ? 1 : 0, editor.userId);
  })();
}
