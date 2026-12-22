import { describe, expect, it } from "vitest";
import { requireWindow } from "./cassette";
import {
  PX_PER_MM,
  bandHolds,
  bandRect,
  canvasBand,
  canvasFrame,
  canvasPointMm,
  chipFill,
  chipRect,
  dropPointUm,
  DRAG_GRID_UM,
  heldMoveUm,
  jobAccent,
  jobAccentInk,
  markerCross,
  placementCentre,
  placementRect,
  xTicks,
  yTicks,
} from "./loading-canvas";

/**
 * The builder's drawing, against the convention the spec states in prose.
 *
 * `X는 위아래 변 모두에 1mm 간격이고, 모든 눈금이 창 안쪽으로 회색 점선을 뻗습니다.
 * 5mm 배수와 0만 바깥쪽으로 실선과 +5mm 꼴 라벨을 더 답니다. Y는 왼쪽 변에만 1mm
 * 간격이고 안쪽으로만 뻗으며 라벨이 없습니다.` Four answers per tick, two edges,
 * an asymmetry between the axes, and no way to check any of it from a
 * screenshot.
 */

const PIECE1_A = requireWindow("piece1", "A");
const PIECE2_A = requireWindow("piece2", "A");
const PIECE2_B = requireWindow("piece2", "B");

describe("the window frame", () => {
  it("centres the window's own rectangle on the origin", () => {
    const frame = canvasFrame(PIECE2_B);
    expect(frame.widthMm).toBe(50);
    expect(frame.heightMm).toBe(18);
    expect(frame.leftMm).toBe(-25);
    expect(frame.topMm).toBe(-9);
  });

  /**
   * The one figure a reader of the stylesheet has to be able to recompute: the
   * two-column rule says the canvas column is 684px before the forms get
   * anything, and this is where that number comes from.
   */
  it("is 684px across for every chip window of both cassettes", () => {
    for (const win of [PIECE1_A, PIECE2_A, PIECE2_B]) {
      expect(canvasFrame(win).widthPx).toBe((50 + 3.5 * 2) * PX_PER_MM);
      expect(canvasFrame(win).widthPx).toBe(684);
    }
  });

  it("leaves the same room above and below, for the outward arms and their labels", () => {
    const frame = canvasFrame(PIECE2_B);
    expect(frame.heightPx).toBe((18 + (3 + 3.5) * 2) * PX_PER_MM);
  });

  /**
   * THE SAME LETTER IS A DIFFERENT WINDOW ON EACH CASSETTE, which is the thing
   * the whole module exists so a drawing cannot get wrong. `piece1에서 8mm,
   * piece2에서 28mm`.
   */
  it("draws A at the height its own cassette gives it", () => {
    expect(canvasFrame(PIECE1_A).heightMm).toBe(8);
    expect(canvasFrame(PIECE2_A).heightMm).toBe(28);
    expect(canvasFrame(PIECE1_A).heightPx).not.toBe(canvasFrame(PIECE2_A).heightPx);
  });
});

describe("the X ruler", () => {
  const ticks = xTicks(PIECE2_B);

  it("puts one tick per millimetre on both horizontal edges", () => {
    expect(ticks.filter((tick) => tick.edge === "top")).toHaveLength(51);
    expect(ticks.filter((tick) => tick.edge === "bottom")).toHaveLength(51);
    expect(ticks.map((tick) => tick.mm)).toContain(-25);
    expect(ticks.map((tick) => tick.mm)).toContain(25);
  });

  it("gives every tick an inward arm", () => {
    expect(ticks.filter((tick) => tick.innerMm <= 0)).toEqual([]);
  });

  it("gives an outward arm and a label to the 5mm multiples and to nothing else", () => {
    for (const tick of ticks) {
      expect(tick.outerMm > 0).toBe(tick.mm % 5 === 0);
      expect(tick.label !== null).toBe(tick.mm % 5 === 0);
    }
  });

  it("writes the sign into the label and says `0mm` without one", () => {
    const top = ticks.filter((tick) => tick.edge === "top");
    expect(top.find((tick) => tick.mm === 0)?.label).toBe("0mm");
    expect(top.find((tick) => tick.mm === 5)?.label).toBe("+5mm");
    expect(top.find((tick) => tick.mm === -5)?.label).toBe("-5mm");
  });

  /**
   * The inward arm runs down the screen on the top edge and up on the bottom
   * one, which is the whole difference between the two rows and the one thing a
   * component could spell backwards.
   */
  it("points each edge's inward arm into the window", () => {
    const frame = canvasFrame(PIECE2_B);
    const top = ticks.find((tick) => tick.edge === "top" && tick.mm === 0);
    const bottom = ticks.find((tick) => tick.edge === "bottom" && tick.mm === 0);
    expect(top?.edgeMm).toBe(frame.topMm);
    expect(top?.inward).toBe(1);
    expect(bottom?.edgeMm).toBe(frame.topMm + frame.heightMm);
    expect(bottom?.inward).toBe(-1);
  });

  it("draws the origin's tick heaviest on both arms", () => {
    const zero = ticks.find((tick) => tick.mm === 0);
    const five = ticks.find((tick) => tick.mm === 5);
    const one = ticks.find((tick) => tick.mm === 1);
    expect(zero?.innerStroke).toBeGreaterThan(five?.innerStroke ?? 0);
    expect(five?.innerStroke).toBeGreaterThan(one?.innerStroke ?? 0);
    expect(zero?.outerMm).toBeGreaterThan(five?.outerMm ?? 0);
  });
});

describe("the Y ruler", () => {
  it("runs one tick per millimetre and carries no label or outward arm", () => {
    const ticks = yTicks(PIECE2_B);
    expect(ticks).toHaveLength(19);
    expect(ticks.map((tick) => tick.mm)).toContain(0);
    // The type is narrower than XTick on purpose, so an outward arm or a label
    // is unwritable here rather than absent.
    expect(Object.keys(ticks[0])).toEqual(["mm", "innerMm", "innerStroke"]);
  });

  it("follows the window's own height", () => {
    expect(yTicks(PIECE1_A)).toHaveLength(9);
    expect(yTicks(PIECE2_A)).toHaveLength(29);
  });
});

describe("what the window holds", () => {
  it("fills the window's height with a chip and leaves only the horizontal pair to the chip", () => {
    const box = chipRect(PIECE2_B, { widthUm: 22_000, centerXUm: 0 });
    expect(box).toEqual({ x: -11, y: -9, width: 22, height: 18 });
  });

  it("lets a 22mm chip overhang an 18mm window, which is how two of them sit in it", () => {
    const box = chipRect(PIECE2_B, { widthUm: 22_000, centerXUm: 0 });
    expect(box.width).toBeGreaterThan(canvasFrame(PIECE2_B).heightMm);
  });

  it("moves a chip along the window with its centre-x", () => {
    expect(chipRect(PIECE2_B, { widthUm: 22_000, centerXUm: 5_000 }).x).toBe(-6);
  });

  /**
   * THE ONE SIGN CHANGE IN THE MODULE. A placement's `center_y_um` grows upward
   * and SVG's y grows down, so a pattern placed above the origin has to come out
   * with a smaller y than one placed below it.
   */
  it("flips the y axis, so a placement above the origin is drawn above it", () => {
    const above = placementRect(
      { centerXUm: 0, centerYUm: 4_000 },
      { widthUm: 2_000, heightUm: 2_000 },
    );
    const below = placementRect(
      { centerXUm: 0, centerYUm: -4_000 },
      { widthUm: 2_000, heightUm: 2_000 },
    );
    expect(above.y).toBe(-5);
    expect(below.y).toBe(3);
    expect(above.y).toBeLessThan(below.y);
    expect(placementCentre({ centerXUm: 0, centerYUm: 4_000 })).toEqual({
      x: 0,
      y: -4,
    });
  });

  it("centres a placement's box on its own coordinate", () => {
    const box = placementRect(
      { centerXUm: 1_000, centerYUm: 0 },
      { widthUm: 4_000, heightUm: 2_000 },
    );
    expect(box.x + box.width / 2).toBe(1);
    expect(box.y + box.height / 2).toBe(0);
  });
});

describe("the two inks", () => {
  it("rotates the hue so neighbours in a list never share one", () => {
    expect(chipFill(0)).toBe("hsl(0, 55%, 94%)");
    expect(chipFill(1)).toBe("hsl(47, 55%, 94%)");
    expect(jobAccent(1)).toBe("hsl(47, 65%, 45%)");
  });

  it("gives a chip a pale fill and a Job a readable one, off the same hue", () => {
    for (const index of [0, 3, 7, 12]) {
      expect(chipFill(index).replace("55%, 94%", "65%, 45%")).toBe(jobAccent(index));
    }
  });
});

/**
 * THE DROP, WHICH IS THE GESTURE THE OWNER ASKED FOR TURNED INTO A COORDINATE.
 *
 * `오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고 (별도의 배치버튼 없음)`. The
 * box is what the browser measured for the SVG, so these cases are the arithmetic
 * between a `clientX/clientY` and the pair that gets stored.
 *
 * The frame of `piece2` window B is 57 by 31 millimetres of viewBox around an
 * 50-by-18 window: 3.5mm of margin each side horizontally, and 3mm of ruler plus
 * 3.5mm of margin each side vertically. A 570-by-310 box therefore renders at
 * exactly 10px per millimetre, which is what keeps these numbers readable.
 */
/**
 * THE ALIGNMENT CROSSES, WHICH THE DRAWING SHOWS AND THE BEAM NEVER WRITES.
 * `마커 길이를 1500um, 폭 5um로 두면 크기가 3000um x 3000um 영역인 십자 마크가
 * 생성되는 식임.`
 */
describe("one alignment marker as a cross", () => {
  const BASE = { armUm: 1500, widthUm: 5 };

  it("puts the arms an arm's length each way from the centre", () => {
    const cross = markerCross(BASE, { xUm: -9000, yUm: 6000 });

    expect(cross.x).toBe(-9);
    expect(cross.armMm).toBe(1.5);
    // 3000 µm across, which is twice the arm, and the figure the owner quoted.
    expect(cross.armMm * 2).toBe(3);
  });

  /* The same sign change the chips and the placements get, and the reason is
     the same: a window's y grows upward and SVG's grows down. */
  it("flips y, so a marker above the centre is drawn above it", () => {
    expect(markerCross(BASE, { xUm: 0, yUm: 6000 }).y).toBe(-6);
    expect(markerCross(BASE, { xUm: 0, yUm: -6000 }).y).toBe(6);
    // -0 AT THE ORIGIN AND NOT 0, which is what `placementCentre` has always
    // answered there for the same reason: `-(0 / 1000)` is a negative zero. SVG
    // draws it where 0 is, so this is recorded as the convention rather than
    // special-cased in one of the two functions that flip this axis.
    expect(Object.is(markerCross(BASE, { xUm: 0, yUm: 0 }).y, -0)).toBe(true);
  });

  /* THE ONE FIGURE ON THIS DRAWING THAT IS NOT TO SCALE, and the case exists so
     that nobody reads the clamp as a rounding bug. 5 µm is 0.06 px at 12 px per
     mm, so an honest stroke is a marker nobody can see. */
  it("clamps a stroke thinner than the finest line the drawing draws", () => {
    expect(markerCross({ armUm: 1500, widthUm: 5 }, { xUm: 0, yUm: 0 }).strokeMm).toBe(0.06);
    expect(markerCross({ armUm: 1500, widthUm: 40 }, { xUm: 0, yUm: 0 }).strokeMm).toBe(0.06);
    expect(markerCross({ armUm: 1500, widthUm: 60 }, { xUm: 0, yUm: 0 }).strokeMm).toBe(0.06);
  });

  it("draws a wide marker at its own width", () => {
    expect(markerCross({ armUm: 1500, widthUm: 200 }, { xUm: 0, yUm: 0 }).strokeMm).toBe(0.2);
  });

  it("holds the arm length wherever the marker sits", () => {
    const corner = markerCross({ armUm: 250, widthUm: 5 }, { xUm: 8000, yUm: -5500 });

    expect(corner).toEqual({
      x: 8,
      y: 5.5,
      armMm: 0.25,
      strokeMm: 0.06,
      letterX: 8.6,
      letterY: 4.9,
    });
  });

  /* THE LETTER IS INSIDE ITS OWN QUADRANT AND NOT ON AN ARM, at every arm length
     a reader may type. A fraction of the arm would put the letter across the
     centre of a short marker, which is the version this replaced. */
  it("puts the letter clear of both arms whatever the arm length", () => {
    for (const armUm of [100, 250, 1500, 9000]) {
      const cross = markerCross({ armUm, widthUm: 5 }, { xUm: 0, yUm: 0 });
      expect(cross.letterX, `arm ${armUm}`).toBeGreaterThan(cross.x);
      expect(cross.letterY, `arm ${armUm}`).toBeLessThan(cross.y);
    }
  });
});

describe("where a dropped pattern lands", () => {
  const BOX = { x: 0, y: 0, width: 570, height: 310 };

  it("puts the window's centre at the drawing's centre", () => {
    expect(dropPointUm(PIECE2_B, BOX, 285, 155)).toEqual({ centerXUm: 0, centerYUm: 0 });
  });

  it("reads a millimetre of screen as a millimetre of cassette", () => {
    // 10mm right of centre and 5mm below it, at the 10px/mm this box renders at.
    expect(dropPointUm(PIECE2_B, BOX, 385, 205)).toEqual({
      centerXUm: 10_000,
      centerYUm: -5_000,
    });
  });

  /**
   * THE SIGN. A window's `center_y_um` grows upward and the screen's y grows
   * down, so a drop in the drawing's upper half has to come out positive.
   */
  it("flips y, so dropping above the middle is a positive centre-y", () => {
    expect(dropPointUm(PIECE2_B, BOX, 285, 105).centerYUm).toBe(5_000);
    expect(dropPointUm(PIECE2_B, BOX, 285, 205).centerYUm).toBe(-5_000);
  });

  it("measures from the box's own corner, so a scrolled drawing is not offset", () => {
    expect(dropPointUm(PIECE2_B, { ...BOX, x: 100, y: 40 }, 385, 195)).toEqual({
      centerXUm: 0,
      centerYUm: 0,
    });
  });

  /**
   * THE SCALE COMES OFF THE BOX AND NOT OFF `PX_PER_MM`, which is what makes the
   * same gesture right at every width. The stylesheet lets the drawing take the
   * column's slack, so at 1440 it renders at about 14.3px per millimetre rather
   * than the 12 the constant names.
   */
  it("works at any rendered width, because the scale is the box's", () => {
    const wide = { x: 0, y: 0, width: 1140, height: 620 };
    expect(dropPointUm(PIECE2_B, wide, 770, 310)).toEqual({
      centerXUm: 10_000,
      centerYUm: 0,
    });
    expect(PX_PER_MM).toBe(12);
  });

  /**
   * CLAMPED, BECAUSE THE DRAWING IS BIGGER THAN THE WINDOW. There is 3.5mm of
   * margin and 3mm of ruler outside the rectangle, so a reader can let go over a
   * tick label, and a coordinate outside the window is one the machine cannot
   * shoot. The nearest point inside is where they were aiming.
   */
  it("clamps a drop outside the window to the window's own edge", () => {
    expect(dropPointUm(PIECE2_B, BOX, 5, 5)).toEqual({
      centerXUm: -25_000,
      centerYUm: 9_000,
    });
    expect(dropPointUm(PIECE2_B, BOX, 565, 305)).toEqual({
      centerXUm: 25_000,
      centerYUm: -9_000,
    });
  });

  it("clamps to each window's own size, so piece1 A is not piece2 B", () => {
    const tall = dropPointUm(PIECE1_A, BOX, 5, 5);
    expect(tall.centerYUm).toBe(PIECE1_A.heightUm / 2);
    expect(tall.centerYUm).not.toBe(9_000);
  });

  /**
   * THE GRID, WHICH IS WHAT THE POINTER'S OWN NOISE IS WORTH. `드래그드롭 배치
   * 시에 단위는 100um 단위로 움직여 다니게 해줘.` This box renders at 10 px per
   * millimetre, so one screen pixel is 100 µm and a pointer cannot ask for
   * anything finer than one grid step anyway. Measured before the grid existed,
   * a release aimed at the centre stored `(0, 73)`.
   */
  it("snaps to the 100µm grid, so a pointer's half pixel is not a coordinate", () => {
    expect(dropPointUm(PIECE2_B, BOX, 288.7, 157.3)).toEqual({
      centerXUm: 400,
      centerYUm: -200,
    });
    for (const at of [
      dropPointUm(PIECE2_B, BOX, 285.4, 155.4),
      dropPointUm(PIECE2_B, BOX, 301.9, 148.2),
      dropPointUm(PIECE2_B, { x: 0, y: 0, width: 1140, height: 620 }, 771, 313),
    ]) {
      // `Math.abs`, because `-200 % 100` is `-0` and `toBe` is `Object.is`.
      expect(Math.abs(at.centerXUm % DRAG_GRID_UM), JSON.stringify(at)).toBe(0);
      expect(Math.abs(at.centerYUm % DRAG_GRID_UM), JSON.stringify(at)).toBe(0);
    }
  });

  /**
   * ROUNDED AND NOT TRUNCATED, in both directions and on both sides of zero. A
   * floor would bias every drag down and left by half a step, which is 50 µm the
   * reader did not ask for and would never see as an error.
   */
  it("rounds to the nearer grid line rather than towards the origin", () => {
    // 10px/mm, so 6px right of centre is 600µm and 4px is 400µm.
    expect(dropPointUm(PIECE2_B, BOX, 285 + 6.4, 155).centerXUm).toBe(600);
    expect(dropPointUm(PIECE2_B, BOX, 285 - 6.4, 155).centerXUm).toBe(-600);
    expect(dropPointUm(PIECE2_B, BOX, 285 + 4.4, 155).centerXUm).toBe(400);
    expect(dropPointUm(PIECE2_B, BOX, 285 - 4.4, 155).centerXUm).toBe(-400);
  });

  /**
   * THE WINDOW'S EDGE OUTRANKS THE GRID, which is the order inside `gridUm`. It
   * cannot be seen on a cassette whose windows are whole millimetres, so it is
   * stated against a window of the size that would show it rather than left for
   * somebody to reverse.
   */
  it("never answers a coordinate outside the window, grid or no grid", () => {
    const odd = { ...PIECE2_B, widthUm: 50_050, heightUm: 18_050 };
    const far = dropPointUm(odd, BOX, 10_000, 10_000);
    expect(far.centerXUm).toBeLessThanOrEqual(odd.widthUm / 2);
    expect(far.centerYUm).toBeGreaterThanOrEqual(-odd.heightUm / 2);
  });

  /**
   * A box of no width is a drawing that has not been laid out yet, which is what
   * `getBoundingClientRect` answers for a `display: none` ancestor. The origin is
   * the only honest answer and it must not be NaN, because NaN fails the
   * command's schema and the drop would read as a server refusal.
   */
  it("answers the origin rather than NaN for an unlaid-out drawing", () => {
    expect(dropPointUm(PIECE2_B, { x: 0, y: 0, width: 0, height: 0 }, 40, 40)).toEqual({
      centerXUm: 0,
      centerYUm: 0,
    });
  });
});

/**
 * THE BAND THAT CHOOSES PATTERNS, and the one claim worth a sweep: which of the
 * three candidate rules a reader can actually use on a drawing whose patterns
 * are wider than the window they sit in.
 *
 * The figures in `bandHolds`'s own block were measured in the browser on eight
 * drawn marks. These are the same three rules over the same shapes as
 * arithmetic, so the choice cannot be quietly reversed by somebody who has only
 * the code in front of them.
 */
describe("which placements a selection band catches", () => {
  const BOX = { x: 0, y: 0, width: 570, height: 310 };
  /** A 21 mm pattern, which is what the owner's own layouts measure. */
  const WIDE = { widthUm: 21_000, heightUm: 21_000 };
  const at = (centerXUm: number, centerYUm: number) => ({ centerXUm, centerYUm });

  it("sorts its corners, so a band dragged up and left is the same region", () => {
    const down = canvasBand({ x: -10, y: -4 }, { x: 6, y: 5 });
    const up = canvasBand({ x: 6, y: 5 }, { x: -10, y: -4 });

    expect(up).toEqual(down);
    expect(bandRect(down)).toEqual({ x: -10, y: -4, width: 16, height: 9 });
  });

  it("holds a placement whose centre is inside it, on either side of the flip", () => {
    // y grows upward in the window and downward in the drawing, so a band over
    // the drawing's TOP half holds a positive centre-y.
    const upper = canvasBand({ x: -25, y: -9 }, { x: 25, y: 0 });

    expect(bandHolds(upper, at(0, 5_000))).toBe(true);
    expect(bandHolds(upper, at(0, -5_000))).toBe(false);
  });

  it("holds a placement on its own edge, so a band drawn through a centre catches it", () => {
    const band = canvasBand({ x: -20, y: -6 }, { x: -8, y: 6 });

    expect(bandHolds(band, at(-20_000, 6_000))).toBe(true);
    expect(bandHolds(band, at(-8_000, -6_000))).toBe(true);
  });

  /**
   * THE SWEEP THE BROWSER MEASURED, AS THREE PREDICATES. A band over the left
   * quarter of a 50 mm window, against five 21 mm patterns spread across it.
   * Crossing catches the ones centred at the far right because a 21 mm box
   * reaches 10.5 mm each way; enclosing catches none of them because no band
   * inside an 18 mm window is 21 mm tall.
   */
  it("is the only one of the three rules that answers the band a reader drew", () => {
    const band = canvasBand({ x: -26, y: -9 }, { x: -14, y: 9 });
    const centres = [
      at(-20_000, 6_000),
      at(-20_000, -6_000),
      at(-8_000, 6_000),
      at(-8_000, -6_000),
      at(12_345.678, 2_345.678),
    ];
    const boxes = centres.map((centre) => placementRect(centre, WIDE));

    const crossing = boxes.filter(
      (box) =>
        box.x <= band.x1 &&
        band.x0 <= box.x + box.width &&
        box.y <= band.y1 &&
        band.y0 <= box.y + box.height,
    );
    const enclosing = boxes.filter(
      (box) =>
        band.x0 <= box.x &&
        box.x + box.width <= band.x1 &&
        band.y0 <= box.y &&
        box.y + box.height <= band.y1,
    );

    expect(crossing).toHaveLength(4);
    expect(enclosing).toHaveLength(0);
    expect(centres.filter((centre) => bandHolds(band, centre))).toEqual([
      centres[0],
      centres[1],
    ]);
  });

  it("reads a pointer without snapping it, so a band edge is where the hand put it", () => {
    // 10px/mm on this box. Half a grid step right of the centre line.
    expect(canvasPointMm(PIECE2_B, BOX, 285 + 0.5, 155).x).toBeCloseTo(0.05, 6);
    expect(dropPointUm(PIECE2_B, BOX, 285 + 0.5, 155).centerXUm).toBe(100);
  });
});

/**
 * WHAT A DRAG MOVES, AND THE DEFECT THE OWNER FOUND IN IT.
 *
 * `현재 배치된 위치에서 출발하는게 아닌것같어.` The first case here is the one the
 * replaced code fails: it asked `dropPointUm` where the cursor was and stored
 * that as the centre, so a pattern grabbed by its edge jumped by the distance
 * from that edge to its centre and then started following. Measured in the
 * browser at 10.5 mm on a 21 mm pattern, which is 143 screen pixels.
 */
describe("how far a dragged group travels", () => {
  const BOX = { x: 0, y: 0, width: 570, height: 310 };
  const at = (centerXUm: number, centerYUm: number) => ({ centerXUm, centerYUm });
  /** 10 px to a millimetre on this box, which is the scale every figure below is in. */
  const px = (dx: number, dy: number) => ({ clientX: 285 + dx, clientY: 155 + dy });

  /**
   * THE PASS CONDITION, AND IT IS ABOUT TRAVEL RATHER THAN POSITION. The centre
   * moves as far as the pointer moved, whichever part of the mark was held. The
   * grid is the only difference, and it can only ever be less than half a step.
   */
  it("moves the centre by the pointer's own travel, wherever the mark was grabbed", () => {
    const mark = at(-20_000, 6_000);

    for (const grab of [px(0, 0), px(-105, -50), px(100, 70)]) {
      const moved = heldMoveUm(PIECE2_B, BOX, grab, { clientX: grab.clientX + 73, clientY: grab.clientY }, mark, [mark]);

      expect(moved.dyUm, `grabbed at ${grab.clientX}`).toBe(0);
      expect(Math.abs(moved.dxUm - 7_300), `grabbed at ${grab.clientX}`).toBeLessThanOrEqual(
        DRAG_GRID_UM / 2,
      );
    }
  });

  it("snaps the grabbed mark's own landing to the grid", () => {
    const mark = at(12_345.678, 2_345.678);
    const moved = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(50, 0), mark, [mark]);

    expect((mark.centerXUm + moved.dxUm) % DRAG_GRID_UM).toBe(0);
  });

  /**
   * THE WHOLE POINT OF A GROUP MOVE. `묶음 이동이 모양을 망가뜨리면 그건
   * 이동이 아닙니다.` Two patterns half a grid step apart land half a grid step
   * apart, where snapping each centre would have put them in the same place.
   */
  it("keeps every gap in the group exactly as it was", () => {
    const held = at(0, 0);
    const near = at(50, 0);
    const far = at(12_345.678, 2_345.678);
    const moving = [held, near, far];

    const moved = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(70, -30), held, moving);
    const after = moving.map((mark) =>
      at(mark.centerXUm + moved.dxUm, mark.centerYUm + moved.dyUm),
    );

    expect(after[1].centerXUm - after[0].centerXUm).toBe(50);
    expect(after[2].centerXUm - after[0].centerXUm).toBe(12_345.678);
    expect(after[2].centerYUm - after[0].centerYUm).toBe(2_345.678);
  });

  /** A typed third decimal belongs to the pattern, not to the gesture that carried it. */
  it("leaves a typed third decimal on every mark it did not grab", () => {
    const held = at(0, 0);
    const typed = at(12_345.678, 2_345.678);
    const moved = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(70, 0), held, [held, typed]);

    expect((typed.centerXUm + moved.dxUm) % 1).toBeCloseTo(0.678, 6);
  });

  /**
   * THE GROUP STOPS AT THE WALL WITH ITS SHAPE INTACT, which is the one place a
   * clamp is allowed to touch a group move at all. Per-mark clamping is a
   * per-mark correction and that is a changed arrangement.
   */
  it("shrinks the travel until every mark it carries is inside the window", () => {
    const held = at(0, 0);
    const edge = at(24_000, 0);
    const moved = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(400, 0), held, [held, edge]);

    expect(edge.centerXUm + moved.dxUm).toBeLessThanOrEqual(PIECE2_B.widthUm / 2);
    expect(moved.dxUm).toBe(1_000);
  });

  /**
   * THE SECOND HALF OF THE OWNER'S DEFECT. A centre typed outside the window --
   * which the parameters dialog takes, because its schema is `finite` and
   * nothing else -- used to be pulled inside the moment it was grabbed. Measured
   * on the deployed build: a pattern centred 12000 µm up in an 18 mm window came
   * back at 9000 after a drag with no downward travel at all.
   */
  it("never pushes a mark further out, and never drags one in that was already out", () => {
    const outside = at(4_000, 12_000);
    const still = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(60, 0), outside, [outside]);

    expect(still.dyUm).toBe(0);
    expect(outside.centerYUm + still.dyUm).toBe(12_000);

    // And it may come back in, because inward is never the direction that is refused.
    const inward = heldMoveUm(PIECE2_B, BOX, px(0, 0), px(0, 40), outside, [outside]);
    expect(inward.dyUm).toBeLessThan(0);
  });

  /**
   * ONE MARK IS THE SAME RULE AS MANY, which is what keeps the single drag and
   * the group drag from drifting apart. With one mark held and nothing else
   * carried, the landing is `dropPointUm`'s own answer for a pointer sitting on
   * that mark's centre.
   */
  it("agrees with a plain drop when one mark is held by its own centre", () => {
    const mark = at(-8_000, 6_000);
    const centre = placementCentre(mark);
    // Where that centre is on screen, at this box's 10px per millimetre.
    const grab = { clientX: 285 + centre.x * 10, clientY: 155 + centre.y * 10 };
    const moved = heldMoveUm(PIECE2_B, BOX, grab, { clientX: grab.clientX + 37, clientY: grab.clientY - 21 }, mark, [mark]);

    expect({
      centerXUm: mark.centerXUm + moved.dxUm,
      centerYUm: mark.centerYUm + moved.dyUm,
    }).toEqual(dropPointUm(PIECE2_B, BOX, grab.clientX + 37, grab.clientY - 21));
  });
});

/**
 * THE LETTER ON A CHOSEN PLACEMENT'S DISC HAS TO BE READABLE FOR EVERY Job, and
 * the reason this is a test rather than a constant is that `jobAccent` turns the
 * hue while holding HSL lightness still. HSL lightness is not luminance: the
 * same 45% is a red at 0.125 and a yellow-green at 0.394, so one fixed reversal
 * colour serves some Jobs and fails others. The threshold here is the full 4.5:1
 * rather than the 3:1 large text would allow, because the letter is 1.4 user
 * units and the drawing is zoomed by whatever width the reader's screen is.
 */
describe("the ink a chosen placement's letter is reversed in", () => {
  /** Computed from the colour string rather than from the index, so this does not re-run the implementation. */
  const luminanceOf = (hsl: string): number => {
    const [hue, saturation, lightness] = [...hsl.matchAll(/-?[\d.]+/g)].map((hit) =>
      Number(hit[0]),
    ) as [number, number, number];
    const s = saturation / 100;
    const l = lightness / 100;
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
    const base = l - chroma / 2;
    const parts = [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second],
    ][Math.floor(hue / 60) % 6] as [number, number, number];
    const lit = (part: number) =>
      part + base <= 0.03928 ? (part + base) / 12.92 : ((part + base + 0.055) / 1.055) ** 2.4;
    return 0.2126 * lit(parts[0]) + 0.7152 * lit(parts[1]) + 0.0722 * lit(parts[2]);
  };
  const inkLuminance: Record<string, number> = { "#ffffff": 1, "#1d1d1f": 0.0168 };

  const contrastAt = (index: number): number => {
    const ground = luminanceOf(jobAccent(index));
    const ink = inkLuminance[jobAccentInk(index)];
    expect(ink).toBeDefined();
    const [high, low] = ground > ink ? [ground, ink] : [ink, ground];
    return (high + 0.05) / (low + 0.05);
  };

  it("clears 4.5:1 for more Jobs than a loading ever has", () => {
    // Eight is already past what the screen is built for; the owner's loadings
    // run two and three.
    for (let index = 0; index < 8; index += 1) {
      expect(contrastAt(index)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("never falls below 4.19:1, which is where the hue wheel's worst point is", () => {
    const floors = Array.from({ length: 40 }, (_unused, index) => contrastAt(index));
    expect(Math.min(...floors)).toBeGreaterThanOrEqual(4.19);
    // Pinned so that a change to `jobAccent`'s saturation or lightness has to
    // come past this line rather than quietly lowering the floor. 4.5:1 is not
    // reachable for every hue by either ink: a ground at luminance 0.215 is
    // 3.96:1 from both black and white, and no choice between two colours beats
    // that. The letter is bold and renders at 19px at 1440, which is large text,
    // where the threshold is 3:1.
    expect(Math.min(...floors)).toBeLessThan(4.25);
  });

  it("picks the better of the two rather than one of them always", () => {
    const inks = new Set(
      Array.from({ length: 40 }, (_unused, index) => jobAccentInk(index)),
    );
    // Both appear, which is the whole reason the choice is computed. A run that
    // answered one colour for every hue would pass the threshold test above only
    // by luck and would be a constant wearing a function's clothes.
    expect([...inks].sort()).toEqual(["#1d1d1f", "#ffffff"]);
  });

  it("agrees with the two figures its docblock names", () => {
    // `hsl(0, 65%, 45%)`, the first Job's red, and `hsl(94, 65%, 45%)`, which is
    // index 2 and the yellow-green that sent a white letter to 2.4:1.
    expect(jobAccent(0)).toBe("hsl(0, 65%, 45%)");
    expect(luminanceOf(jobAccent(0))).toBeCloseTo(0.125, 2);
    expect(jobAccent(2)).toBe("hsl(94, 65%, 45%)");
    expect(luminanceOf(jobAccent(2))).toBeCloseTo(0.397, 2);
    expect(jobAccentInk(0)).toBe("#ffffff");
    expect(jobAccentInk(2)).toBe("#1d1d1f");
  });
});
