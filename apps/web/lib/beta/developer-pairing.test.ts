import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice } from "./choice";
import { developersFor, resistInForce, type PairedDeveloper } from "./developer-pairing";

function developer(id: number, pairedResistIds: number[]): PairedDeveloper {
  return { id, pairedResistIds };
}

const ZEP_ID = 1;
const PMMA_ID = 2;
const ZEP = listedChoice(ZEP_ID);
const PMMA = listedChoice(PMMA_ID);

describe("which developers an exposure step offers", () => {
  const list = [
    developer(10, [ZEP_ID]),
    developer(11, [PMMA_ID]),
    developer(12, [ZEP_ID, PMMA_ID]),
  ];

  it("offers only the ones that develop the resist in force", () => {
    expect(developersFor(list, ZEP).map((one) => one.id)).toEqual([10, 12]);
    expect(developersFor(list, PMMA).map((one) => one.id)).toEqual([11, 12]);
  });

  it("offers all of them before a resist is chosen, because there is nothing to narrow by", () => {
    expect(developersFor(list, undefined)).toEqual(list);
  });

  /**
   * The rule that makes this safe to turn on over a catalog that already has
   * developers in it. Reading an empty pairing as "develops nothing" would
   * empty every exposure step's box the day this shipped.
   */
  it("offers a developer nobody has paired against every resist", () => {
    const withUnpaired = [...list, developer(13, [])];

    expect(developersFor(withUnpaired, ZEP).map((one) => one.id)).toEqual([10, 12, 13]);
    expect(developersFor(withUnpaired, PMMA).map((one) => one.id)).toEqual([11, 12, 13]);
  });

  /**
   * The half a reviewer found, and the reason this takes a choice rather than
   * an id. A typed resist is on no list, so no pairing can name it, and the
   * rule above read from that end says every developer stands. Mapping a typed
   * resist to undefined looked the same and was not: resistInForce would walk
   * past it to an earlier coating's resist and narrow the box by a resist the
   * chip is no longer coated with.
   */
  it("offers all of them against a resist nobody published", () => {
    expect(developersFor(list, typedChoice("AZ5214E"))).toEqual(list);
  });

  it("offers nothing when every developer is paired with some other resist", () => {
    expect(developersFor(list, listedChoice(99))).toEqual([]);
  });
});

/**
 * The owner's sentence is 이전 단계에서 고른 레지스트에 따라, and an exposure
 * step also names a resist of its own. These are the cases where the two
 * readings differ.
 */
describe("the resist in force at a step", () => {
  it("is the step's own when it names one", () => {
    expect(resistInForce([ZEP, PMMA], 1)).toBe(PMMA);
  });

  it("stops on a resist nobody published, rather than walking past it to an earlier one", () => {
    const typed = typedChoice("AZ5214E");

    expect(resistInForce([ZEP, typed], 1)).toBe(typed);
    expect(resistInForce([ZEP, typed, undefined], 2)).toBe(typed);
  });

  it("is the nearest one before it when the step names none", () => {
    expect(resistInForce([ZEP, undefined], 1)).toBe(ZEP);
    expect(resistInForce([ZEP, undefined, undefined], 2)).toBe(ZEP);
  });

  it("is the nearest, not the first, when two coats came before", () => {
    expect(resistInForce([ZEP, PMMA, undefined], 2)).toBe(PMMA);
  });

  it("is nothing when no step up to here names one", () => {
    expect(resistInForce([undefined, undefined], 1)).toBeUndefined();
    expect(resistInForce([], 0)).toBeUndefined();
  });

  it("never reaches forward, so a coat added below does not decide the step above it", () => {
    expect(resistInForce([undefined, ZEP], 0)).toBeUndefined();
  });

  it("answers nothing for an index outside the flow, which is what a page with no step selected holds", () => {
    expect(resistInForce([ZEP], -1)).toBeUndefined();
  });
});
