import { describe, expect, it } from "vitest";
import {
  blankDraft,
  coatFigures,
  fillsToSend,
  measurementTyped,
  type FillAsk,
  type MeasureAsk,
} from "./completion-fill";
import type { MachineView } from "./equipment-pick";
import { MEASURED_STEP_PARAMS, rowsTakingTyping, type CoatRow } from "./measured-fields";

/** What is typed into the closing popup, and what of it the last press sends. */

const OPEN = { links: {}, method: null, etchable: [] } as const;
const SAW: MachineView = { id: 4, name: "Saw 1", institution: null, unavailableReason: null, capabilities: OPEN };
const RESIST = { kind: "listed", optionId: 11 } as const;

const DICE: FillAsk = {
  stepId: 13,
  position: 3,
  stepType: "dicing",
  names: [],
  machine: { machines: [SAW], prefill: 4 },
  measure: null,
};

/** An etch measured before its strip and not yet after it. */
const ETCH: FillAsk = {
  stepId: 12,
  position: 2,
  stepType: "etch",
  names: [],
  machine: null,
  measure: {
    kind: "figures",
    stored: { stepHeightBeforeStripNm: 640 },
    asksInstrument: true,
    boxes: [
      {
        box: { key: "stepHeightAfterStripNm", label: "betaFlowMeasuredAfterStripNm", kind: "decimal" },
        planned: undefined,
      },
    ],
  },
};

function coat(stage: number): CoatRow {
  return { stage, resist: RESIST, rpm: 4000, targetNm: 400 };
}

describe("the fills the last press sends", () => {
  it("leave out a step nobody answered, and carry a prefilled 장비 as an answer", () => {
    expect(fillsToSend([ETCH, DICE], {})).toEqual([{ stepId: 13, equipmentId: 4 }]);
    expect(fillsToSend([DICE], { 13: { ...blankDraft(DICE), equipmentId: null } })).toEqual([]);
  });

  it("carry a typed figure together with the ones the step already held", () => {
    const typed = { ...blankDraft(ETCH), typed: { stepHeightAfterStripNm: 410 }, measuredEquipmentId: 7 };
    expect(fillsToSend([ETCH], { 12: typed })).toEqual([
      {
        stepId: 12,
        actualParams: { stepHeightBeforeStripNm: 640, stepHeightAfterStripNm: 410 },
        measuredEquipmentId: 7,
      },
    ]);
  });

  it("carry the 측정 장비 alone where only that was picked", () => {
    expect(fillsToSend([ETCH], { 12: { ...blankDraft(ETCH), measuredEquipmentId: 7 } })).toEqual([
      { stepId: 12, measuredEquipmentId: 7 },
    ]);
  });

  it("keep a zero, which is a reading and not an empty box", () => {
    const sent = fillsToSend([ETCH], { 12: { ...blankDraft(ETCH), typed: { stepHeightAfterStripNm: 0 } } });
    expect(sent[0]?.actualParams).toEqual({ stepHeightBeforeStripNm: 640, stepHeightAfterStripNm: 0 });
  });
});

describe("a coat's thicknesses", () => {
  const measure: Extract<MeasureAsk, { kind: "coats" }> = {
    kind: "coats",
    stored: { resistThicknesses: [{ resist: RESIST, rpm: 4000, thicknessNm: 390 }] },
    asksInstrument: false,
    rows: [coat(1), coat(2), coat(3)],
    open: [
      { at: 1, resist: "R" },
      { at: 2, resist: "R" },
    ],
  };

  it("land on the row they were typed in, after the stored ones", () => {
    expect(coatFigures(measure, { 1: 395 })).toEqual([390, 395, undefined]);
    const bag = measurementTyped(measure, { 1: 395, 2: 401 });
    expect(bag).toEqual({
      resistThicknesses: [390, 395, 401].map((thicknessNm) => ({ resist: RESIST, rpm: 4000, thicknessNm })),
    });
    expect(MEASURED_STEP_PARAMS.resist_coating.safeParse(bag).success).toBe(true);
  });

  it("open one at a time where two stages spun the same resist at the same speed", () => {
    expect(rowsTakingTyping(measure.rows, coatFigures(measure, {}))).toEqual([true, true, false]);
    expect(rowsTakingTyping(measure.rows, coatFigures(measure, { 1: 395 }))).toEqual([true, true, true]);
  });
});
