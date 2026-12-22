import { describe, expect, it } from "vitest";
import { CVD_THICKNESS_KEY } from "./catalog-details";
import { BEAM_CURRENT_KEY, CHIP_SIZE_KEYS } from "./commissions";
import { STEP_TYPES, type StepType } from "./step-registry";
import { forcedParams, lockedKeys, stepLocks, type StepLockFacts } from "./step-locks";
import { SUBSTRATE_THICKNESS_KEY } from "./substrate-thickness";

/** A step nothing has decided anything about, which every case below says one fact against. */
function facts(over: Partial<StepLockFacts> & { readonly stepType: StepType }): StepLockFacts {
  return {
    commissionedChip: false,
    fixedChipSizeMm: null,
    fixedThicknessNm: null,
    listedSubstrateUm: null,
    slotBeamCurrentNa: null,
    ...over,
  };
}

describe("the boxes a designer does not type", () => {
  it("shuts nothing on a chip the designer runs themselves", () => {
    for (const stepType of STEP_TYPES) {
      expect(lockedKeys(stepLocks(facts({ stepType }))), stepType).toEqual([]);
      expect(
        lockedKeys(
          stepLocks(facts({ stepType, fixedChipSizeMm: 10, slotBeamCurrentNa: 2 })),
        ),
        stepType,
      ).toEqual([]);
    }
  });

  /**
   * 의뢰 공정이면 칩 크기를 고정하고, 그 값은 슬롯에 따라 정해진다, and only on
   * the step that records a chip size. The other ten types are asked as well
   * because the owner's rule is about two boxes and not about commissioning,
   * and a rule that read the commission alone would shut a box on every step of
   * the flow.
   */
  it("shuts a commissioned chip's prep size and leaves every other step of that chip open", () => {
    expect(lockedKeys(stepLocks(facts({ stepType: "chip_prep", commissionedChip: true })))).toEqual([
      ...CHIP_SIZE_KEYS,
    ]);
    for (const stepType of STEP_TYPES.filter(
      (type) => type !== "chip_prep" && type !== "ebeam_litho",
    )) {
      expect(
        lockedKeys(stepLocks(facts({ stepType, commissionedChip: true, fixedChipSizeMm: 10 }))),
        stepType,
      ).toEqual([]);
    }
  });

  /**
   * 빔 전류는 슬롯으로 인해 고정되는 파라미터, and the box is shut from the
   * moment the designer says the facility runs their e-beam rather than from
   * the moment a window is named. A current typed before the booking is a
   * current the facility will not run either way.
   */
  it("shuts a commissioned exposure's beam current with no slot booked", () => {
    const locks = stepLocks(facts({ stepType: "ebeam_litho", commissionedChip: true }));
    expect(lockedKeys(locks)).toEqual([BEAM_CURRENT_KEY]);
    expect(locks[BEAM_CURRENT_KEY]).toBeNull();
  });

  it("writes the slot's figures once the slot has decided", () => {
    expect(
      forcedParams(
        stepLocks(facts({ stepType: "chip_prep", commissionedChip: true, fixedChipSizeMm: 7.5 })),
      ),
    ).toEqual({ chipWidthMm: 7.5, chipHeightMm: 7.5 });
    expect(
      forcedParams(
        stepLocks(facts({ stepType: "ebeam_litho", commissionedChip: true, slotBeamCurrentNa: 2 })),
      ),
    ).toEqual({ [BEAM_CURRENT_KEY]: 2 });
  });

  /**
   * The pair this module exists for. An undecided lock shuts the box and writes
   * nothing, so a step keeps the figure it stored when its booking is
   * cancelled, and a completeness rule still knows the empty box is not the
   * designer's to fill.
   */
  it("shuts an undecided box without emptying it", () => {
    const locks = stepLocks(facts({ stepType: "chip_prep", commissionedChip: true }));
    expect(lockedKeys(locks)).toEqual([...CHIP_SIZE_KEYS]);
    expect(forcedParams(locks)).toEqual({});
  });

  /** 칩 고르면 자동으로 칩 두께 입력되게 하고, 기타인 경우엔 직접 입력하게. */
  it("fills and shuts the prep step's thickness from a listed substrate, and no other step's", () => {
    for (const stepType of STEP_TYPES) {
      expect(forcedParams(stepLocks(facts({ stepType, listedSubstrateUm: 725 }))), stepType).toEqual(
        stepType === "chip_prep" ? { [SUBSTRATE_THICKNESS_KEY]: 725 } : {},
      );
    }
  });

  /**
   * 두께를 고정할지 여부를 설정할 수 있게 한다, which is the one lock that has
   * nothing to do with a commission and the one that can never be undecided:
   * the film either publishes a figure or the designer types their own.
   */
  it("shuts a CVD thickness the film fixed, on a self-run chip too", () => {
    const locks = stepLocks(facts({ stepType: "cvd", fixedThicknessNm: 220 }));
    expect(lockedKeys(locks)).toEqual([CVD_THICKNESS_KEY]);
    expect(forcedParams(locks)).toEqual({ [CVD_THICKNESS_KEY]: 220 });
  });

  it("leaves a CVD thickness open where the film fixes none", () => {
    expect(
      lockedKeys(stepLocks(facts({ stepType: "cvd", commissionedChip: true }))),
    ).toEqual([]);
  });

  /**
   * A metal deposition records a thicknessNm of its own and names no film, so
   * an arm that read the figure without the step type would shut a box nothing
   * had fixed. Measured as a real risk rather than a hypothetical: the key is
   * the same string on both types.
   */
  it("does not shut another step type's box of the same name", () => {
    for (const stepType of STEP_TYPES.filter((type) => type !== "cvd")) {
      expect(
        lockedKeys(stepLocks(facts({ stepType, fixedThicknessNm: 220 }))),
        stepType,
      ).toEqual([]);
    }
  });

  it("shuts the four boxes and no fifth, across every step type", () => {
    const shut = new Set(
      STEP_TYPES.flatMap((stepType) =>
        lockedKeys(
          stepLocks({
            stepType,
            commissionedChip: true,
            fixedChipSizeMm: 10,
            fixedThicknessNm: 220,
            listedSubstrateUm: 725,
            slotBeamCurrentNa: 2,
          }),
        ),
      ),
    );
    expect([...shut].sort()).toEqual([...CHIP_SIZE_KEYS, SUBSTRATE_THICKNESS_KEY, CVD_THICKNESS_KEY, BEAM_CURRENT_KEY].sort());
  });
});
