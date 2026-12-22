import { describe, expect, it } from "vitest";
import { drawnByCaller, fieldsOf } from "./flow-fields";
import { STEP_TYPES } from "./step-registry";

/**
 * Which of the pane's three packs a kind the caller draws may be declared in,
 * which is D296.
 *
 * `MaterialPicker` drew two of the three packs by hand and neither filtered
 * `drawnByCaller`, so a list kind declared at `aboveCatalogs` or `aboveStages`
 * would have reached `FieldBox` and rendered as a number input. Both packs now
 * go through `FieldBoxes`, which filters, and a filter makes such a box
 * silently absent rather than wrong. This is the other half. The declaration
 * itself fails here, so nobody has to notice a box that is not on the page.
 *
 * A TEST RATHER THAN A TYPE, and the reason is where the two facts live.
 * `FieldKind` and `FieldPlace` are independent axes of `RenderField`, so
 * forbidding the pair would mean splitting that type by place and rewriting the
 * ladder every field declaration climbs. The rule is one sentence about a table
 * and this is the cheapest place it can be a failure.
 *
 * `pack` is the one place that holds them, because that is the pack whose
 * caller renders the card. Measured over the eleven step types, seven fields
 * are declared this way and every one of them sits there: the four recipes'
 * `stages`, an e-beam's `exposures`, a photolithography's `exposedLayers` and
 * the custom step's `quantities`.
 */
describe("where a kind the caller draws may be declared", () => {
  it("is the pack and never one of the two packs beside the catalog boxes", () => {
    const misplaced = STEP_TYPES.flatMap((stepType) =>
      fieldsOf(stepType)
        .filter((field) => drawnByCaller(field.kind) && field.at !== "pack")
        .map((field) => `${stepType}.${field.key} is ${field.kind} at ${field.at}`),
    );

    expect(misplaced).toEqual([]);
  });
});
