import { describe, expect, it } from "vitest";
import {
  blockIndexOf,
  blocksOf,
  flatten,
  flowBands,
  isCommissionBlock,
  labelsBand,
  movedBlockTo,
  type FlowBlock,
} from "./flow-blocks";
import type { StepType } from "./step-registry";

/**
 * The grouping and the orderings, as pure transforms, so the permutation and
 * the band are testable without a database and the SQL in flows.ts is only
 * about writing the result down.
 *
 * It replaces guaranteed-band.test.ts, whose module folded into this one when
 * the band stopped meaning only "guaranteed".
 */

interface Step {
  readonly id: number;
  readonly stepType: StepType;
  readonly commissionId: number | null;
}

function loose(id: number, stepType: StepType = "cvd"): Step {
  return { id, stepType, commissionId: null };
}

/** One commission's three members, in body order, which is what addCommission writes. */
function body(commissionId: number, firstId: number): Step[] {
  return [
    { id: firstId, stepType: "resist_coating", commissionId },
    { id: firstId + 1, stepType: "ebeam_litho", commissionId },
    { id: firstId + 2, stepType: "etch", commissionId },
  ];
}

function idsOf(blocks: readonly FlowBlock<Step>[]): number[] {
  return flatten(blocks).map((step) => step.id);
}

describe("blocksOf", () => {
  it("makes one block per standalone step", () => {
    const blocks = blocksOf([loose(10), loose(20), loose(30)]);

    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.members.length)).toEqual([1, 1, 1]);
    expect(blocks.map((block) => block.commissionId)).toEqual([null, null, null]);
  });

  it("makes one block of three out of a commission, so the body is one place in the order", () => {
    const blocks = blocksOf([loose(10), ...body(7, 20), loose(30)]);

    expect(blocks).toHaveLength(3);
    expect(blocks[1]?.members.map((step) => step.id)).toEqual([20, 21, 22]);
    expect(isCommissionBlock(blocks[1] as FlowBlock<Step>)).toBe(true);
    expect(isCommissionBlock(blocks[0] as FlowBlock<Step>)).toBe(false);
  });

  it("keeps two commissions apart, because two bodies are two promises into two windows", () => {
    const blocks = blocksOf([...body(7, 20), ...body(8, 30)]);

    expect(blocks).toHaveLength(2);
    expect(blocks.map((block) => block.commissionId)).toEqual([7, 8]);
  });

  it("puts a body back into coat, expose, etch order whatever order the rows came in", () => {
    const scrambled = [
      { id: 22, stepType: "etch" as StepType, commissionId: 7 },
      { id: 20, stepType: "resist_coating" as StepType, commissionId: 7 },
      { id: 21, stepType: "ebeam_litho" as StepType, commissionId: 7 },
    ];

    expect(idsOf(blocksOf(scrambled))).toEqual([20, 21, 22]);
  });

  it("pulls members that ended up apart back into one block, rather than drawing a band with a hole", () => {
    const split = [body(7, 20)[0] as Step, loose(99), body(7, 20)[1] as Step, body(7, 20)[2] as Step];
    const blocks = blocksOf(split);

    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.members.map((step) => step.id)).toEqual([20, 21, 22]);
    expect(blocks[1]?.members.map((step) => step.id)).toEqual([99]);
  });

  it("loses no step, however odd the row is", () => {
    const odd = [...body(7, 20), { id: 40, stepType: "cleaning" as StepType, commissionId: 7 }];

    expect(flatten(blocksOf(odd))).toHaveLength(4);
    expect(idsOf(blocksOf(odd))).toEqual([20, 21, 22, 40]);
  });

  it("answers an empty flow with no blocks", () => {
    expect(blocksOf([])).toEqual([]);
    expect(flatten(blocksOf([]))).toEqual([]);
  });
});

/**
 * The orderings. Every one of these was a step position before this unit and is
 * a block position now, and the two are the same number on the flows that have
 * no commission, which is what the first four cases are.
 */
describe("where a block lands", () => {
  const plain = blocksOf([loose(10), loose(20), loose(30), loose(40), loose(50)]);

  it("moves the first block to last and the last to first", () => {
    expect(idsOf(movedBlockTo(plain, 0, 5))).toEqual([20, 30, 40, 50, 10]);
    expect(idsOf(movedBlockTo(plain, 4, 1))).toEqual([50, 10, 20, 30, 40]);
  });

  it("moves a middle block to another middle position in both directions", () => {
    expect(idsOf(movedBlockTo(plain, 1, 4))).toEqual([10, 30, 40, 20, 50]);
    expect(idsOf(movedBlockTo(plain, 3, 2))).toEqual([10, 40, 20, 30, 50]);
  });

  it("leaves the list alone when a block is moved to where it already is", () => {
    expect(idsOf(movedBlockTo(plain, 2, 3))).toEqual([10, 20, 30, 40, 50]);
  });

  it("refuses a position outside the flow rather than clamping it", () => {
    expect(() => movedBlockTo(plain, 0, 0)).toThrow(RangeError);
    expect(() => movedBlockTo(plain, 0, 6)).toThrow(RangeError);
  });

  it("refuses a block that is not in the list", () => {
    expect(() => movedBlockTo(plain, 9, 1)).toThrow(RangeError);
  });

  it("carries all three members of a commission together, with nothing between them", () => {
    const mixed = blocksOf([loose(10), ...body(7, 20), loose(30)]);

    expect(idsOf(movedBlockTo(mixed, 1, 1))).toEqual([20, 21, 22, 10, 30]);
    expect(idsOf(movedBlockTo(mixed, 1, 3))).toEqual([10, 30, 20, 21, 22]);
  });

  it("cannot put a step inside a body, because a block is the only thing it can move", () => {
    const mixed = blocksOf([...body(7, 20), loose(30)]);
    const moved = idsOf(movedBlockTo(mixed, 1, 1));

    expect(moved).toEqual([30, 20, 21, 22]);
    // The body is contiguous on the other side, which is the whole claim.
    expect(moved.indexOf(22) - moved.indexOf(20)).toBe(2);
  });
});

describe("blockIndexOf", () => {
  const blocks = blocksOf([loose(10), ...body(7, 20), loose(30)]);

  it("finds the block holding a step, so a member answers its body's place", () => {
    expect(blockIndexOf(blocks, (step) => step.id === 10)).toBe(0);
    expect(blockIndexOf(blocks, (step) => step.id === 21)).toBe(1);
    expect(blockIndexOf(blocks, (step) => step.id === 22)).toBe(1);
    expect(blockIndexOf(blocks, (step) => step.id === 30)).toBe(2);
  });

  it("answers -1 for a step that is not here", () => {
    expect(blockIndexOf(blocks, (step) => step.id === 99)).toBe(-1);
  });
});

describe("the band", () => {
  const never = () => false;
  const always = () => true;

  it("marks nothing on a flow of unbooked standalone steps", () => {
    const blocks = blocksOf([loose(10), loose(20)]);

    expect(flowBands(blocks, never)).toEqual([null, null]);
  });

  it("gives a single booked step both caps and the label", () => {
    const blocks = blocksOf([loose(10)]);
    const bands = flowBands(blocks, always);

    expect(bands[0]).toEqual({ kind: "guaranteed", position: "only" });
    expect(labelsBand("only")).toBe(true);
  });

  it("gives a booked commission one band over three rows, labelled once", () => {
    const blocks = blocksOf(body(7, 20));
    const bands = flowBands(blocks, always);

    expect(bands.map((band) => band?.position)).toEqual(["start", "middle", "end"]);
    expect(bands.every((band) => band?.kind === "guaranteed")).toBe(true);
    expect(bands.filter((band) => band !== null && labelsBand(band.position))).toHaveLength(1);
  });

  it("bands an unbooked commission in the warning kind, which is this unit on screen", () => {
    const blocks = blocksOf(body(7, 20));
    const bands = flowBands(blocks, never);

    expect(bands.map((band) => band?.kind)).toEqual(["unslotted", "unslotted", "unslotted"]);
    expect(bands.map((band) => band?.position)).toEqual(["start", "middle", "end"]);
  });

  it("leaves an unbooked standalone step unmarked, because it promised nobody anything", () => {
    const blocks = blocksOf([loose(10), ...body(7, 20)]);
    const bands = flowBands(blocks, (block) => block.commissionId === null);

    expect(bands[0]?.kind).toBe("guaranteed");
    expect(bands.slice(1).map((band) => band?.kind)).toEqual(["unslotted", "unslotted", "unslotted"]);
  });

  /**
   * The behaviour that changed when this module replaced guaranteed-band.ts,
   * and the reason it changed. Two adjacent bookings used to merge into one
   * unbroken rule, which said they were one promise; they can be two windows.
   */
  it("does not merge two adjacent bookings into one band", () => {
    const blocks = blocksOf([loose(10), loose(20)]);
    const bands = flowBands(blocks, always);

    expect(bands.map((band) => band?.position)).toEqual(["only", "only"]);
  });

  it("gives two commissions two bands rather than one spanning both", () => {
    const blocks = blocksOf([...body(7, 20), ...body(8, 30)]);
    const bands = flowBands(blocks, never);

    expect(bands.map((band) => band?.position)).toEqual([
      "start",
      "middle",
      "end",
      "start",
      "middle",
      "end",
    ]);
  });

  it("aligns with the flattened block order rather than with the order it was handed", () => {
    const blocks = blocksOf([body(7, 20)[2] as Step, loose(10), body(7, 20)[0] as Step, body(7, 20)[1] as Step]);
    const bands = flowBands(blocks, (block) => block.commissionId === null);

    // The body lands where its first member appeared and comes out in body
    // order, so the etch that was read first is third.
    expect(idsOf(blocks)).toEqual([20, 21, 22, 10]);
    expect(bands.map((band) => band?.kind)).toEqual(["unslotted", "unslotted", "unslotted", "guaranteed"]);
  });

  it("puts the label on the first row of a band and nowhere else", () => {
    expect(labelsBand("start")).toBe(true);
    expect(labelsBand("only")).toBe(true);
    expect(labelsBand("middle")).toBe(false);
    expect(labelsBand("end")).toBe(false);
  });
});
