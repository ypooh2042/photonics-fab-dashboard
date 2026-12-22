import { describe, expect, it } from "vitest";
import {
  addsAsCommission,
  COMMISSION_BODY,
  COMMISSION_EXPOSURE,
  EBEAM_MODES,
  EBEAM_MODE_RULES,
  ebeamModeSchema,
  isCommissionBodyType,
  isCommissionable,
} from "./commissions";
import { SLOT_STEP_TYPES, slotIntake } from "./slot-step-types";
import { STEP_TYPES } from "./step-registry";

/**
 * The vocabulary this unit added, pinned.
 *
 * It is here because one rule in it was got backwards once while the unit was
 * being specified, and nothing else in the repo can see it: the intake table
 * below has no SQL mirror, so slots.test.ts's registry-against-the-CHECK
 * comparison does not reach it. Marking CVD as commission intake would pass
 * tsc, pass eslint, and quietly take the lab's deposition tool away from every
 * designer who runs their own process.
 */

describe("the three slot intakes", () => {
  /**
   * `이빔 슬롯만 해당이고, CVD랑 다이싱은 직접공정이어도 슬롯지정 가능해야함.`
   * An electron-beam window takes a commission. CVD and dicing take a
   * standalone step, from any chip at all.
   */
  it("gives the electron beam to commissions and leaves CVD and dicing open to any chip", () => {
    expect(slotIntake("ebeam_litho")).toBe("commission");
    expect(slotIntake("cvd")).toBe("step");
    expect(slotIntake("dicing")).toBe("step");
  });

  it("answers for every slot step type, so a fourth cannot arrive without one", () => {
    for (const stepType of SLOT_STEP_TYPES) {
      expect(["commission", "step"]).toContain(slotIntake(stepType));
    }
  });

  /**
   * The one window a commission can go into is the one that fixes a beam
   * current, which is not a coincidence: a commission exists because the e-beam
   * is the thing this lab sends away.
   */
  it("asks for a commission only where the slot fixes a beam current", () => {
    const commissioned = SLOT_STEP_TYPES.filter((stepType) => slotIntake(stepType) === "commission");
    expect(commissioned).toEqual(["ebeam_litho"]);
  });
});

describe("a commission's body", () => {
  it("is resist coating, exposure and etch, in that order and nothing else", () => {
    expect(COMMISSION_BODY).toEqual(["resist_coating", "ebeam_litho", "etch"]);
  });

  /**
   * Chip prep and cleaning are deliberately out. `칩준비하고 세정은 묶음에서
   * 빼줄래?` He does those in his own lab before he travels, so they are
   * standalone steps on a commissioned chip like any other.
   */
  it("leaves chip prep and cleaning out, because those happen before anybody travels", () => {
    expect(isCommissionBodyType("chip_prep")).toBe(false);
    expect(isCommissionBodyType("cleaning")).toBe(false);
    expect(isCommissionBodyType("resist_coating")).toBe(true);
  });

  it("names only step types the registry has", () => {
    for (const stepType of COMMISSION_BODY) expect(STEP_TYPES).toContain(stepType);
    expect(STEP_TYPES).toContain(COMMISSION_EXPOSURE);
  });

  it("prices off the exposure, which is the one member with a measurable cost", () => {
    expect(COMMISSION_EXPOSURE).toBe("ebeam_litho");
    expect(COMMISSION_BODY).toContain(COMMISSION_EXPOSURE);
  });
});

describe("the chip's answer", () => {
  it("makes a commission possible on exactly one of the two answers", () => {
    expect(isCommissionable("commissioned")).toBe(true);
    expect(isCommissionable("self_run")).toBe(false);
  });

  it("names every answer on screen, for every answer", () => {
    expect(Object.keys(EBEAM_MODE_RULES).sort()).toEqual([...EBEAM_MODES].sort());
    for (const mode of EBEAM_MODES) {
      expect(EBEAM_MODE_RULES[mode].labelKey).toBeTruthy();
      // The badge's word as well as the form's, because the two answer
      // different questions and D29 is what happened when one string did both.
      expect(EBEAM_MODE_RULES[mode].badgeKey).toBeTruthy();
      expect(EBEAM_MODE_RULES[mode].badgeKey).not.toBe(EBEAM_MODE_RULES[mode].labelKey);
    }
  });

  it("parses only the answers the registry names, which is what the column has no CHECK for", () => {
    expect(ebeamModeSchema.safeParse("commissioned").success).toBe(true);
    expect(ebeamModeSchema.safeParse("self_run").success).toBe(true);
    for (const wrong of ["", "SELF_RUN", "outsourced", null, 1, true]) {
      expect(ebeamModeSchema.safeParse(wrong).success).toBe(false);
    }
  });
});

/**
 * What one press in the add tray means, which unit 42 made the only way a
 * commission is created and unit 41's generator reads for the same answer.
 */
describe("adding a step that brings the body with it", () => {
  it("is the exposure on a commissioned chip, and that alone", () => {
    for (const stepType of STEP_TYPES) {
      expect(addsAsCommission(stepType, "commissioned")).toBe(stepType === COMMISSION_EXPOSURE);
    }
  });

  it("is never any step on a self-run chip, the exposure included", () => {
    for (const stepType of STEP_TYPES) {
      expect(addsAsCommission(stepType, "self_run")).toBe(false);
    }
  });

  it("leaves the body's other two members ordinary steps on either kind of chip", () => {
    for (const member of COMMISSION_BODY) {
      if (member === COMMISSION_EXPOSURE) continue;
      expect(addsAsCommission(member, "commissioned")).toBe(false);
      expect(addsAsCommission(member, "self_run")).toBe(false);
    }
  });
});
