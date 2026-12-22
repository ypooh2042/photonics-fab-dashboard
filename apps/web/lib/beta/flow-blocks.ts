import { COMMISSION_BODY } from "./commissions";
import type { StepType } from "./step-registry";

/**
 * What groups with what in a flow, and what mark each group carries.
 *
 * THE ORDERED UNIT OF A FLOW IS NO LONGER A STEP. It is a block: either one
 * standalone step, or one commission's three members, which are created, moved
 * and deleted as one body. Every reorder goes through this module, so "nothing
 * can be interleaved between a commission's members" is a property of the
 * mechanism rather than of each caller remembering to check.
 *
 * Pure, and in its own module with no database import, so the rail can import
 * it and so the orderings can be read and tested on their own. 0007 put
 * position contiguity in lib/beta/flows.ts for the same reason: it is a
 * statement about a set of rows and no CHECK can carry it. This is the second
 * half of that statement, and flows.ts hands every reorder through here before
 * it writes a position.
 *
 * It also owns the band, which lib/beta/guaranteed-band.ts used to. The band is
 * the mark a block carries, so it belongs beside the thing that decides what a
 * block is, and the old module's name stopped being true the moment a band
 * could say a commission is *not* guaranteed.
 */

/** The least a step has to say for this module to place it. */
export interface BlockMember {
  readonly stepType: StepType;
  /** The commission this step is a member of, or null for a step that stands alone. */
  readonly commissionId: number | null;
}

/** One standalone step, or one commission's members in body order. */
export interface FlowBlock<M> {
  /** The commission this block is, or null when the block is a single standalone step. */
  readonly commissionId: number | null;
  readonly members: readonly M[];
}

export function isCommissionBlock<M>(block: FlowBlock<M>): boolean {
  return block.commissionId !== null;
}

/**
 * A flow in order, as blocks.
 *
 * A commission's block lands where its first member appeared, and its members
 * come out in COMMISSION_BODY order rather than in the order they were read.
 * Both halves of that are deliberate. The position machinery writes what comes
 * back from here, so normalising the order is how a body that somehow got
 * written coat, etch, expose is put right by the next reorder instead of
 * staying wrong. And grouping by commission rather than by adjacency is how
 * members that somehow ended up apart are pulled back together, rather than
 * drawn as two bands with a hole between them.
 *
 * A member whose step type is not one of the body's three keeps its own place
 * in the block, after the three that are, so no row can be lost by this
 * function. Nothing creates such a row and the unique index on
 * (commission_id, step_type) stops a duplicate, but a function that silently
 * dropped a step would be the worst possible way to find out.
 */
export function blocksOf<M extends BlockMember>(steps: readonly M[]): readonly FlowBlock<M>[] {
  const blocks: FlowBlock<M>[] = [];
  const byCommission = new Map<number, M[]>();

  for (const step of steps) {
    if (step.commissionId === null) {
      blocks.push({ commissionId: null, members: [step] });
      continue;
    }
    const held = byCommission.get(step.commissionId);
    if (held === undefined) {
      const members: M[] = [step];
      byCommission.set(step.commissionId, members);
      blocks.push({ commissionId: step.commissionId, members });
    } else {
      held.push(step);
    }
  }

  return blocks.map((block) =>
    block.commissionId === null ? block : { ...block, members: inBodyOrder(block.members) },
  );
}

function inBodyOrder<M extends BlockMember>(members: readonly M[]): readonly M[] {
  const rank = (member: M) => {
    const index = COMMISSION_BODY.indexOf(member.stepType);
    return index === -1 ? COMMISSION_BODY.length : index;
  };
  return [...members].sort((left, right) => rank(left) - rank(right));
}

/** Every member of every block, in flow order. What the position machinery writes. */
export function flatten<M>(blocks: readonly FlowBlock<M>[]): readonly M[] {
  return blocks.flatMap((block) => block.members);
}

/**
 * The block list with one member moved to a 1-based block position, as a pure
 * transform.
 *
 * A BLOCK POSITION AND NOT A STEP POSITION, which is the one thing a reader has
 * to hold on to. The two are the same number on every flow with no commission,
 * which is every flow that existed before this unit, and they diverge the
 * moment a body of three occupies one slot in this list. The wire carries this
 * number, the rail's arrows speak it, and lib/beta/flows.ts converts it to
 * positions by writing 1..N over what comes back.
 *
 * Returns the list unchanged when the position is already where the block is,
 * so a move is idempotent and a double-clicked arrow cannot walk a block twice.
 */
export function movedBlockTo<M>(
  blocks: readonly FlowBlock<M>[],
  from: number,
  toPosition: number,
): readonly FlowBlock<M>[] {
  const block = blocks[from];
  if (block === undefined) throw new RangeError(`no block at ${from}`);
  if (!Number.isInteger(toPosition) || toPosition < 1 || toPosition > blocks.length) {
    throw new RangeError(`block position ${toPosition} outside 1..${blocks.length}`);
  }
  const without = blocks.filter((_, index) => index !== from);
  return [...without.slice(0, toPosition - 1), block, ...without.slice(toPosition - 1)];
}

/** Which block holds the step this predicate names, as a 0-based index, or -1. */
export function blockIndexOf<M>(blocks: readonly FlowBlock<M>[], holds: (member: M) => boolean): number {
  return blocks.findIndex((block) => block.members.some(holds));
}

/**
 * What a block's mark says.
 *
 * Two values, which is the whole of this unit on screen. A commission is a
 * promise to the facility, so one with no window named yet is a gap a designer
 * has to see without clicking into every step, and the rail is where they are
 * looking. A standalone step has no promise to be missing, so it carries a mark
 * only once somebody has actually reserved minutes for it.
 */
export type BandKind =
  /** A booking names this block. Somebody is standing behind it. */
  | "guaranteed"
  /** A commission with no slot named. The warning, in the rail. */
  | "unslotted";

export type BandPosition =
  /** The only row in its band. Carries the label and both caps. */
  | "only"
  /** First row of the band. Carries the label and the opening cap. */
  | "start"
  | "middle"
  /** Last row of the band. Carries the closing cap. */
  | "end";

export interface Band {
  readonly kind: BandKind;
  readonly position: BandPosition;
}

/** Whether this position is where the band's one label goes. */
export function labelsBand(position: BandPosition): boolean {
  return position === "only" || position === "start";
}

/**
 * The band each step carries, aligned with the flattened block order, and null
 * for a step with nothing to mark.
 *
 * ONE BAND PER BLOCK, AND BANDS DO NOT MERGE. The module this replaced merged
 * any run of consecutive booked steps into a single rule down the rail, to stop
 * a marker repeating once per row. A block does that better and without the
 * lie: three steps booked into three different windows were drawn as one
 * unbroken band, which said they were one promise when they were three. A
 * commission's three members are genuinely one promise and get one band; two
 * adjacent bookings get two.
 *
 * Takes a predicate rather than the bookings, so the caller's booking shape is
 * none of this function's business and a test does not have to build one.
 */
export function flowBands<M>(
  blocks: readonly FlowBlock<M>[],
  isBooked: (block: FlowBlock<M>) => boolean,
): readonly (Band | null)[] {
  return blocks.flatMap((block) => {
    const kind = bandKind(block, isBooked(block));
    if (kind === null) return block.members.map(() => null);
    return block.members.map((_, index) => ({ kind, position: positionIn(index, block.members.length) }));
  });
}

function bandKind<M>(block: FlowBlock<M>, booked: boolean): BandKind | null {
  if (booked) return "guaranteed";
  return isCommissionBlock(block) ? "unslotted" : null;
}

function positionIn(index: number, size: number): BandPosition {
  if (size === 1) return "only";
  if (index === 0) return "start";
  return index === size - 1 ? "end" : "middle";
}
