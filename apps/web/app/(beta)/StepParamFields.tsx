"use client";

import type { ReactNode } from "react";
import { fieldsAt } from "@/lib/beta/flow-fields";
import type { StepType } from "@/lib/beta/step-registry";
import FieldBoxes from "./FieldBoxes";

/**
 * The whole parameter form for every step type there is, which is one step
 * type's field table handed to the shared boxes.
 *
 * Here rather than inside the flow editor because two screens ask for exactly
 * these boxes, and they must be the same boxes. A designer fills them in on a
 * standalone step; the process manager fills them in once, on the condition a
 * commission is run at. A second way to type a dose is how two screens come to
 * disagree about what a dose is.
 *
 * The boxes come from the field table rather than from a form written per step
 * type, which is what keeps eleven types from being eleven forms that drift.
 *
 * `fieldsAt(…, "pack", …)` AND NOT `fieldsOf`, because this is one of the three
 * packs the pane draws and the field table says which one each box joins. A box
 * drawn ahead of the catalog boxes, one drawn above the stage card, and one a
 * catalog box has claimed onto its own row are all boxes this form must not
 * draw a second time. Naming the place rather than filtering here is what keeps
 * that decision in one file.
 *
 * IT IS ALSO WHAT WITHHOLDS A BOX A QUESTION ABOVE HAS RULED OUT, which is why
 * the parameters go in as well as the step type. The photolitho's PEB
 * temperature and time are the pair today: 예를 선택하면 온도와 시간을 설정할 수
 * 있도록 하는걸로. The decision is in the table rather than here, so this form
 * stays one form for every step type.
 */

export default function StepParamFields({
  stepType,
  params,
  editable,
  busy,
  locked,
  after,
  onSet,
}: {
  stepType: StepType;
  params: Readonly<Record<string, unknown>>;
  editable: boolean;
  busy: boolean;
  locked?: readonly string[];
  after?: Readonly<Record<string, ReactNode>>;
  onSet: (key: string, value: unknown) => void;
}) {
  return (
    <FieldBoxes
      fields={fieldsAt(stepType, "pack", params)}
      values={params}
      editable={editable}
      busy={busy}
      locked={locked}
      after={after}
      onSet={onSet}
    />
  );
}
