import { createHash } from "node:crypto";
import type { FlowFilePlan } from "./flow-file-read";

/**
 * A plan as one short word, so that 만들기 can say which plan it was pressed on.
 *
 * A file names a recipe and the recipe's figures come off the list, so the same
 * text is another flow once somebody corrects the recipe. The check hands this
 * out with the preview, the dialog sends it back with the text, and a create
 * whose own reading has another one makes nothing.
 *
 * Without the layout, which the designer chooses after the check, and with each
 * group's keys in one order, because two readings of one recipe may differ there.
 */
export function planFingerprint(plan: FlowFilePlan): string {
  return createHash("sha256")
    .update(JSON.stringify(inOrder({ ...plan, layoutId: null })))
    .digest("hex");
}

function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (typeof value !== "object" || value === null) return value;
  return Object.entries(value)
    .filter(([, held]) => held !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, held]) => [key, inOrder(held)]);
}
