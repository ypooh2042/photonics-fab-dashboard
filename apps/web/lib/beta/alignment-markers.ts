import { z } from "zod";

/**
 * THE ALIGNMENT MARKERS OF ONE JOB. `또 추가하고 싶은 기능이 있는데, Job에서 정렬
 * 마커를 추가하는 기능이야.` And, in the same shape, the chip marks of one
 * placement: `패턴별 칩 마크 기능 추가. Job 설정 시 마크랑 동일한 기능.`, which the
 * owner then pinned to the placement: `칩 마크는 패턴에 귀속된 게 아니라 배치에
 * 귀속된 파라미터야.`
 *
 * A MARKER IS DRAWN AND NEVER SHOT, WHICH IS THE FIRST THING TO KNOW ABOUT EVERY
 * TYPE IN THIS FILE. `아 근데 마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만
 * 되면 되는거니까 조심해!` The owner said that separately from the feature, and it
 * is what the shapes below are built to make unbreakable rather than merely
 * documented.
 *
 * SO A MARKER IS STRUCTURALLY NOT A PLACEMENT, AND THE FIELD NAMES ARE THE
 * GUARD. Everything this surface exposes carries `centerXUm` and `centerYUm`:
 * `placePattern`, `editPlacement`, `placementRect`, `placementCentre`, `DrawnPlacement`
 * and the `place_pattern` and `edit_placement` commands all take that pair. A
 * marker's position is `xUm` and `yUm`, so passing one where a placement is
 * wanted does not type-check, in either direction, and a future change that
 * wanted to shoot a marker would have to rename a field in this file first.
 * `alignment-markers.test.ts` holds that as a compile-time case rather than
 * leaving it to this paragraph.
 *
 * AND IT NAMES NO PATTERN SOURCE, which is the other half. A pattern in the list
 * is a `PatternPick`, whose whole content is a flow step or an uploaded layout
 * and the layers it writes; a placement is a row pointing at one of those two. A
 * marker names no step, no layout and no layer, so there is nothing in it for
 * either of those shapes to accept.
 *
 * It imports zod and nothing else, so it is safe in a client bundle and the
 * dialog, the drawing and the refusals all read the same figures.
 */

/**
 * One marker's centre, in micrometres, with y growing upward like every other
 * coordinate on this surface. The origin is the window's centre for a Job's
 * markers and the pattern's centre for a chip mark; `chipMarksAt` turns the
 * second into the first.
 *
 * NOT `centerXUm`/`centerYUm`, and that is the file's own rule above rather than
 * a spelling choice.
 */
export interface MarkerPos {
  readonly xUm: number;
  readonly yUm: number;
}

/**
 * What one Job's markers, or one placement's chip marks, are.
 *
 * P AND Q CANNOT BE ABSENT AND R AND S CAN. `마커는 기본적으로 P, Q 마커가
 * 들어가고, 십자 형태라서, 마커의 길이와 폭(이건 모든 마커 공통), P마커와 Q마커의
 * 위치를 정해줘야 해(추가로 R, S 마커까지 설정 가능함. 체크박스 누르면 활성화되는
 * 형식).` A `Partial<Record<"p" | "q" | "r" | "s", MarkerPos>>` would make "no P"
 * a state every reader has to handle and no writer can produce, so the two that
 * always exist are plain fields and the two that may not are each a whole
 * position or null.
 *
 * THE SIZE IS ONE PAIR FOR THE WHOLE SET, which is that parenthesis: `이건 모든
 * 마커 공통`.
 */
export interface AlignmentMarkers {
  /**
   * HALF THE CROSS, WHICH IS WHAT THE OWNER CALLS ITS LENGTH. `마커 길이를
   * 1500um, 폭 5um로 두면 크기가 3000um x 3000um 영역인 십자 마크가 생성되는 식임.`
   * So the figure a person types is 1500 and the shape it makes is 3000 across,
   * and the field is named for the arm rather than for the length so nothing
   * reading it has to remember which of the two it holds. The dialog says 길이,
   * which is the owner's word, and prints the 3000 beside it.
   */
  readonly armUm: number;
  /** The stroke of both arms, shared by every marker of the Job. */
  readonly widthUm: number;
  readonly p: MarkerPos;
  readonly q: MarkerPos;
  readonly r: MarkerPos | null;
  readonly s: MarkerPos | null;
}

/** Which marker a position belongs to. The machine's own four letters, in its order. */
export const MARKER_LETTERS = ["P", "Q", "R", "S"] as const;
export type MarkerLetter = (typeof MARKER_LETTERS)[number];

/**
 * The markers that exist, each with its letter, in the machine's letter order.
 *
 * ONE FUNCTION FOR THE DRAWING AND THE SENTENCE, because `P, Q` and `P, Q, R, S`
 * are the same question asked twice and a component deciding it per surface is
 * two chances to draw a marker the stored row does not have.
 */
export function shownMarkers(
  markers: AlignmentMarkers,
): readonly { readonly letter: MarkerLetter; readonly at: MarkerPos }[] {
  return [
    { letter: "P" as const, at: markers.p },
    { letter: "Q" as const, at: markers.q },
    ...(markers.r === null ? [] : [{ letter: "R" as const, at: markers.r }]),
    ...(markers.s === null ? [] : [{ letter: "S" as const, at: markers.s }]),
  ];
}

/**
 * Where a placed pattern's own (0, 0) is, in its window's micrometres.
 *
 * THE ONE PLACE THAT ANSWERS IT, which is why it is a function of one line. A
 * placement's coordinate is where its pattern's centre lands, and
 * lib/beta/pattern-frame.ts says which layout point that centre is: the middle
 * of the region the pick loads. So the pattern's origin is that coordinate, and
 * a change to where a placement puts its pattern changes this and every chip
 * mark follows.
 *
 * IT IS THE BRIDGE BETWEEN THE TWO SHAPES THIS FILE KEEPS APART, and it only
 * goes one way: a placement's `centerXUm`/`centerYUm` in, a marker-shaped
 * position out.
 */
export function patternCentreInWindow(placement: {
  readonly centerXUm: number;
  readonly centerYUm: number;
}): MarkerPos {
  return { xUm: placement.centerXUm, yUm: placement.centerYUm };
}

/**
 * One placement's chip marks, in its window's micrometres.
 *
 * `패턴별 칩 마크 기능 추가. Job 설정 시 마크랑 동일한 기능. 다만 윈도우의 중심이
 * 아니라 패턴의 중심을 (0, 0)으로 하여 정하는 상대좌표임.` So a chip mark is the
 * same `AlignmentMarkers` a Job carries, with its positions measured from the
 * pattern's centre, which is the placement's own. Each placement holds its own
 * set (`칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야`), so two
 * placements of one pattern are two calls with two sets. No rotation, because a
 * placement has none.
 */
export function chipMarksAt(
  chipMarks: AlignmentMarkers,
  placement: { readonly centerXUm: number; readonly centerYUm: number },
): readonly { readonly letter: MarkerLetter; readonly at: MarkerPos }[] {
  const origin = patternCentreInWindow(placement);
  return shownMarkers(chipMarks).map(({ letter, at }) => ({
    letter,
    at: { xUm: origin.xUm + at.xUm, yUm: origin.yUm + at.yUm },
  }));
}

/**
 * The square one marker covers, as the owner states it: `마커 길이를 1500um, 폭
 * 5um로 두면 크기가 3000um x 3000um 영역인 십자 마크가 생성되는 식임.`
 *
 * IT IS HERE AND NOT IN THE DIALOG because the sentence it feeds is the reader's
 * own check that the figure they typed means the marker they wanted, and that
 * check belongs beside the figures it is about rather than inside one popup. The
 * drawing does not use it: `markerCross` works in the millimetres SVG wants and
 * takes the arm rather than the span.
 */
export function markerSpanUm(markers: { readonly armUm: number }): number {
  return markers.armUm * 2;
}

/**
 * One marker off the wire.
 *
 * THE BOUNDS ARE THE DRAWING'S AND NOT THE WINDOW'S. A window is 50 mm across and
 * at most 28 mm tall, so a marker at the base.gds centres fits every chip window
 * but one: piece1's A is 8 mm tall and a y of 6000 sits outside it. That is
 * refused nowhere, because a marker outside the window is a thing the drawing can
 * show and the reader can then move, and refusing it would make the default
 * unsavable on that one window. What is refused is a figure no cassette could
 * ever hold, which is what the ±100 mm bound is.
 */
export const markerPosSchema = z.object({
  xUm: z.number().finite().min(-100_000).max(100_000),
  yUm: z.number().finite().min(-100_000).max(100_000),
});

/**
 * One Job's whole marker set, as the dialog's 확인 sends it.
 *
 * ALL OF IT AT ONCE, like the Job's own four figures and for the reason stated
 * there: the dialog is one press, and two commands behind one press is a state
 * where the arm landed and the positions did not.
 */
export const alignmentMarkersSchema: z.ZodType<AlignmentMarkers> = z.object({
  armUm: z.number().positive().max(50_000),
  widthUm: z.number().positive().max(50_000),
  p: markerPosSchema,
  q: markerPosSchema,
  r: markerPosSchema.nullable(),
  s: markerPosSchema.nullable(),
});
