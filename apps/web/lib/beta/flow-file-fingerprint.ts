import { createHash } from "node:crypto";
import type { TOP_KEYS } from "./flow-file-format";
import type { FlowFileLists } from "./flow-file-names";
import { flowFilePreview } from "./flow-file-preview";
import type { ReadFlowFile } from "./flow-file-read";

/**
 * What a check showed as one short word, so that 만들기 can say which plan it was
 * pressed on.
 *
 * A file names a recipe and the recipe's figures come off the list, so the same
 * text is another flow once somebody corrects the recipe. The check hands this
 * out with the preview, the dialog sends it back with the text, and a create
 * whose own reading has another one makes nothing.
 *
 * IT HOLDS EVERYTHING THE PREVIEW SHOWS, BY BEING MADE OF THE PREVIEW. The plan
 * alone has a material as a number, and a solvent renamed after the check was
 * made under a name nobody had been shown. The preview is taken in both
 * languages and never in the reader's, so changing the language changes nothing
 * here, and a name put into only one of them does. What is said beside the
 * preview is held by its place, the file's own value and the boxes it names, by
 * their keys, which are no language's. Without the boxes, a recipe corrected in
 * one figure and then another was one word for two different sentences.
 *
 * Without the layout, which the designer chooses after the check, and what is
 * said of it. Each group's keys are in one order, because two readings of one
 * recipe may differ there.
 */
export function planFingerprint(
  { plan, notices, more }: Pick<ReadFlowFile, "plan" | "notices" | "more">,
  lists: FlowFileLists,
): string {
  const made = { ...plan, layoutId: null };
  const seen = {
    made,
    shown: (["ko", "en"] as const).map((lang) => flowFilePreview(made, lists, lang)),
    said: notices.flatMap(({ path, value, about = [] }) => (path === LAYOUT_PATH ? [] : [[path, value, about]])),
    more,
  };
  return createHash("sha256").update(JSON.stringify(inOrder(seen))).digest("hex");
}

const LAYOUT_PATH: (typeof TOP_KEYS)[number] = "layout";

function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (typeof value !== "object" || value === null) return value;
  return Object.entries(value)
    .filter(([, held]) => held !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, held]) => [key, inOrder(held)]);
}
