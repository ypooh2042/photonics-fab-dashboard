import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import type { AlignmentMarkers } from "./alignment-markers";
import { requireWindow } from "./cassette";
import type { PlacementId } from "./ebeam-jobs";
import type { FlowStepId } from "./flows";
import type { LayoutId } from "./layouts";
import {
  PASTE_STEP_UM,
  copyPlacements,
  isTypingTarget,
  pastePlacements,
  placementKey,
} from "./loading-clipboard";
import type { PatternRef } from "./loading-pattern-list";

/**
 * `윈도우에서 패턴 누르고 Ctrl+C/V, Delete 했을때 복사/붙여넣기, 삭제 가능하도록.`
 *
 * The arithmetic a paste lands on and the one question of which key means what,
 * both decided here so the drawing only wires them.
 */

const PIECE2_A = requireWindow("piece2", "A");
const PIECE2_B = requireWindow("piece2", "B");

const STEP: PatternRef = { kind: "step", stepId: 7 as FlowStepId };
const LAYOUT: PatternRef = { kind: "layout", layoutId: 3 as LayoutId };

function placed(
  id: number,
  pattern: PatternRef | null,
  centerXUm: number,
  centerYUm: number,
  chipMarks: AlignmentMarkers | null = null,
) {
  return { id: id as PlacementId, pattern, letter: "a", centerXUm, centerYUm, chipMarks };
}

const CHIP: AlignmentMarkers = {
  armUm: 50,
  widthUm: 2,
  p: { xUm: -400, yUm: 300 },
  q: { xUm: 400, yUm: 300 },
  r: null,
  s: { xUm: 400, yUm: -300 },
};

describe("copying", () => {
  it("keeps each pattern and where it sits", () => {
    const clip = copyPlacements(PIECE2_B, [placed(1, STEP, -4_000, 1_000), placed(2, LAYOUT, 3_000, -2_000)]);

    expect(clip?.placements).toEqual([
      { pattern: STEP, centerXUm: -4_000, centerYUm: 1_000, chipMarks: null },
      { pattern: LAYOUT, centerXUm: 3_000, centerYUm: -2_000, chipMarks: null },
    ]);
  });

  it("leaves out a placement whose pattern is gone, and copies nothing from nothing", () => {
    expect(copyPlacements(PIECE2_B, [placed(1, null, 0, 0), placed(2, STEP, 0, 0)])?.placements).toHaveLength(1);
    expect(copyPlacements(PIECE2_B, [placed(1, null, 0, 0)])).toBeNull();
    expect(copyPlacements(PIECE2_B, [])).toBeNull();
  });
});

/* A placement's chip marks are its own parameters, so a copy of it is a copy of
   them too, and the paste places each copy holding its source's set. */
describe("chip marks on a copy", () => {
  it("copies each placement's own marks and pastes them unchanged as the centre steps", () => {
    const clip = copyPlacements(PIECE2_B, [placed(1, STEP, -4_000, 1_000, CHIP), placed(2, STEP, 3_000, -2_000)]);
    if (clip === null) throw new Error("the fixture copies two placements");

    expect(clip.placements.map((at) => at.chipMarks)).toEqual([CHIP, null]);
    expect(
      pastePlacements(clip, PIECE2_B).placements.map((at) => [at.centerXUm, at.chipMarks]),
    ).toEqual([
      [-4_000 + PASTE_STEP_UM, CHIP],
      [3_000 + PASTE_STEP_UM, null],
    ]);
  });
});

describe("pasting", () => {
  const group = copyPlacements(PIECE2_B, [placed(1, STEP, -4_000, 1_000), placed(2, LAYOUT, 3_000, -2_000)]);
  if (group === null) throw new Error("the fixture copies two placements");

  it("lands one step right and one step down of the source in the window it came from", () => {
    const { placements } = pastePlacements(group, PIECE2_B);

    expect(placements).toEqual([
      { pattern: STEP, centerXUm: -4_000 + PASTE_STEP_UM, centerYUm: 1_000 - PASTE_STEP_UM, chipMarks: null },
      { pattern: LAYOUT, centerXUm: 3_000 + PASTE_STEP_UM, centerYUm: -2_000 - PASTE_STEP_UM, chipMarks: null },
    ]);
  });

  it("steps again from the last paste on every repeat", () => {
    const first = pastePlacements(group, PIECE2_B);
    const second = pastePlacements(first.clipboard, PIECE2_B);

    expect(second.placements.map((at) => [at.centerXUm, at.centerYUm])).toEqual([
      [-4_000 + 2 * PASTE_STEP_UM, 1_000 - 2 * PASTE_STEP_UM],
      [3_000 + 2 * PASTE_STEP_UM, -2_000 - 2 * PASTE_STEP_UM],
    ]);
  });

  it("does not change the clipboard it was handed", () => {
    pastePlacements(group, PIECE2_B);
    expect(pastePlacements(group, PIECE2_B).placements[0]?.centerXUm).toBe(-4_000 + PASTE_STEP_UM);
  });

  it("keeps the window-relative coordinates in another window, then steps on a repeat there", () => {
    const first = pastePlacements(group, PIECE2_A);
    const second = pastePlacements(first.clipboard, PIECE2_A);

    expect(first.placements.map((at) => [at.centerXUm, at.centerYUm])).toEqual([
      [-4_000, 1_000],
      [3_000, -2_000],
    ]);
    expect(second.placements[0]).toMatchObject({
      centerXUm: -4_000 + PASTE_STEP_UM,
      centerYUm: 1_000 - PASTE_STEP_UM,
    });
  });

  it("keeps the group's spacing", () => {
    const { placements } = pastePlacements(group, PIECE2_B);
    const [a, b] = placements;

    expect((b?.centerXUm ?? 0) - (a?.centerXUm ?? 0)).toBe(7_000);
    expect((b?.centerYUm ?? 0) - (a?.centerYUm ?? 0)).toBe(-3_000);
  });

  /** The drag's own bound: the whole group stops at the wall with its spacing intact. */
  it("stops the group at the window's edge rather than leaving it", () => {
    const atWall = copyPlacements(PIECE2_B, [
      placed(1, STEP, 25_000, -9_000),
      placed(2, STEP, 20_000, -5_000),
    ]);
    if (atWall === null) throw new Error("the fixture copies two placements");
    const { placements } = pastePlacements(atWall, PIECE2_B);

    expect(placements.map((at) => [at.centerXUm, at.centerYUm])).toEqual([
      [25_000, -9_000],
      [20_000, -5_000],
    ]);
  });

  it("moves a group that only one wall stops along the other axis", () => {
    const nearRight = copyPlacements(PIECE2_B, [placed(1, STEP, 24_500, 0)]);
    if (nearRight === null) throw new Error("the fixture copies one placement");

    expect(pastePlacements(nearRight, PIECE2_B).placements[0]).toMatchObject({
      centerXUm: 25_000,
      centerYUm: -PASTE_STEP_UM,
    });
  });

  it("does not push a mark already outside the window further out", () => {
    const outside = copyPlacements(PIECE2_B, [placed(1, STEP, 30_000, 0)]);
    if (outside === null) throw new Error("the fixture copies one placement");

    expect(pastePlacements(outside, PIECE2_B).placements[0]?.centerXUm).toBe(30_000);
  });
});

describe("which key means what", () => {
  const plain = { key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };

  it("reads Delete and Backspace as delete", () => {
    expect(placementKey({ ...plain, key: "Delete", code: "Delete" })).toBe("delete");
    expect(placementKey({ ...plain, key: "Backspace", code: "Backspace" })).toBe("delete");
  });

  it("reads Ctrl or Command with C and V as copy and paste", () => {
    expect(placementKey({ ...plain, key: "c", code: "KeyC", ctrlKey: true })).toBe("copy");
    expect(placementKey({ ...plain, key: "v", code: "KeyV", metaKey: true })).toBe("paste");
    expect(placementKey({ ...plain, key: "C", code: "KeyC", ctrlKey: true, shiftKey: true })).toBeNull();
  });

  /** A Korean IME in 한글 mode reports the jamo on that key, and the reader still pressed C. */
  it("goes by the physical key when an input method renames it", () => {
    expect(placementKey({ ...plain, key: "ㅊ", code: "KeyC", ctrlKey: true })).toBe("copy");
    expect(placementKey({ ...plain, key: "ㅍ", code: "KeyV", ctrlKey: true })).toBe("paste");
  });

  it("leaves every other key alone", () => {
    expect(placementKey({ ...plain, key: "c", code: "KeyC" })).toBeNull();
    expect(placementKey({ ...plain, key: "Delete", code: "Delete", ctrlKey: true })).toBeNull();
    expect(placementKey({ ...plain, key: "x", code: "KeyX", ctrlKey: true })).toBeNull();
    expect(placementKey({ ...plain, key: "v", code: "KeyV", ctrlKey: true, altKey: true })).toBeNull();
  });
});

describe("where the keys are someone else's", () => {
  const doc = new JSDOM(
    `<!doctype html><body>
      <input id="text"><textarea id="area"></textarea><select id="pick"></select>
      <div id="rich" contenteditable="true"></div>
      <dialog id="box" open><button id="inside">ok</button></dialog>
      <svg id="canvas"><g id="mark" role="button" tabindex="0"></g></svg>
      <button id="outside">x</button>
      <input id="radio" type="radio"><input id="tick" type="checkbox">
    </body>`,
  ).window.document;
  const at = (id: string) => doc.getElementById(id);

  it("is a text box, a select, editable text or anything inside a dialog", () => {
    for (const id of ["text", "area", "pick", "rich", "inside"]) expect(isTypingTarget(at(id))).toBe(true);
  });

  /** Choosing a Job is a radio, and the reader's next key is for the window that Job now shows. */
  it("is not the drawing, a plain button, a radio or a checkbox, or the page", () => {
    for (const id of ["mark", "outside", "radio", "tick"]) expect(isTypingTarget(at(id))).toBe(false);
    expect(isTypingTarget(doc.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
