import { describe, expect, it } from "vitest";
import { completionReviewOf, type ReviewedStep, type ReviewFacts } from "./completion-review";
import type { MachineView } from "./equipment-pick";
import type { StepType } from "./step-registry";

/** What a flow is asked before 공정 최종 완료: the empty parameters, then what is left to fill in. */

const OPEN = { links: {}, method: null, etchable: [] } as const;
const EBL: MachineView = { id: 1, name: "EBL 1", institution: null, unavailableReason: null, capabilities: OPEN };
const RIE_A: MachineView = {
  id: 2,
  name: "RIE 1",
  institution: null,
  unavailableReason: null,
  capabilities: { links: { etch_chemistry: [21] }, method: null, etchable: [] },
};
const RIE_B: MachineView = { id: 3, name: "RIE 2", institution: null, unavailableReason: null, capabilities: OPEN };
const SAW: MachineView = { id: 4, name: "Saw 1", institution: null, unavailableReason: "blade", capabilities: OPEN };
const LASER: MachineView = { id: 5, name: "fs laser", institution: null, unavailableReason: null, capabilities: OPEN };
const SEM: MachineView = { id: 7, name: "SEM 1", institution: null, unavailableReason: null, capabilities: OPEN };

function option(id: number, catalogKey: string, label: string, details: object = {}) {
  return [id, { id, catalogKey, label, labelEn: null, details, pairedResistIds: [] }] as const;
}

const FACTS = {
  commissionedChip: false,
  named: new Map([
    option(11, "resist", "ZEP520A"),
    option(12, "resist", "E-spacer", { coatClass: "protectant" }),
    option(21, "etch_chemistry", "SiN_DH"),
    option(31, "substrate", "SOI", { subThicknessUm: 725 }),
  ]),
  machinesByGroup: { ebeam_litho: [EBL], etch: [RIE_A, RIE_B], dicing: [SAW], custom: [LASER], measurement: [SEM] },
  lang: "ko",
} as unknown as ReviewFacts;

function step(id: number, stepType: StepType, extra: Partial<ReviewedStep> = {}): ReviewedStep {
  return {
    id: id as ReviewedStep["id"],
    position: id,
    stepType,
    plannedParams: {},
    plannedMaterials: {},
    actualParams: null,
    equipmentId: null,
    measuredEquipmentId: null,
    ...extra,
  } as ReviewedStep;
}

const listed = (optionId: number) => ({ kind: "listed", optionId }) as never;

describe("the first question's list", () => {
  it("names each step with an empty parameter, in flow order, and no step with none", () => {
    const review = completionReviewOf(
      [
        step(1, "chip_prep", { plannedMaterials: { substrate: listed(31) } as never, plannedParams: { chipWidthMm: 22, chipHeightMm: 22 } }),
        step(2, "etch", { plannedMaterials: { etch_chemistry: listed(21) } as never }),
        step(3, "custom"),
      ],
      FACTS,
    );
    expect(review.owed.map((one) => one.position)).toEqual([2, 3]);
    expect(review.owed[0].names).toEqual(["SiN_DH"]);
    expect(review.owed[0].boxes.map((box) => box.key)).toContain("durationS");
  });

  it("owes nobody the size the facility cuts a commissioned chip to", () => {
    const prep = step(1, "chip_prep", { plannedMaterials: { substrate: listed(31) } as never });
    expect(completionReviewOf([prep], FACTS).owed).toHaveLength(1);
    expect(completionReviewOf([prep], { ...FACTS, commissionedChip: true }).owed).toEqual([]);
  });
});

describe("the prep step's substrate thickness", () => {
  it("is owed where nothing lists it, and not where the substrate does", () => {
    const sized = { chipWidthMm: 22, chipHeightMm: 22 };
    const typed = step(1, "chip_prep", {
      plannedMaterials: { substrate: { kind: "typed", text: "glass" } } as never,
      plannedParams: sized,
    });
    expect(completionReviewOf([typed], FACTS).owed[0].boxes.map((box) => box.key)).toEqual(["substrateThicknessUm"]);
    const listing = step(1, "chip_prep", { plannedMaterials: { substrate: listed(31) } as never, plannedParams: sized });
    expect(completionReviewOf([listing], FACTS).owed).toEqual([]);
  });
});

describe("the 장비 the second question asks for", () => {
  it("is asked of the steps whose process has a machine to pick and that name none", () => {
    const review = completionReviewOf(
      [step(1, "cleaning"), step(2, "etch"), step(3, "cmp"), step(4, "dicing"), step(5, "dicing", { equipmentId: 4 as never })],
      FACTS,
    );
    expect(
      review.fills.flatMap((fill) => (fill.machine === null ? [] : [[fill.stepId, fill.machine.machines.map((one) => one.id)]])),
    ).toEqual([
      [2, [2, 3]],
      [4, [4]],
    ]);
  });

  it("opens at the one machine the step's choices fit, at nothing where two fit, and never on a 기타 step", () => {
    const review = completionReviewOf(
      [step(1, "etch", { plannedMaterials: { etch_chemistry: listed(21) } as never }), step(2, "etch"), step(3, "dicing"), step(4, "custom")],
      FACTS,
    );
    expect(review.fills.map((fill) => fill.machine?.prefill)).toEqual([2, null, 4, null]);
  });
});

describe("the 실측 boxes the second question asks for", () => {
  function measureOf(one: ReviewedStep, facts: ReviewFacts = FACTS) {
    return completionReviewOf([one], facts).fills[0]?.measure ?? null;
  }

  it("are the ones the step has not filled", () => {
    const before = measureOf(step(1, "etch"));
    expect(before?.kind === "figures" && before.boxes.map(({ box }) => box.key)).toEqual([
      "stepHeightBeforeStripNm",
      "stepHeightAfterStripNm",
    ]);
    const after = measureOf(step(1, "etch", { actualParams: { stepHeightBeforeStripNm: 0 } as never }));
    expect(after?.kind === "figures" && after.boxes.map(({ box }) => box.key)).toEqual(["stepHeightAfterStripNm"]);
    expect(after?.stored).toEqual({ stepHeightBeforeStripNm: 0 });
  });

  it("carry the planned figure for the placeholder", () => {
    const cvd = measureOf(step(1, "cvd", { plannedParams: { thicknessNm: 300 } }));
    expect(cvd?.kind === "figures" && cvd.boxes.map(({ planned }) => planned)).toEqual([300]);
  });

  it("are a coat's resist stages with no thickness, the protectant left out", () => {
    const stages = [
      { resist: listed(11), rpm: 4000, thicknessNm: 400 },
      { resist: listed(12), rpm: 2000 },
    ];
    const coat = measureOf(step(1, "resist_coating", { plannedParams: { stages } }));
    expect(coat?.kind === "coats" && coat.open).toEqual([{ at: 0, resist: "ZEP520A" }]);

    const measured = step(1, "resist_coating", {
      plannedParams: { stages },
      actualParams: { resistThicknesses: [{ resist: listed(11), rpm: 4000, thicknessNm: 396 }] } as never,
    });
    expect(completionReviewOf([measured], FACTS).fills).toEqual([]);
  });

  it("ask which machine read them only where the step names none and the lab has one", () => {
    expect(measureOf(step(1, "cvd"))?.asksInstrument).toBe(true);
    expect(measureOf(step(1, "cvd", { measuredEquipmentId: 7 as never }))?.asksInstrument).toBe(false);
    expect(measureOf(step(1, "cvd"), { ...FACTS, machinesByGroup: {} })?.asksInstrument).toBe(false);
    expect(completionReviewOf([step(1, "cvd")], FACTS).instruments).toEqual([SEM]);
    expect(completionReviewOf([step(1, "dicing")], FACTS).instruments).toEqual([]);
  });
});

describe("a flow with nothing left empty", () => {
  it("is asked nothing", () => {
    expect(completionReviewOf([], FACTS)).toEqual({ owed: [], fills: [], instruments: [] });
  });
});
