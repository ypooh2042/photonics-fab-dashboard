import type { CassetteWindow } from "./cassette";

/**
 * THE WINDOW CANVAS, AS NUMBERS. Everything the builder's drawing is, except the
 * SVG elements themselves.
 *
 * It is here rather than inside the component for the reason block-drag.ts gives
 * about a drop: the rule can then be read and tested without a browser, and the
 * component is left spelling elements. The ruler is the part that earns it. Its
 * convention is a table with four answers per tick and the spec states it in
 * prose -- `X는 위아래 변 모두에 1mm 간격이고, 모든 눈금이 창 안쪽으로 회색 점선을
 * 뻗습니다. 5mm 배수와 0만 바깥쪽으로 실선과 +5mm 꼴 라벨을 더 답니다. Y는 왼쪽
 * 변에만 1mm 간격이고 안쪽으로만 뻗으며 라벨이 없습니다.` -- so a sweep over the
 * table is the only way to check the prose was followed.
 *
 * THE Y AXIS IS FLIPPED HERE AND NOWHERE ELSE. A window's origin is its centre
 * and `center_y_um` grows upward, which is the direction SVG's y does not go.
 * `placementRect` is the one place that sign changes, so a reader looking for it
 * has one place to look and a component cannot flip it a second time.
 *
 * It imports the window type and nothing else, so it is safe in a client bundle
 * and the drawing comes off the same figures the refusals do.
 */

const UM_PER_MM = 1000;

/** 1 mm of cassette is 12 px of screen, which is the old builder's scale. */
export const PX_PER_MM = 12;

/** Clear space around the window's own rectangle, so a chip's name has somewhere to sit. */
const MARGIN_MM = 3.5;

/** How far a tick's outward arm and its label may reach past an edge. */
const OUTSIDE_MM = 3;

/** The drawing's own box, in millimetres of cassette and in pixels of screen. */
export interface CanvasFrame {
  readonly viewBox: string;
  readonly widthPx: number;
  readonly heightPx: number;
  /** The window's rectangle, which every other figure here is measured against. */
  readonly leftMm: number;
  readonly topMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
}

export function canvasFrame(win: CassetteWindow): CanvasFrame {
  const widthMm = win.widthUm / UM_PER_MM;
  const heightMm = win.heightUm / UM_PER_MM;
  const leftMm = -widthMm / 2;
  const topMm = -heightMm / 2;
  const spanX = widthMm + MARGIN_MM * 2;
  const spanY = heightMm + (OUTSIDE_MM + MARGIN_MM) * 2;
  return {
    viewBox: `${leftMm - MARGIN_MM} ${topMm - OUTSIDE_MM - MARGIN_MM} ${spanX} ${spanY}`,
    widthPx: spanX * PX_PER_MM,
    heightPx: spanY * PX_PER_MM,
    leftMm,
    topMm,
    widthMm,
    heightMm,
  };
}

/**
 * One tick of the X ruler.
 *
 * `inner` is the grey dashed arm, which every tick has and which always points
 * into the window. `outer` is the solid arm and its label, which only a 5 mm
 * multiple has and which always points away. A tick at 0 is the boldest of
 * either kind.
 */
export interface XTick {
  readonly mm: number;
  readonly edge: "top" | "bottom";
  /** The edge's own y, so the component adds a length rather than deciding a direction. */
  readonly edgeMm: number;
  /** +1 where the inward arm runs down the screen, -1 where it runs up. */
  readonly inward: 1 | -1;
  readonly innerMm: number;
  readonly innerStroke: number;
  /** Zero on a tick with no outward arm, which is every tick that is not a 5 mm multiple. */
  readonly outerMm: number;
  readonly outerStroke: number;
  /** `0mm`, `+5mm`, `-5mm`. Null wherever `outerMm` is zero. */
  readonly label: string | null;
}

function xTickLabel(mm: number): string {
  if (mm === 0) return "0mm";
  return mm > 0 ? `+${mm}mm` : `${mm}mm`;
}

export function xTicks(win: CassetteWindow): readonly XTick[] {
  const frame = canvasFrame(win);
  const half = Math.round(frame.widthMm / 2);
  const ticks: XTick[] = [];
  for (let mm = -half; mm <= half; mm += 1) {
    const zero = mm === 0;
    const major = mm % 5 === 0;
    const shape = {
      mm,
      innerMm: zero ? 4 : major ? 3 : 1.5,
      innerStroke: zero ? 0.15 : major ? 0.1 : 0.06,
      outerMm: major ? (zero ? 3 : 2) : 0,
      outerStroke: zero ? 0.3 : 0.18,
      label: major ? xTickLabel(mm) : null,
    };
    // The top edge's inward arm runs down the screen and the bottom edge's runs
    // up, which is the whole difference between the two rows of ticks.
    ticks.push({ ...shape, edge: "top", edgeMm: frame.topMm, inward: 1 });
    ticks.push({
      ...shape,
      edge: "bottom",
      edgeMm: frame.topMm + frame.heightMm,
      inward: -1,
    });
  }
  return ticks;
}

/**
 * One tick of the Y ruler, on the left edge, pointing in.
 *
 * It carries no label and no outward arm, which is why it is a narrower type
 * than XTick rather than the same type with three nulls in it. The spec states
 * the asymmetry rather than leaving it to be derived.
 */
export interface YTick {
  readonly mm: number;
  readonly innerMm: number;
  readonly innerStroke: number;
}

export function yTicks(win: CassetteWindow): readonly YTick[] {
  const frame = canvasFrame(win);
  const half = Math.round(frame.heightMm / 2);
  const ticks: YTick[] = [];
  for (let mm = -half; mm <= half; mm += 1) {
    const zero = mm === 0;
    ticks.push({
      mm,
      innerMm: zero ? 3 : 1.5,
      innerStroke: zero ? 0.12 : 0.06,
    });
  }
  return ticks;
}

/** A rectangle in the drawing's own millimetre coordinates. */
export interface CanvasRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A chip's rectangle, which fills the window's height.
 *
 * `높이는 늘 window 전체라서 center_y가 없고 width_um과 center_x_um만 사용자
 * 것입니다`, so the height and the top edge are the window's and only the
 * horizontal pair is the chip's. A 22 mm chip in an 18 mm window overhangs on
 * purpose: `18mm 창에는 22mm 칩 두 장이 창 위아래로 걸쳐 앉습니다`.
 */
export function chipRect(
  win: CassetteWindow,
  chip: { widthUm: number; centerXUm: number },
): CanvasRect {
  const frame = canvasFrame(win);
  const widthMm = chip.widthUm / UM_PER_MM;
  return {
    x: chip.centerXUm / UM_PER_MM - widthMm / 2,
    y: frame.topMm,
    width: widthMm,
    height: frame.heightMm,
  };
}

/**
 * A placement's rectangle, centred on its own coordinate and as big as its
 * pattern's frame (lib/beta/pattern-frame.ts).
 *
 * THIS IS WHERE THE Y SIGN CHANGES. A placement sits somewhere inside the
 * window's height as well as along it, and its `center_y_um` grows upward while
 * SVG's y grows down.
 */
export function placementRect(
  placement: { centerXUm: number; centerYUm: number },
  frame: { widthUm: number; heightUm: number },
): CanvasRect {
  const widthMm = frame.widthUm / UM_PER_MM;
  const heightMm = frame.heightUm / UM_PER_MM;
  return {
    x: placement.centerXUm / UM_PER_MM - widthMm / 2,
    y: -(placement.centerYUm / UM_PER_MM) - heightMm / 2,
    width: widthMm,
    height: heightMm,
  };
}

/**
 * The finest line this drawing already draws, which is a minor ruler tick.
 *
 * It is the floor a marker's stroke is clamped to, and the clamp is the one
 * place on this drawing where a figure is not to scale. A marker is 5 µm across
 * by default, which at 12 px per mm is 0.06 px: a sixteenth of a screen pixel,
 * so an honest stroke is a marker nobody can see at any zoom this surface
 * offers. The length and the position stay exact to the micrometre, which is
 * what a reader is checking, and the exact width is in the dialog's own box.
 */
const MARKER_MIN_STROKE_MM = 0.06;

/**
 * How far into its own quadrant a marker's letter sits.
 *
 * A FIXED INSET AND NOT A FRACTION OF THE ARM, which is what keeps it clear of
 * the lines at every arm length a reader may type. The arms are hairlines along
 * the two axes, so anywhere strictly inside a quadrant is clear of both, and a
 * fraction of a 250 µm arm would put the 0.9mm letter across the centre.
 */
const MARKER_LETTER_INSET_MM = 0.6;

/**
 * ONE ALIGNMENT MARKER, AS A CROSS. `마커 길이를 1500um, 폭 5um로 두면 크기가
 * 3000um x 3000um 영역인 십자 마크가 생성되는 식임.`
 *
 * THE Y SIGN CHANGES IN `markerCentre`, which this calls, and that is the third
 * place in this file that it does, for the reason the other two give: a
 * window's y grows upward and SVG's grows down.
 *
 * IT TAKES `xUm`/`yUm` AND NOT `centerXUm`/`centerYUm`, which is not a spelling
 * choice. lib/beta/alignment-markers.ts holds why a marker and a placed pattern
 * are deliberately incompatible shapes, and this signature is one of the two
 * halves of that: `placementRect` cannot be handed a marker and this cannot be
 * handed a placement.
 */
export function markerCross(
  size: { readonly armUm: number; readonly widthUm: number },
  at: { readonly xUm: number; readonly yUm: number },
): {
  readonly x: number;
  readonly y: number;
  readonly armMm: number;
  readonly strokeMm: number;
  /** Where the letter goes: the cross's own upper-right quadrant, clear of both arms at any arm length. */
  readonly letterX: number;
  readonly letterY: number;
} {
  const { x, y } = markerCentre(at);
  return {
    x,
    y,
    armMm: size.armUm / UM_PER_MM,
    strokeMm: Math.max(size.widthUm / UM_PER_MM, MARKER_MIN_STROKE_MM),
    letterX: x + MARKER_LETTER_INSET_MM,
    letterY: y - MARKER_LETTER_INSET_MM,
  };
}

/** Where a marker's centre is drawn, in the drawing's millimetres. The y sign changes here, for `markerCross` and the preview's dots alike. */
export function markerCentre(at: { readonly xUm: number; readonly yUm: number }): {
  readonly x: number;
  readonly y: number;
} {
  return { x: at.xUm / UM_PER_MM, y: -(at.yUm / UM_PER_MM) };
}

/** Where a placement's slot letter is written, which is its own centre whether or not it has a rectangle. */
export function placementCentre(placement: { centerXUm: number; centerYUm: number }): {
  readonly x: number;
  readonly y: number;
} {
  return {
    x: placement.centerXUm / UM_PER_MM,
    y: -(placement.centerYUm / UM_PER_MM),
  };
}

/**
 * HOW FAR APART TWO POSITIONS A POINTER CAN ASK FOR ARE. `드래그드롭 배치 시에
 * 단위는 100um 단위로 움직여 다니게 해줘.`
 *
 * IT IS A PROPERTY OF THE GESTURE AND NOT OF THE COLUMN. A stored coordinate may
 * be any real number and a typed one carries three decimals of micrometre --
 * `물론 입력하는 경우엔 소수점 셋째 자리(um 기준)까지 표시할 수 있도록 하고` -- so
 * nothing pulls an existing figure onto this grid. What the grid answers is a
 * different question: a pointer is accurate to about a twelfth of a millimetre on
 * this drawing, so the digits under that are the instrument's noise rather than
 * the reader's intent. Measured before the grid existed, a drop aimed at the
 * window's exact centre stored `(0, 73)`, and the 73 is the drag tool's own
 * half-pixel.
 *
 * THE ROUNDING HAPPENS HERE AND NOWHERE ELSE, which is why the constant is not
 * exported to a component. A second round before the write or before the drawing
 * would move a figure already on the grid by a whole step at every boundary.
 */
export const DRAG_GRID_UM = 100;

/** The drawing's own rendered rectangle, which every pointer position here is measured against. */
export interface CanvasBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A POINTER AS A POSITION IN THE DRAWING'S OWN COORDINATES, which is the whole
 * of what the two gestures share.
 *
 * THE BOX IS THE SVG'S RENDERED ONE AND THE SCALE COMES OUT OF IT. The drawing
 * is `inline-size: 100%` with `block-size: auto`, so the browser keeps the
 * viewBox's ratio and one scale answers both axes; reading it off the box rather
 * than off `PX_PER_MM` is what makes this right at every width, including the
 * sub-600px one where the stylesheet lets the drawing shrink below its own floor.
 *
 * NOTHING IS SNAPPED, CLAMPED OR FLIPPED HERE, and each of the three has a
 * caller that must not have it. `bandFrom` hit-tests with these figures and a
 * snap would move which marks a band catches by up to half a grid step; a
 * selection band is not a position a pattern is stored at. `heldMoveUm` wants
 * the pointer's TRAVEL, and a clamp applied to each end of a travel is a travel
 * that shortens near an edge. And a band is drawn in these coordinates, where a
 * flipped y would have to be flipped back.
 */
export function canvasPointMm(
  win: CassetteWindow,
  box: CanvasBox,
  clientX: number,
  clientY: number,
): { readonly x: number; readonly y: number } {
  const frame = canvasFrame(win);
  const [, , spanX, spanY] = frame.viewBox.split(" ").map(Number);
  const leftMm = frame.leftMm - MARGIN_MM;
  const topMm = frame.topMm - OUTSIDE_MM - MARGIN_MM;
  return {
    x: box.width === 0 ? 0 : ((clientX - box.x) / box.width) * spanX + leftMm,
    y: box.height === 0 ? 0 : ((clientY - box.y) / box.height) * spanY + topMm,
  };
}

/**
 * Where a pattern dropped on the drawing lands, in the window's own micrometres.
 *
 * `실제 전자빔 JobMaker는 여기서 오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고`
 * -- the gesture IS a coordinate, so this is what turns the pointer's position
 * into the pair `place_pattern` stores.
 *
 * THE CURSOR IS THE CENTRE HERE, AND THIS IS THE ONE GESTURE WHERE THAT IS TRUE.
 * A pattern coming out of the list has no previous position, so the point it is
 * let go at is the only thing that can say where its centre goes. **A pattern
 * already on the drawing does have one, and `heldMoveUm` is its function.** This
 * block used to claim both gestures came through here, `which is why a pattern
 * dropped at a point and a pattern dragged to that point land on the same
 * coordinate`, and the owner found what that cost: `왜 패턴 윈도우 상에서 잡고
 * 움직이려고 하면 왜 위치가 어딘가로 초기화되고 거기서 움직이기 시작하지?` Grab a
 * 21 mm pattern by its left edge and its centre jumps 10.5 mm to the cursor
 * before it starts following. What the two gestures share is the mapping above
 * and `DRAG_GRID_UM`, not the sentence `the cursor is the centre`.
 *
 * IT SNAPS TO `DRAG_GRID_UM`, whose own block says why the grid belongs to the
 * gesture rather than to the column.
 *
 * IT CLAMPS TO THE WINDOW. The drawing carries 3.5 mm of margin and 3 mm of
 * ruler outside the window's rectangle, so a reader can let go over a tick
 * label, and a coordinate outside the window is one the machine cannot shoot.
 * Clamping is the honest answer there: the pattern lands at the nearest point
 * inside, which is where the reader was aiming, rather than at the origin or
 * nowhere.
 *
 * THE Y SIGN CHANGES HERE, which is the second place in this file that it does.
 * `placementRect` is the other, and both say so: a window's `center_y_um` grows
 * upward and SVG's y grows down.
 */
export function dropPointUm(
  win: CassetteWindow,
  box: CanvasBox,
  clientX: number,
  clientY: number,
): { readonly centerXUm: number; readonly centerYUm: number } {
  const at = canvasPointMm(win, box, clientX, clientY);
  return {
    centerXUm: gridUm(at.x * UM_PER_MM, win.widthUm / 2),
    centerYUm: gridUm(-at.y * UM_PER_MM, win.heightUm / 2),
  };
}

/**
 * A SELECTION BAND OVER THE DRAWING, in the drawing's own millimetres, with its
 * corners sorted so a band dragged up and to the left is the same region as one
 * dragged down and to the right.
 *
 * MILLIMETRES AND NOT MICROMETRES, which keeps the y sign out of this whole
 * subject. A band is a region of the PICTURE: it is drawn as a rectangle in
 * these coordinates and it is compared against `placementCentre`, which already
 * answers in them. Held in the window's micrometres it would need the sign
 * changed to draw it and changed back to test it, which is two more places for
 * the one mistake this file keeps warning about.
 */
export interface CanvasBand {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export function canvasBand(
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): CanvasBand {
  return {
    x0: Math.min(a.x, b.x),
    y0: Math.min(a.y, b.y),
    x1: Math.max(a.x, b.x),
    y1: Math.max(a.y, b.y),
  };
}

/** The band as a rectangle to draw, which is the only thing a component needs of it. */
export function bandRect(band: CanvasBand): CanvasRect {
  return { x: band.x0, y: band.y0, width: band.x1 - band.x0, height: band.y1 - band.y0 };
}

/**
 * WHETHER A BAND CATCHES A PLACEMENT, AND IT IS THE PLACEMENT'S CENTRE THAT
 * DECIDES. Neither the rectangle crossing the band nor the rectangle being
 * swallowed by it.
 *
 * MEASURED ON THE REAL DRAWING BEFORE IT WAS WRITTEN, because the obvious two
 * answers are the two this surface cannot use. A window is 50 mm by 18 mm and
 * the patterns on it are 21 mm and 40 mm across, so a pattern's rectangle is
 * most of the drawing and a band is bounded by the drawing. On the unit 240
 * scene at 1440, with eight marks drawn and a band over the left quarter of the
 * window (x -26000 to -14000, the full height):
 *
 *   crossing   7 of 8, the 40 mm pattern whose centre is 24 mm to the RIGHT
 *              of the band among them
 *   enclosing  0 of 8, and 0 for every band that fits in the window, because
 *              none of them is 21 mm wide and 21 mm tall at once
 *   centre     3 of 8, which is every mark drawn at x = -20000 and nothing else
 *
 * So crossing is a band that catches the window and enclosing is a band that
 * catches nothing. The centre is also the point the reader is looking at: it is
 * where the slot letter is written, it is what `edit_placement` stores, and it
 * is the one hit rule that is the same for a pattern with a measured extent and
 * for one without, which `PlacementMark` draws as a letter over a disc.
 */
export function bandHolds(
  band: CanvasBand,
  placement: { readonly centerXUm: number; readonly centerYUm: number },
): boolean {
  const at = placementCentre(placement);
  return band.x0 <= at.x && at.x <= band.x1 && band.y0 <= at.y && at.y <= band.y1;
}

/**
 * HOW FAR THE MARKS BEING CARRIED TRAVEL, in the window's own micrometres, for
 * one drag of one of them.
 *
 * THE POINTER'S TRAVEL AND NOT THE POINTER'S POSITION, which is the defect the
 * owner found in the gesture this replaces: `왜 패턴 윈도우 상에서 잡고
 * 움직이려고 하면 왜 위치가 어딘가로 초기화되고 거기서 움직이기 시작하지? 현재
 * 배치된 위치에서 출발하는게 아닌것같어.` The move used to ask `dropPointUm`
 * where the cursor was and store that as the centre, so the gap between where a
 * pattern was grabbed and where its centre is was thrown away. Measured on the
 * deployed build at 1440, grabbing a 21 mm pattern 110 px left and 70 px above
 * its own centre and travelling 100 px to the right: the pointer moved
 * +7315 µm in x and 0 in y, and the stored centre moved **-700 µm in x and
 * +3000 µm in y**. Here the grab point only ever enters as the origin the travel
 * is measured from, so where a mark is held cannot change where it goes.
 *
 * ONE RULE FOR ONE MARK AND FOR MANY, which is why this takes a `held` and a
 * `moving` rather than having a batch arm. `격자는 잡은 놈의 도착점에만
 * 붙습니다`: the grabbed mark's own landing is what snaps to `DRAG_GRID_UM`, and
 * the difference that produces is what every mark travelling with it takes. Snap
 * each mark's own centre instead and two patterns 50 µm apart land in one place
 * while two 150 µm apart spread to 200, so the arrangement a person built is not
 * the arrangement they moved. With one mark picked, `moving` is just that mark
 * and the answer is the same as the single drag's, so the two gestures are one
 * rule rather than two that have to be kept in step.
 *
 * THE WINDOW BOUNDS CLAMP THE TRAVEL AND NOT EACH MARK, for the same reason. A
 * per-mark clamp is a per-mark correction and that is a changed shape. So the
 * travel shrinks until every mark it carries is inside, and the group stops at
 * the wall with its spacing intact.
 *
 * AND EACH MARK'S BOUND IS WIDENED TO HOLD WHERE IT ALREADY IS, which is the
 * second half of the same defect. `edit_placement` takes any finite number from
 * the parameters dialog, so a centre can be stored outside the window, and the
 * old code ran the grabbed mark's landing through `dropPointUm`'s own clamp:
 * measured on the same build, a pattern centred 12000 µm up in an 18 mm window
 * was dragged 60 px sideways with no downward travel at all and its stored y
 * came back **9000**, the window's own half-height. A mark already outside may
 * now sit still or come in, and nothing pushes it further out.
 *
 * THE EDGE WINS OVER THE GRID WHERE THE TWO DISAGREE, which is `gridUm`'s own
 * ordering and is stated there: a coordinate outside the window is one the
 * machine cannot shoot and a grid line is only a convenience. So a group stopped
 * by a wall can leave the grabbed mark off the grid by less than one step.
 */
export function heldMoveUm(
  win: CassetteWindow,
  box: CanvasBox,
  grab: { readonly clientX: number; readonly clientY: number },
  now: { readonly clientX: number; readonly clientY: number },
  /** The mark under the pointer, whose landing is what the grid catches. */
  held: { readonly centerXUm: number; readonly centerYUm: number },
  /** Every mark that travels, `held` among them. */
  moving: readonly { readonly centerXUm: number; readonly centerYUm: number }[],
): { readonly dxUm: number; readonly dyUm: number } {
  const from = canvasPointMm(win, box, grab.clientX, grab.clientY);
  const to = canvasPointMm(win, box, now.clientX, now.clientY);
  return {
    dxUm: heldAxisUm(
      held.centerXUm,
      (to.x - from.x) * UM_PER_MM,
      win.widthUm / 2,
      moving.map((mark) => mark.centerXUm),
    ),
    dyUm: heldAxisUm(
      held.centerYUm,
      // The one sign change, and it is the same one `dropPointUm` makes.
      -(to.y - from.y) * UM_PER_MM,
      win.heightUm / 2,
      moving.map((mark) => mark.centerYUm),
    ),
  };
}

/** One axis of `heldMoveUm`: snap the grabbed mark's landing, then shrink until the group fits. */
function heldAxisUm(
  heldFrom: number,
  travel: number,
  bound: number,
  moving: readonly number[],
): number {
  const wanted =
    Math.round((heldFrom + travel) / DRAG_GRID_UM) * DRAG_GRID_UM - heldFrom;
  return fitTravelUm(wanted, bound, moving);
}

/**
 * One axis of a group's travel, shrunk until every mark it carries is inside
 * `±bound`, with each mark's bound widened to hold where it already is.
 * `heldMoveUm` argues both halves; a pasted group obeys the same rule.
 */
export function fitTravelUm(wanted: number, bound: number, moving: readonly number[]): number {
  let low = -Infinity;
  let high = Infinity;
  for (const at of moving) {
    low = Math.max(low, Math.min(-bound, at) - at);
    high = Math.min(high, Math.max(bound, at) - at);
  }
  const held = Math.min(Math.max(wanted, low), high);
  // `-0`, for the reason `gridUm` gives: the wire reads it as zero and a test
  // reads it as unequal to zero, so it survives to confuse somebody later.
  return held === 0 ? 0 : held;
}

/**
 * A pointer's micrometre figure, on the grid and inside the window.
 *
 * THE GRID COMES FIRST AND THE CLAMP SECOND, so the edge wins over the grid
 * rather than the other way round. Every window of both cassettes is a whole
 * number of millimetres across, so each bound is a multiple of 500 µm and the two
 * agree anyway; where they would not, the honest answer is the window's own edge,
 * because a coordinate outside it is one the machine cannot shoot and a grid line
 * is only a convenience.
 */
function gridUm(value: number, bound: number): number {
  const snapped = Math.round(value / DRAG_GRID_UM) * DRAG_GRID_UM;
  const held = Math.min(Math.max(snapped, -bound), bound);
  // `-(0)` is `-0` and `Math.round` keeps the sign, so a drop on the centre line
  // answers a figure that every `toEqual` in the suite reads as unequal to zero.
  // The wire does not care -- `JSON.stringify(-0)` is `0` -- which is exactly why
  // it would otherwise survive to confuse somebody's test rather than break here.
  return held === 0 ? 0 : held;
}

/**
 * A pale fill per chip and a readable ink per Job, off one hue rotation.
 *
 * Carried over unchanged from `lib/chip-colors.ts`, which is the old canvas's
 * own pair: 47 degrees per index so neighbours in a list never share a hue, pale
 * at 94% lightness for a fill that a thin stroke still reads over, and saturated
 * at 45% for the stroke and the letter. They are not design-system tokens
 * because there is no fixed number of chips or Jobs to name tokens for, and
 * telling one chip from the next is the whole job of the colour.
 */
export function chipFill(index: number): string {
  return `hsl(${(index * 47) % 360}, 55%, 94%)`;
}

export function jobAccent(index: number): string {
  return `hsl(${(index * 47) % 360}, 65%, 45%)`;
}

/**
 * The ink that reads on top of `jobAccent(index)`, black or white.
 *
 * A CHOSEN PLACEMENT CARRIES A SOLID DISC OF ITS JOB'S ACCENT with its slot
 * letter reversed out of it, and one fixed reversal colour cannot serve every
 * Job. `jobAccent` holds saturation and lightness still and turns the hue 47
 * degrees per index, which keeps HSL lightness constant and lets RELATIVE
 * luminance swing by a factor of three: `hsl(0, 65%, 45%)` is a red at 0.125 and
 * `hsl(94, 65%, 45%)` is a yellow-green at 0.397. White reads 5.98:1 on the first
 * and 2.35:1 on the second, which is below every threshold there is.
 *
 * CHOOSING THE BETTER OF BLACK AND WHITE FLOORS THE WHOLE WHEEL AT 4.19:1, at
 * hue 204, and the first eight Jobs all clear 4.5:1. 4.5 is not reachable for
 * every hue by any fixed pair: a ground at luminance 0.215 is 3.96:1 from both.
 *
 * SO IT IS COMPUTED RATHER THAN WRITTEN DOWN, and not read from a token either.
 * `--color-surface-pearl` was the first answer and it is wrong twice over: it
 * flips with the theme while the accent does not, and in dark it resolves to
 * `#0f0f0f`, which measured 3.19:1 on the red disc -- legible only because the
 * letter is bold and large.
 */
export function jobAccentInk(index: number): string {
  // `hsl(h, 65%, 45%)` by the CSS definition, which is the one `jobAccent` writes.
  const hue = (index * 47) % 360;
  const chroma = (1 - Math.abs(2 * 0.45 - 1)) * 0.65;
  const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const base = 0.45 - chroma / 2;
  const sector = Math.floor(hue / 60) % 6;
  const [r, g, b] = (
    [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second],
    ] as const
  )[sector].map((part) => part + base);
  const lit = (part: number) =>
    part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * lit(r) + 0.7152 * lit(g) + 0.0722 * lit(b);
  // `--color-ink`'s own value, which is the darkest ink the beta surface uses.
  const onBlack = (luminance + 0.05) / (0.0168 + 0.05);
  const onWhite = 1.05 / (luminance + 0.05);
  return onWhite >= onBlack ? "#ffffff" : "#1d1d1f";
}
