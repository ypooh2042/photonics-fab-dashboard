import { fixedThicknessForStep, listedSubstrateForStep } from "./catalog-details";
import { listedIdOf } from "./choice";
import { isCommissionable, type EbeamMode } from "./commissions";
import type { PickedStep } from "./material-pick";
import { stepLocks, type ParamLocks } from "./step-locks";
import type { CatalogDetails, StepType } from "./step-registry";

type Entries = readonly { readonly id: number; readonly details: CatalogDetails }[];

/**
 * The boxes of a flow file's step that the designer does not decide, which is
 * the editor's own record of them (step-locks.ts) for a step no slot is booked
 * for yet.
 *
 * WHAT THE LIST FIXES IS PART OF THE STEP WHETHER OR NOT THE FILE WROTE IT, on
 * the way in and on the way out. The editor shows such a figure over whatever
 * the row holds and writes it at the next save of anything, so a flow made
 * without it held a thickness nobody had been shown.
 *
 * The two lists are apart because the editor looks them up apart: a withdrawn
 * film fixes nothing any more and a withdrawn substrate still says how thick it
 * is.
 */
export function fileLocks(
  stepType: StepType,
  materials: PickedStep["materials"],
  mode: EbeamMode | null,
  { films, substrates }: { readonly films: Entries; readonly substrates: Entries },
): ParamLocks {
  return stepLocks({
    stepType,
    commissionedChip: mode !== null && isCommissionable(mode),
    fixedChipSizeMm: null,
    fixedThicknessNm: fixedThicknessForStep(stepType, films, listedIdOf(materials.film)),
    listedSubstrateUm: listedSubstrateForStep(
      stepType,
      materials.substrate,
      new Map(substrates.map((option) => [option.id, option.details])),
    ),
    slotBeamCurrentNa: null,
  });
}
