import { describe, expect, it } from "vitest";
import {
  nextLineOf,
  parsePatternList,
  patternKey,
  patternRefSchema,
  patternRegionSchema,
  patternRef,
  reordered,
  serializePatternList,
  withPattern,
  withoutPattern,
  type PatternList,
  type PatternRef,
} from "./loading-pattern-list";
import type { FlowStepId } from "./flows";
import type { LayoutId } from "./layouts";

/**
 * The column that holds a loading's pattern list, read and written.
 *
 * EVERY CASE HERE IS ABOUT A STORED SHAPE SURVIVING, which is the whole reason
 * this module exists apart from `ebeam-jobs.ts`.
 *
 * THE PRE-0052 SHAPES ARE NOT IN THESE CASES AND THAT IS DELIBERATE. The column
 * used to hold bare numbers and, briefly, a tagged union carrying three facts
 * that are now columns of their own; 0052 rewrote every row into picks, so a
 * document holding either is no longer something this database contains and
 * schema-job-markers.test.ts is where the conversion itself is held. What is
 * asserted here is that neither shape reads as a list by accident.
 *
 * THE TAG IS THE NEW THING AND THESE CASES ARE WRITTEN AROUND IT. A pick names a
 * flow step or one of the person's own uploads, and the two id spaces overlap,
 * so the cases that matter are the ones a bare id would get wrong: step 1 and
 * layout 1 as two patterns, and an untagged member still reading as a step.
 */

const list = (...picks: PatternList): PatternList => picks;

const step = (id: number): PatternRef => ({ kind: "step", stepId: id as FlowStepId });
const layout = (id: number): PatternRef => ({ kind: "layout", layoutId: id as LayoutId });

const stepPick = (
  id: number,
  layers: PatternList[number]["layers"] = null,
  region: PatternList[number]["region"] = null,
) => ({ ...step(id), layers, region });
const layoutPick = (
  id: number,
  layers: PatternList[number]["layers"] = null,
  region: PatternList[number]["region"] = null,
) => ({ ...layout(id), layers, region });

describe("what identifies a pattern", () => {
  it("tells a step from a layout of the same number", () => {
    expect(patternKey(step(1))).not.toBe(patternKey(layout(1)));
  });

  it("gives one pattern one key however it is spelled", () => {
    expect(patternKey(step(4))).toBe(patternKey({ kind: "step", stepId: 4 as FlowStepId }));
  });

  /* A command names a pattern and nothing else, so the ref a surface sends
     cannot carry the row it was read off. A pattern row on the list holds its
     letter and its layout's whole layer table, and a reorder names every row. */
  it("takes the identity out of a row that carries more", () => {
    const row = { ...step(4), letter: "a", layoutLayers: [{ layer: 1 }], chosen: true };

    expect(patternRef(row)).toEqual({ kind: "step", stepId: 4 });
  });
});

/**
 * ONE DRAWING ON SEVERAL LINES, which is how two of its layers run at two doses.
 * Every list and placement written before lines had numbers has to go on meaning
 * the first one, so the first line is the bare ref and 1 is never written.
 */
describe("which line of a drawing", () => {
  const second = { ...layout(7), line: 2 };

  it("tells two lines of one drawing apart and keeps the first line's old key", () => {
    expect(patternKey(layout(7))).toBe("layout:7");
    expect(patternKey(second)).not.toBe(patternKey(layout(7)));
    const row = { ...second, letter: "b" };
    expect(patternRef(row)).toEqual(second);
  });

  it("refuses a 1, which would be a second spelling of the first line", () => {
    expect(patternRefSchema.safeParse({ ...layout(7), line: 1 }).success).toBe(false);
    expect(patternRefSchema.safeParse(second).success).toBe(true);
    expect(parsePatternList('[{"kind":"layout","layoutId":7,"line":1,"layers":null}]')).toEqual([]);
  });

  it("puts a drawing on the first line that is free", () => {
    expect(nextLineOf([], layout(7))).toEqual(layout(7));
    expect(nextLineOf([step(7)], layout(7))).toEqual(layout(7));
    expect(nextLineOf([layout(7)], layout(7))).toEqual(second);
    expect(nextLineOf([layout(7), second], layout(7))).toEqual({ ...layout(7), line: 3 });
    expect(nextLineOf([second], layout(7))).toEqual(layout(7));
  });

  it("keeps each line's layers through the column, an edit, a reorder and a removal", () => {
    const one = [{ layer: 1, datatype: 0 }];
    const two = [{ layer: 2, datatype: 0 }];
    const both = parsePatternList(
      serializePatternList([layoutPick(7, one), { ...second, layers: two, region: null }]),
    );
    expect(both).toEqual([layoutPick(7, one), { ...second, layers: two, region: null }]);

    const edited = withPattern(both, both, second, { layers: one, region: null });
    expect(edited.map((pick) => pick.layers)).toEqual([one, one]);
    expect(reordered(both, [second, layout(7)]).map((pick) => pick.layers)).toEqual([two, one]);
    expect(withoutPattern(both, both, layout(7))).toEqual([{ ...second, layers: two, region: null }]);
  });
});

describe("reading the stored column", () => {
  it("reads the column a fresh batch is born with as an empty list", () => {
    expect(parsePatternList("[]")).toEqual([]);
  });

  /* A list saved before a pick could name a region has no `region` key on any
     member, and it reads as the default: the chosen layers' own box. */
  it("reads a list of picks, layers and all, saved before a pick could name a region", () => {
    const stored = JSON.stringify([
      { kind: "step", stepId: 4, layers: [{ layer: 1, datatype: 0 }] },
      { kind: "layout", layoutId: 7, layers: null },
    ]);

    expect(parsePatternList(stored)).toEqual([
      { kind: "step", stepId: 4, layers: [{ layer: 1, datatype: 0 }], region: null },
      { kind: "layout", layoutId: 7, layers: null, region: null },
    ]);
  });

  /* Every member written before the tag named a step, because a step was the
     only source there was. The whole list reads as empty if one member fails to
     fit, so a document from before the union has to keep reading as the list it
     is rather than emptying somebody's Batch. */
  it("reads an untagged member as the step pick it was written as", () => {
    const stored = JSON.stringify([{ stepId: 4, layers: [{ layer: 1, datatype: 0 }] }]);

    expect(parsePatternList(stored)).toEqual([
      { kind: "step", stepId: 4, layers: [{ layer: 1, datatype: 0 }], region: null },
    ]);
  });

  /* A row somebody hand-edited must not take the screen down, because this runs
     on every read of every loading. The empty list is what this column's reader
     has always answered for the same input, and the two pre-0052 member shapes
     are in the run because 0052 converted them: a row still holding one is a row
     somebody wrote by hand.

     A MEMBER WHOSE TAG DOES NOT MATCH ITS ID IS IN THE RUN, because the tag is
     what decides and an id with no tag to go with it names nothing. */
  it("answers an empty list for unreadable JSON and for every shape a pick is not", () => {
    for (const stored of [
      "",
      "not json",
      '{"patterns":[]}',
      '["a"]',
      "null",
      "[12, 7]",
      '[{"pattern":4,"layers":null}]',
      '[{"chips":[1,2]}]',
      '[{"curated":true}]',
      '[{"kind":"layout","stepId":4,"layers":null}]',
      '[{"kind":"gds","layoutId":7,"layers":null}]',
    ]) {
      expect(parsePatternList(stored), stored).toEqual([]);
    }
  });

  /* NO PATTERN IS EVER TWO PATTERNS, which is the property the tag exists for and
     is 0053's CHECK read one layer up. The database refuses a placement row
     naming both sources; this column carries no CHECK that could, so the tag is
     what decides, the other source's id is not part of the pick, and the next
     write has no trace of it. A reader therefore cannot be shown a pattern that
     is both. */
  it("reads a member naming both sources as the one its tag names, and stores only that", () => {
    const stored = '[{"kind":"step","stepId":4,"layoutId":7,"layers":null}]';

    const read = parsePatternList(stored);

    expect(read).toEqual([{ kind: "step", stepId: 4, layers: null, region: null }]);
    expect(JSON.parse(serializePatternList(read))).toEqual([
      { kind: "step", stepId: 4, layers: null, region: null },
    ]);
  });

  /* THE COLUMN REFUSES ANYTHING BUT AN ARRAY, which is why the document is one.
     0051's `CHECK (json_valid(pattern_list) AND json_type(pattern_list) =
     'array')` answered 500 to every write of the object shape this started as,
     and 0052's rename carried that CHECK across. */
  it("writes a JSON array for every list, which is all the column will take", () => {
    for (const written of [
      serializePatternList([]),
      serializePatternList(list(stepPick(1))),
      serializePatternList(list(stepPick(1, [{ layer: 1, datatype: 0 }]))),
      serializePatternList(list(layoutPick(1, [{ layer: 1, datatype: 0 }]))),
    ]) {
      expect(Array.isArray(JSON.parse(written)), written).toBe(true);
    }
  });

  it("round-trips a list of both kinds through the column", () => {
    const stored = list(
      stepPick(1, [{ layer: 1, datatype: 0 }]),
      layoutPick(5),
      layoutPick(1, [{ layer: 2, datatype: 0 }]),
    );

    expect(parsePatternList(serializePatternList(stored))).toEqual(stored);
  });

  /* The write is what the tag is really for: a stored member says which source
     it came from, so nothing downstream has to guess from an id. */
  it("writes the tag on every member and never the other source's id", () => {
    const written = JSON.parse(serializePatternList(list(stepPick(1), layoutPick(1))));

    expect(written).toEqual([
      { kind: "step", stepId: 1, layers: null, region: null },
      { kind: "layout", layoutId: 1, layers: null, region: null },
    ]);
  });
});

describe("what each edit says about the list", () => {
  /* An uncurated list stores an order hint and the rest is the live tail, so a
     tail pattern with no pick yet is written in at its own place. */
  it("writes an uncurated list's live order up to a tail pattern it edits", () => {
    const after = withPattern(list(stepPick(2)), [step(2), step(7), layout(3), step(9)], layout(3), {
      layers: [{ layer: 1, datatype: 0 }],
      region: null,
    });

    expect(after).toEqual([stepPick(2), stepPick(7), layoutPick(3, [{ layer: 1, datatype: 0 }])]);
  });

  it("adds a pattern the live list does not hold after all of it", () => {
    const after = withPattern(list(stepPick(2)), [step(2), step(7)], layout(3), { layers: null, region: null });

    expect(after.map((pick) => patternKey(pick))).toEqual(["step:2", "step:7", "layout:3"]);
  });

  it("adds a pattern at the end, so no letter already on screen moves", () => {
    const after = withPattern(list(stepPick(1)), [step(1)], layout(5), { layers: null, region: null });

    expect(after.map((pick) => patternKey(pick))).toEqual(["step:1", "layout:5"]);
  });

  it("holds a step and a layout of the same number as two patterns", () => {
    const after = withPattern(list(stepPick(1)), [step(1)], layout(1), { layers: null, region: null });

    expect(after).toEqual([stepPick(1), layoutPick(1)]);
  });

  it("replaces the layers of a pattern the list already holds, in place", () => {
    const before = list(layoutPick(1), stepPick(5, [{ layer: 2, datatype: 0 }]));

    expect(withPattern(before, [layout(1), step(5)], layout(1), { layers: [{ layer: 9, datatype: 1 }], region: null })).toEqual([
      layoutPick(1, [{ layer: 9, datatype: 1 }]),
      stepPick(5, [{ layer: 2, datatype: 0 }]),
    ]);
  });

  it("keeps the order and each pattern's layers across a reorder", () => {
    const before = list(stepPick(1, [{ layer: 1, datatype: 0 }]), layoutPick(5));

    expect(reordered(before, [layout(5), step(1)])).toEqual([
      layoutPick(5),
      stepPick(1, [{ layer: 1, datatype: 0 }]),
    ]);
  });

  /* A reorder of a batch nobody has curated is handed the live tail, which this
     list does not hold, so every such pick comes out with no narrowing. That is
     what every pattern on such a batch already means. */
  it("gives a reordered pick the list does not hold no layer narrowing", () => {
    expect(reordered([], [step(7), layout(12)])).toEqual([stepPick(7), layoutPick(12)]);
  });

  /* THE ONE EDIT THE CURATED FLAG BELONGS TO, and the one that has to be handed
     the list the reader was looking at. An uncurated batch stores an order hint,
     so filtering its own picks would store a hint minus one entry and the
     pattern would come straight back as part of the live tail. The flag itself is
     `ebeam_batches.pattern_list_curated` since 0052 and is set by the command. */
  it("writes what is left of the live list when one is removed", () => {
    const left = withoutPattern(parsePatternList("[]"), [layout(12), step(7), step(4)], step(7));

    expect(left.map((pick) => patternKey(pick))).toEqual(["layout:12", "step:4"]);
  });

  it("takes out the one source that was named and leaves the other's twin", () => {
    const left = withoutPattern(parsePatternList("[]"), [step(1), layout(1)], step(1));

    expect(left).toEqual([layoutPick(1)]);
  });

  it("carries the layers of the patterns that survive", () => {
    const before = list(layoutPick(12, [{ layer: 3, datatype: 0 }]));

    expect(withoutPattern(before, [layout(12), step(7)], step(7))).toEqual([
      layoutPick(12, [{ layer: 3, datatype: 0 }]),
    ]);
  });

  it("can empty the list, which is the state the flag exists for", () => {
    expect(withoutPattern(list(stepPick(12)), [step(12)], step(12))).toEqual([]);
  });

  it("is idempotent for a pattern the list does not hold", () => {
    const before = withoutPattern(list(stepPick(1)), [step(1)], layout(5));

    expect(withoutPattern(before, [step(1)], layout(5))).toEqual(before);
  });
});

describe("the region a pick loads", () => {
  const region = { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 };

  it("round-trips through the column", () => {
    const stored = list(stepPick(1, [{ layer: 1, datatype: 0 }], region), layoutPick(5));

    expect(parsePatternList(serializePatternList(stored))).toEqual(stored);
  });

  it("is set with the layers and replaced in place", () => {
    const before = list(layoutPick(1), stepPick(5));

    expect(withPattern(before, [layout(1), step(5)], step(5), { layers: null, region })).toEqual([
      layoutPick(1),
      stepPick(5, null, region),
    ]);
  });

  it("survives a reorder and a removal of another pattern", () => {
    const before = list(stepPick(1, null, region), layoutPick(5));

    expect(reordered(before, [layout(5), step(1)])).toEqual([layoutPick(5), stepPick(1, null, region)]);
    expect(withoutPattern(before, [step(1), layout(5)], layout(5))).toEqual([stepPick(1, null, region)]);
  });

  it("refuses inverted or empty corners", () => {
    for (const corners of [
      { xminUm: 10, yminUm: 0, xmaxUm: 10, ymaxUm: 5 },
      { xminUm: 0, yminUm: 5, xmaxUm: 10, ymaxUm: -5 },
    ]) {
      expect(patternRegionSchema.safeParse(corners).success, JSON.stringify(corners)).toBe(false);
    }
    expect(patternRegionSchema.safeParse(region).success).toBe(true);
  });
});

/**
 * CHIP MARKS ARE NOT A PICK'S ANY MORE. They moved onto the placement
 * (`칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야`), and a list written
 * while they lived here can still carry the key. It must read as the list it is,
 * without the key, and the next write must leave it out.
 */
describe("a list written while chip marks were a pick's", () => {
  const stored = JSON.stringify([
    {
      kind: "step",
      stepId: 1,
      layers: [{ layer: 1, datatype: 0 }],
      region: null,
      chipMarks: { armUm: 50, widthUm: 2, p: { xUm: -400, yUm: 300 }, q: { xUm: 400, yUm: 300 }, r: null, s: null },
    },
    { kind: "layout", layoutId: 5, layers: null, region: null, chipMarks: { armUm: -1 } },
  ]);

  it("reads every pick and drops the key", () => {
    expect(parsePatternList(stored)).toEqual([stepPick(1, [{ layer: 1, datatype: 0 }]), layoutPick(5)]);
  });

  it("writes the list back without it", () => {
    expect(JSON.parse(serializePatternList(parsePatternList(stored)))).toEqual([
      { kind: "step", stepId: 1, layers: [{ layer: 1, datatype: 0 }], region: null },
      { kind: "layout", layoutId: 5, layers: null, region: null },
    ]);
  });
});
