import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import { CHIP_SIZE_KEYS } from "./commissions";
import { STEP_REGISTRY } from "./step-registry";
import { lockedKeys, stepLocks } from "./step-locks";

/**
 * WHO DECIDES A COMMISSIONED CHIP'S SIZE, SAID WHERE A DESIGNER CAN READ IT.
 *
 * `stepLocks` shuts both chip-size boxes on a commissioned chip's prep step
 * from the moment the designer says the facility runs their electron beam, and
 * `commissionChipSizeMm` fills them from the booked slot's requirement set.
 * Measured on the running app at unit F16: with a commission booked into the
 * e-beam window, `/chips/1`'s prep pane draws 칩 가로 (mm) and 칩 세로 (mm)
 * shut and carrying 22 with no sentence anywhere saying whose figure it is. The
 * one sentence that said so is only drawn while no slot has decided, which is
 * the owner's call (`문구 삭제`) and is recorded in StepDetail.tsx.
 *
 * So the step type's own reference page is where the fact lives, and this holds
 * it there. A page that explains a step a designer cannot fill in has to say
 * who fills it in instead, and the sentence that stood here before said the
 * opposite: that the size is settled on this form once and not revisited.
 *
 * ASKED THROUGH THE REGISTRY AND THE LOCK, not of the dictionary key by name.
 * `/steps/<type>` prints `t(spec.about)`, so repointing the registry at
 * another key moves what the page says, and the lock is what makes the question
 * worth asking at all: the day `stepLocks` stops shutting these two boxes, the
 * first case below is a sentence about nothing and this file should be deleted
 * rather than kept passing.
 */
describe("what /steps/chip_prep says about the two boxes it cannot fill", () => {
  const about = dictionary[STEP_REGISTRY.chip_prep.about];
  const shut = lockedKeys(
    stepLocks({
      stepType: "chip_prep",
      commissionedChip: true,
      fixedChipSizeMm: 22,
      fixedThicknessNm: null,
      listedSubstrateUm: null,
      slotBeamCurrentNa: null,
    }),
  );

  it("is explaining a step whose size boxes a commission shuts", () => {
    expect([...shut].sort()).toEqual([...CHIP_SIZE_KEYS].sort());
  });

  it("names the designer for a self-run chip and the slot for a commissioned one", () => {
    for (const said of ["직접 공정", "의뢰 공정", "슬롯"]) {
      expect(about.ko, said).toContain(said);
    }
    for (const said of ["self-run", "commissioned", "slot"]) {
      expect(about.en, said).toContain(said);
    }
  });

  /**
   * The lock is on the commission and not on the booking, which the first
   * draft of this sentence got backwards. `stepLocks` above shuts both boxes
   * on `commissionedChip` alone, and `fixedChipSizeMm` comes from the first
   * booked commission's requirement set, so a commissioned chip with no
   * booking has both boxes shut and nothing in them. A sentence that ties the
   * lock to the booking tells the designer they can type until they book.
   */
  it("says the boxes lock on the commission and that there is no size before a booking", () => {
    for (const said of ["잠기", "예약"]) expect(about.ko, said).toContain(said);
    for (const said of ["lock", "book"]) expect(about.en, said).toContain(said);
  });

  it("no longer tells a designer they settle the size here and never look again", () => {
    expect(about.ko).not.toContain("여기서 한 번 정하고");
    expect(about.en).not.toContain("not revisited");
  });
});
