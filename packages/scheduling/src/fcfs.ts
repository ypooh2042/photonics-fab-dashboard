export const DOSE_MIN_RATIO = -0.1; // -10%
export const DOSE_MAX_RATIO = 0.2; // +20% (PEC dose uncertainty band)
// 2 min, unaffected by PEC. ONCE PER CALL, AND WHAT A CALL COVERS IS THE
// CALLER'S TO SAY. apps/web/lib/beta/slot-fit.ts's `reserveExposedJobs`, which
// prices a step and a booking as well as a Batch, spends one per BATCH, because the owner, who runs the
// column, says the recalibration happens between Jobs and the exposure itself is
// made per Batch: `여러 Job이 있는 경우에 그 사이사이에 cal 시간이 들어가서 시간이
// 늘어나는거임. 노광은 Batch 단위로 되는거고.` apps/web/lib/chip-layout.ts, the
// previous generation's builder, spends one per PLACEMENT, which is the old
// surface's own arithmetic.
export const CALIBRATION_SECONDS = 120;
// Added once per `layerCount`, unaffected by PEC. The name is the old surface's
// reading. The beta charges it once per JOB, which is the owner's own
// substitution: `기존 공식에서 Job 개수 = 레이어 개수 로 생각해서 계산하면 될거야`,
// and slot-fit.ts's `PER_JOB_SECONDS` is where that reading is named.
export const PER_LAYER_SECONDS = 30;

export interface ExposureOverheadInput {
  currentNa: number;
  // How many entries this call charges the per-entry overhead for. Layers
  // on the old surface and Jobs on the beta; both are a count of
  // times the beam is set up, which is the only thing this term prices. Nought
  // is legitimate and means the caller charges the overhead itself.
  layerCount: number;
  doseMinRatio?: number; // default -0.1 -> -10%
  doseMaxRatio?: number; // default 0.2 -> +20% (PEC dose uncertainty band)
  calibrationSeconds?: number; // default 120 (2 min) — fixed overhead for this call, unaffected by PEC. The constant says what a call covers.
  perLayerSeconds?: number; // default 30 — added once per exposure layer, unaffected by PEC
}

/**
 * The quantity that actually sets an e-beam write time, which is charge and not
 * area.
 *
 * Area times dose is charge, and time is charge over current. One dose over
 * however many layers is the case where that product is a single
 * multiplication, and it is the only case `estimateExposureTime` below can
 * state. An exposure that writes a fine grating at one dose and coarse pads at
 * another has two products and one sum of them, and there is no single area or
 * single dose that input could carry: picking either one and folding the other
 * into it is the arithmetic working and the parameter name lying.
 *
 * So the sum is the input, in um^2 uC/cm^2, and the caller that holds the
 * per-group measurement does the summing. `layerCount` stays separate because
 * the overhead is per entry written and not per unit of charge.
 *
 * THIS INPUT WAS DELETED ONCE AND IS BACK IN ITS ORIGINAL SHAPE. It went when
 * an exposure step was read as holding one dose, where a charge says nothing an
 * area and a dose cannot. A step holds one dose PER GROUP OF LAYERS, which is
 * the shape it was written for: 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할
 * 수 있고 각 도즈마다 레이어 지정해주는 식으로.
 */
export interface ExposureChargeInput extends ExposureOverheadInput {
  /** Sum over every layer written of its measured area times the dose that layer runs at. */
  areaDoseUm2UcCm2: number;
}

/** One exposure written entirely at one dose, which is what a layout submission on the old surface is. */
export interface ExposureEstimateInput extends ExposureOverheadInput {
  /** Sum of the measured area of every layer this exposure writes, all of it at the dose below. */
  areaUm2: number;
  doseUcCm2: number; // the dose actually used for this submission (user-entered, not necessarily the resist's catalog reference value)
}

export interface ExposureTime {
  timeCalculatedSeconds: number;
  timeMinSeconds: number;
  timeMaxSeconds: number;
}

export interface ExposureEstimate extends ExposureTime {
  doseUcCm2: number;
  doseMinUcCm2: number;
  doseMaxUcCm2: number;
}

/**
 * Total time = (charge-derived write time) + fixed overhead (calibration +
 * per-layer setup). The PEC -10%/+20% band only applies to the write time —
 * calibration/setup overhead doesn't scale with dose uncertainty, so it's added
 * identically to calculated/min/max.
 *
 * The band is applied to the charge rather than to a dose, which is the same
 * number whenever there is only one dose: scaling every group's dose by 1.2 and
 * scaling the sum of the products by 1.2 are the same operation, because the
 * sum is linear in the doses. That is why a multi-dose exposure needs no band of
 * its own.
 */
export function estimateExposureTimeFromCharge({
  areaDoseUm2UcCm2,
  currentNa,
  layerCount,
  doseMinRatio = DOSE_MIN_RATIO,
  doseMaxRatio = DOSE_MAX_RATIO,
  calibrationSeconds = CALIBRATION_SECONDS,
  perLayerSeconds = PER_LAYER_SECONDS,
}: ExposureChargeInput): ExposureTime {
  // 1e-8 converts um^2 to cm^2, so the product below is cm^2 uC/cm^2 = uC, over
  // uA, which is seconds.
  const chargeUc = areaDoseUm2UcCm2 * 1e-8;
  const currentUA = currentNa / 1000;
  const overheadSeconds = calibrationSeconds + perLayerSeconds * layerCount;

  return {
    timeCalculatedSeconds: chargeUc / currentUA + overheadSeconds,
    timeMinSeconds: (chargeUc * (1 + doseMinRatio)) / currentUA + overheadSeconds,
    timeMaxSeconds: (chargeUc * (1 + doseMaxRatio)) / currentUA + overheadSeconds,
  };
}

/**
 * The one-dose case: one layout, one dose, one number.
 *
 * It reports the dose band as three doses, and that is the whole of what it adds
 * over the charge form above. The time comes from that same function so the two cannot drift.
 */
export function estimateExposureTime({
  areaUm2,
  doseUcCm2,
  doseMinRatio = DOSE_MIN_RATIO,
  doseMaxRatio = DOSE_MAX_RATIO,
  ...rest
}: ExposureEstimateInput): ExposureEstimate {
  return {
    doseUcCm2,
    doseMinUcCm2: doseUcCm2 * (1 + doseMinRatio),
    doseMaxUcCm2: doseUcCm2 * (1 + doseMaxRatio),
    ...estimateExposureTimeFromCharge({
      areaDoseUm2UcCm2: areaUm2 * doseUcCm2,
      doseMinRatio,
      doseMaxRatio,
      ...rest,
    }),
  };
}
