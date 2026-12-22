import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice } from "./choice";
import { STEP_TYPES } from "./step-registry";
import { standingOf, storableEdit, type StepWrite } from "./step-edit";

function write(params: Record<string, unknown>, materials: StepWrite["materials"] = {}): StepWrite {
  return { params, materials };
}

describe("what the editor will send", () => {
  it("sends a step with nothing filled in, for every type the lab runs", () => {
    for (const stepType of STEP_TYPES) {
      expect(storableEdit(stepType, write({})), stepType).toBe(true);
    }
  });

  /**
   * Asserted on a coating rather than on an etch, which from unit E records its
   * time and nothing else, so an etch missing its required duration is the
   * empty object the case above already covers for every type. A coating
   * requires its stages, and a step whose stages nobody has laid out yet stores
   * as the key's absence.
   */
  it("sends a coating missing the stages its own schema requires, because a flow is laid out before it is costed", () => {
    expect(storableEdit("resist_coating", write({}))).toBe(true);
    // The three keys a coat carried outside its stage list, which is the shape
    // the owner called 이상한 형태. Held rather than posted, so an edit that
    // reached one would be visibly refused instead of stored under a key no box
    // draws; the stored reader drops all three before the boxes are drawn, which
    // is what keeps this from being a step stuck on 저장 보류.
    for (const retired of ["softBakeC", "softBakeS", "thicknessNm"]) {
      expect(storableEdit("resist_coating", write({ [retired]: 180 })), retired).toBe(false);
    }
  });

  /**
   * The other side of unit E's deletion, and worth pinning because the autosave
   * is what would carry it. The RF power, the ICP power, the pressure and a
   * typed depth are no longer an etch's to record, so an edit naming one is held
   * rather than posted. No draft can reach that state through the page: the
   * stored reader drops all four before the boxes are drawn, which is what keeps
   * this from being a step stuck on 저장 보류 rather than a guard.
   */
  it("holds an etch naming a condition the recipe now owns", () => {
    expect(storableEdit("etch", write({ durationS: 170 }))).toBe(true);
    for (const retired of ["rfPowerW", "icpPowerW", "pressureMtorr", "depthNm"]) {
      expect(storableEdit("etch", write({ durationS: 170, [retired]: 50 })), retired).toBe(false);
    }
  });

  it("holds a coating stage naming no material, and sends it once one is named", () => {
    expect(storableEdit("resist_coating", write({ stages: [{ rpm: 2000 }] }))).toBe(false);
    expect(storableEdit("resist_coating", write({ stages: [{ resist: listedChoice(1) }] }))).toBe(true);
  });

  it("holds a stage the add button has just made, which names nothing at all", () => {
    expect(storableEdit("resist_coating", write({ stages: [{}] }))).toBe(false);
  });

  it("holds an rpm past the bound the registry states", () => {
    expect(
      storableEdit("resist_coating", write({ stages: [{ resist: listedChoice(1), rpm: 99_000 }] })),
    ).toBe(false);
  });

  it("holds a deposition stage naming no metal, and sends it once one is named", () => {
    expect(storableEdit("metal_deposition", write({ kind: "liftoff", stages: [{}] }))).toBe(false);
    expect(
      storableEdit("metal_deposition", write({ kind: "liftoff", stages: [{ metal: listedChoice(3) }] })),
    ).toBe(true);
  });

  /**
   * THE HALF-NAMED PAIR, which is the one state only a polish stage can reach:
   * 1개 연마 단계에는 1가지 슬러리/패드 조합이 대응되어야 함, so a slurry with no
   * pad is half a combination and the stage it describes is not identified.
   *
   * HELD AND NOT REFUSED IS THE WHOLE POINT. The designer picks a slurry, the
   * pane says 저장 보류, the card names the empty box, and nothing is posted
   * until the pad is there, which is exactly what a stage naming no material at
   * all already does on the other three types. The three keys a polish carried
   * outside its stage list are held for the reason a coat's three are, and the
   * stored reader drops all three before the boxes are drawn, so no draft can
   * reach that state through the page.
   */
  it("holds a polish stage naming one material and not the other, and sends it once both are named", () => {
    expect(storableEdit("cmp", write({ stages: [{ slurry: listedChoice(11) }] }))).toBe(false);
    expect(storableEdit("cmp", write({ stages: [{ polish_pad: listedChoice(12) }] }))).toBe(false);
    expect(storableEdit("cmp", write({ stages: [{ durationS: 180 }] }))).toBe(false);
    expect(
      storableEdit("cmp", write({ stages: [{ slurry: listedChoice(11), polish_pad: listedChoice(12) }] })),
    ).toBe(true);
  });

  it("holds a polish naming a figure that moved into its stages", () => {
    for (const retired of ["removedNm", "roughnessRaNm", "durationS"]) {
      expect(storableEdit("cmp", write({ [retired]: 120 })), retired).toBe(false);
    }
  });

  it("holds an exposure layer naming no datatype, and asks each dose for its own value", () => {
    const groups = (exposures: unknown) => storableEdit("ebeam_litho", write({ exposures }));
    expect(groups([{ doseUcCm2: 300, layers: [{ layer: 100 }] }])).toBe(false);
    expect(groups([{ doseUcCm2: 300, layers: [{ layer: 100, datatype: 0 }] }])).toBe(true);
    // A group with no dose, which is the ordinary half-filled state of the card
    // and is held rather than posted and refused.
    expect(groups([{ layers: [{ layer: 100, datatype: 0 }] }])).toBe(false);
    // A dose with no layers is every pattern layer, which is what a step nobody
    // has narrowed means, so it is storable.
    expect(groups([{ doseUcCm2: 300 }])).toBe(true);
    // And one layer at several doses, named or left unstated, which is how a dose
    // test is written down.
    expect(
      groups([
        { doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] },
        { doseUcCm2: 600, layers: [{ layer: 1, datatype: 0 }] },
      ]),
    ).toBe(true);
    expect(groups([{ doseUcCm2: 300 }, { doseUcCm2: 600 }])).toBe(true);
    // An empty list is not an exposure, which is why the card sends the key's
    // absence instead.
    expect(groups([])).toBe(false);
  });

  it("holds a box where 기타 was chosen and nothing typed, and sends it once a name is typed", () => {
    expect(storableEdit("cleaning", write({}, { cleaning_chemistry: typedChoice("") }))).toBe(false);
    expect(storableEdit("cleaning", write({}, { cleaning_chemistry: typedChoice("아세톤") }))).toBe(true);
  });

  it("holds a layer's own 기타 with nothing typed in it, which lives inside the parameters", () => {
    expect(
      storableEdit("metal_deposition", write({ kind: "liftoff", stages: [{ metal: typedChoice("") }] })),
    ).toBe(false);
  });

  it("holds a key no step of that type records, which is what strict means", () => {
    expect(storableEdit("cleaning", write({ rpm: 2000 }))).toBe(false);
  });
});

describe("what the pane says about it", () => {
  it("says nothing on a step nobody has touched", () => {
    expect(standingOf({ save: null, dirty: false, storable: true })).toBe("quiet");
  });

  it("separates an edit that is waiting out its timer from one nothing is waiting on", () => {
    expect(standingOf({ save: null, dirty: true, storable: true })).toBe("waiting");
    expect(standingOf({ save: null, dirty: true, storable: false })).toBe("held");
  });

  it("does not accuse an untouched step whose stored row has gone out of bounds", () => {
    expect(standingOf({ save: null, dirty: false, storable: false })).toBe("quiet");
  });

  it("keeps saying 저장됨 through the window between the write landing and the refresh", () => {
    expect(standingOf({ save: "saved", dirty: true, storable: true })).toBe("saved");
  });

  it("stops saying 저장됨 once the boxes have been edited into something unstorable", () => {
    expect(standingOf({ save: "saved", dirty: true, storable: false })).toBe("held");
  });

  it("lets a request already out speak over both", () => {
    expect(standingOf({ save: "saving", dirty: true, storable: false })).toBe("saving");
    expect(standingOf({ save: "failed", dirty: true, storable: false })).toBe("failed");
  });
});
