import { CVD_THICKNESS_KEY } from "./catalog-details";
import { BEAM_CURRENT_KEY, CHIP_SIZE_KEYS } from "./commissions";
import type { ShuttableKey } from "./flow-fields";
import type { StepType } from "./step-registry";
import { SUBSTRATE_THICKNESS_KEY } from "./substrate-thickness";

/**
 * Every box on a step that something other than the designer decides, as the
 * key of the box against the figure the decider has settled on, or null where
 * it has not settled on one yet.
 *
 * A record and not two lists, because the pane needs both halves and they have
 * to agree: the boxes it shuts and the figures it writes over them used to be
 * two spreads in StepDetail.tsx kept in the same order by a comment asking the
 * next reader to keep them that way. Keyed by the box means a box cannot be
 * shut twice with two figures, and means "shut" is membership rather than a
 * second field that could disagree with the first.
 *
 * Null is load-bearing and is not the absence of a lock. A commissioned chip's
 * prep step is shut from the moment the designer says the facility runs their
 * e-beam, whether or not a slot has been named, so the undecided lock is the
 * state the pane says a sentence about.
 *
 * KEYED ON `ShuttableKey` AND NOT ON `string`, which is the one half of this
 * pair a type can hold. The form's own field table declares which boxes
 * something other than the designer may decide, and this record can name no
 * other: an arm added below for a box that table calls the designer's fails tsc
 * here. It gates the two arms whose key is a literal and not the one that spreads
 * `CHIP_SIZE_KEYS` through `Object.fromEntries`, because an index signature
 * satisfies any key set; flow-fields.test.ts sweeps the whole of
 * `StepLockFacts` and holds the two sets equal in both directions, which is the
 * gate that reaches all three.
 */
export type ParamLocks = Readonly<Partial<Record<ShuttableKey, number | null>>>;

/** What a step has to be read against to know which of its boxes are not the designer's. */
export type StepLockFacts = {
  readonly stepType: StepType;
  /** Whether this chip's electron-beam work is asked of the facility, which is what shuts the chip size and the beam current. */
  readonly commissionedChip: boolean;
  /** The size the booked slot's requirement set states, in millimetres, or null when no such slot is booked. */
  readonly fixedChipSizeMm: number | null;
  /** What the film this step names fixes its thickness at, or null when the film fixes none. */
  readonly fixedThicknessNm: number | null;
  /** What the listed substrate this step names states, or null when a designer types it. */
  readonly listedSubstrateUm: number | null;
  /** The booked slot's beam current, or null when no slot is booked. */
  readonly slotBeamCurrentNa: number | null;
};

/**
 * Which of a step's boxes are not the designer's to type, and what is in them.
 *
 * Four arms and they are one mechanism from four sides. A film can fix the
 * thickness of the CVD step that names it, a listed substrate fixes the
 * thickness of the prep step that names it, a commission fixes the chip size of
 * its chip's prep step, and a commissioned exposure runs at its slot's beam
 * current. Each is derived per call rather than stored, because each can change
 * after the step was written: a manager who fixes a film's thickness today has
 * to change what every CVD step naming it says, and a booking can be cancelled,
 * moved or made.
 *
 * Here in lib rather than on the pane because two readers need the same answer.
 * The pane shuts the boxes and writes the figures; a completeness rule has to
 * know which empty boxes are not the designer's debt, and measured against the
 * live rows, a rule that does not ask this flags three steps and five boxes
 * nobody could ever fill.
 *
 * Each arm asks the step type as well as its own fact, because the answer is
 * meaningless for the other types: a metal deposition also records a
 * thicknessNm and names no film, and an arm that forgot to ask would shut a box
 * nothing had fixed.
 */
export function stepLocks(facts: StepLockFacts): ParamLocks {
  const chipSize: ParamLocks =
    facts.stepType === "chip_prep" && facts.commissionedChip
      ? Object.fromEntries(CHIP_SIZE_KEYS.map((key) => [key, facts.fixedChipSizeMm]))
      : {};
  const thickness: ParamLocks =
    facts.stepType === "cvd" && facts.fixedThicknessNm !== null
      ? { [CVD_THICKNESS_KEY]: facts.fixedThicknessNm }
      : {};
  const substrate: ParamLocks =
    facts.stepType === "chip_prep" && facts.listedSubstrateUm !== null
      ? { [SUBSTRATE_THICKNESS_KEY]: facts.listedSubstrateUm }
      : {};
  const beamCurrent: ParamLocks =
    facts.stepType === "ebeam_litho" && facts.commissionedChip
      ? { [BEAM_CURRENT_KEY]: facts.slotBeamCurrentNa }
      : {};
  return { ...chipSize, ...thickness, ...substrate, ...beamCurrent };
}

/** The boxes to shut, which is every lock whether or not its decider has decided. */
export function lockedKeys(locks: ParamLocks): readonly string[] {
  return Object.keys(locks);
}

/**
 * The figures to write over the boxes, which is every lock that has a figure.
 *
 * An undecided lock writes nothing, so the step keeps whatever it stored. The
 * alternative is a shut box that empties itself the moment a booking is
 * cancelled, which loses a number the designer can no longer type.
 */
export function forcedParams(locks: ParamLocks): Readonly<Record<string, number>> {
  return Object.fromEntries(
    Object.entries(locks).filter((entry): entry is [string, number] => entry[1] !== null),
  );
}
