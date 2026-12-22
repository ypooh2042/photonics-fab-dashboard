import { describe, expect, it } from "vitest";
import {
  alignmentMarkersSchema,
  chipMarksAt,
  markerSpanUm,
  shownMarkers,
  type AlignmentMarkers,
} from "./alignment-markers";
import { placementCentre, placementRect } from "./loading-canvas";
import { withPattern } from "./loading-pattern-list";
import { LOWER_MARKERS, TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * A Job's alignment markers, and the one property this feature was warned about.
 *
 * `아 근데 마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까
 * 조심해!` The owner said that separately from asking for the feature, so the
 * cases that matter most here are the ones that fail at compile time: a marker
 * must not be passable where a placement or a pattern is wanted. A paragraph
 * saying so is not a gate; `@ts-expect-error` is, because the line fails the
 * build the moment the two shapes become compatible.
 *
 * THE FIGURES ARE WRITTEN OUT where a case reads a position back, so a case
 * reading them back off the fixture would not pass against any four numbers.
 */

describe("a marker is not a placement, and the type system is where that is held", () => {
  const marker = TWO_MARKERS.p;

  /**
   * THE FIELD NAMES ARE THE GUARD. Everything on this surface that the beam
   * writes carries `centerXUm`/`centerYUm`; a marker carries `xUm`/`yUm`. These
   * two lines are the whole mechanism, and either of them compiling means a
   * marker has become something the drawing's placement arithmetic will accept.
   */
  it("cannot be handed to the arithmetic that draws a placed pattern", () => {
    // @ts-expect-error a marker has no centerXUm/centerYUm, which is why it is not a placement
    expect(() => placementCentre(marker)).toBeTruthy();
    // @ts-expect-error the same, for the rectangle a placed pattern is drawn as
    expect(() => placementRect(marker, { widthUm: 1, heightUm: 1 })).toBeTruthy();
  });

  /**
   * The other half: a pattern in the list names a source -- a flow step or one
   * of the person's own uploads -- and the layers it writes. A marker names
   * neither, so there is nothing in it for the list to take.
   */
  it("cannot be put in the pattern list, because it names no pattern source", () => {
    // @ts-expect-error withPattern takes a pattern ref; a marker position is not one
    expect(() => withPattern([], [], marker, { layers: null, region: null })).toBeTruthy();
  });

  /** And the reverse, so the pair cannot be read as one-directional. */
  it("is not what a placement's coordinate is either", () => {
    const placed = { centerXUm: 0, centerYUm: 0 };
    const takesMarker = (at: typeof marker) => at.xUm;

    // @ts-expect-error a placement coordinate has no xUm/yUm
    expect(() => takesMarker(placed)).toBeTruthy();
  });
});

describe("the size of one cross", () => {
  /** `마커 길이를 1500um, 폭 5um로 두면 크기가 3000um x 3000um 영역인 십자 마크` */
  it("covers 3000 by 3000 at the arm the owner named", () => {
    expect(markerSpanUm({ armUm: 1500 })).toBe(3000);
  });
});

describe("which markers are drawn", () => {
  const withBoth: AlignmentMarkers = {
    ...TWO_MARKERS,
    r: LOWER_MARKERS.r,
    s: LOWER_MARKERS.s,
  };

  it("draws P and Q alone on a Job nobody has ticked R or S on", () => {
    expect(shownMarkers(TWO_MARKERS).map((shown) => shown.letter)).toEqual(["P", "Q"]);
  });

  it("draws all four in the machine's letter order once both are ticked", () => {
    expect(shownMarkers(withBoth).map((shown) => shown.letter)).toEqual(["P", "Q", "R", "S"]);
  });

  /** A reader may tick S without R, because the two boxes are independent. */
  it("draws S without R", () => {
    expect(
      shownMarkers({ ...TWO_MARKERS, s: LOWER_MARKERS.s }).map((shown) => shown.letter),
    ).toEqual(["P", "Q", "S"]);
  });

  it("carries each marker's own position out beside its letter", () => {
    expect(shownMarkers(withBoth).map((shown) => shown.at)).toEqual([
      { xUm: -9000, yUm: 6000 },
      { xUm: 9000, yUm: 6000 },
      { xUm: -9000, yUm: -6000 },
      { xUm: 9000, yUm: -6000 },
    ]);
  });
});

describe("what the wire will take", () => {
  it("takes a whole set of P and Q", () => {
    expect(alignmentMarkersSchema.safeParse(TWO_MARKERS).success).toBe(true);
  });

  /**
   * A MARKER OUTSIDE THE WINDOW IS NOT REFUSED. piece1's A window is 8 mm tall,
   * so a y of 6000 sits outside it; refusing that would make such a set
   * unsavable on that one window, and the drawing shows a reader where the
   * cross went so they can move it.
   */
  it("takes a position outside every window, because the drawing is what says so", () => {
    expect(
      alignmentMarkersSchema.safeParse({ ...TWO_MARKERS, p: { xUm: 40_000, yUm: 20_000 } })
        .success,
    ).toBe(true);
  });

  it("refuses a figure no cassette could ever hold", () => {
    expect(
      alignmentMarkersSchema.safeParse({ ...TWO_MARKERS, p: { xUm: 100_001, yUm: 0 } }).success,
    ).toBe(false);
  });

  /** A marker with no size is not a marker, which is also 0052's own CHECK. */
  it("refuses an arm or a width that is not positive", () => {
    expect(alignmentMarkersSchema.safeParse({ ...TWO_MARKERS, armUm: 0 }).success).toBe(false);
    expect(alignmentMarkersSchema.safeParse({ ...TWO_MARKERS, widthUm: -5 }).success).toBe(
      false,
    );
  });

  /** Half a marker is not a state, which 0052's paired CHECK holds on the row. */
  it("refuses half an optional marker", () => {
    expect(
      alignmentMarkersSchema.safeParse({ ...TWO_MARKERS, r: { xUm: -9000 } }).success,
    ).toBe(false);
  });

  /** P and Q are not optional. `마커는 기본적으로 P, Q 마커가 들어가고` */
  it("refuses a set with no P and one with no Q", () => {
    const { armUm, widthUm, q, r, s } = TWO_MARKERS;

    expect(alignmentMarkersSchema.safeParse({ armUm, widthUm, q, r, s }).success).toBe(false);
    expect(
      alignmentMarkersSchema.safeParse({ armUm, widthUm, p: TWO_MARKERS.p, r, s }).success,
    ).toBe(false);
  });
});

/**
 * `패턴별 칩 마크 기능 추가. Job 설정 시 마크랑 동일한 기능. 다만 윈도우의 중심이
 * 아니라 패턴의 중심을 (0, 0)으로 하여 정하는 상대좌표임.`
 *
 * The figures are written out, so a case cannot pass by reading its answer back
 * off the function.
 */
describe("where a pattern's chip marks sit in the window", () => {
  const CHIP: AlignmentMarkers = {
    armUm: 50,
    widthUm: 2,
    p: { xUm: -400, yUm: 300 },
    q: { xUm: 400, yUm: 300 },
    r: null,
    s: { xUm: 400, yUm: -300 },
  };

  it("puts each mark at the placement's centre plus its own offset", () => {
    expect(chipMarksAt(CHIP, { centerXUm: 5000, centerYUm: -2000 })).toEqual([
      { letter: "P", at: { xUm: 4600, yUm: -1700 } },
      { letter: "Q", at: { xUm: 5400, yUm: -1700 } },
      { letter: "S", at: { xUm: 5400, yUm: -2300 } },
    ]);
  });

  it("gives every placement of one pattern its own set, each about its own centre", () => {
    const placed = [
      { centerXUm: -10_000, centerYUm: 0 },
      { centerXUm: 10_000, centerYUm: 4_000 },
    ];

    expect(placed.map((placement) => chipMarksAt(CHIP, placement).map((mark) => mark.at))).toEqual([
      [
        { xUm: -10_400, yUm: 300 },
        { xUm: -9_600, yUm: 300 },
        { xUm: -9_600, yUm: -300 },
      ],
      [
        { xUm: 9_600, yUm: 4_300 },
        { xUm: 10_400, yUm: 4_300 },
        { xUm: 10_400, yUm: 3_700 },
      ],
    ]);
  });

  it("keeps a fractional coordinate exactly", () => {
    const at = chipMarksAt(
      { ...CHIP, p: { xUm: 0.125, yUm: -0.5 }, s: null },
      { centerXUm: 100.25, centerYUm: 7.5 },
    );

    expect(at[0].at).toEqual({ xUm: 100.375, yUm: 7 });
  });

  /** The marks take a placement's centre, never a marker's position, which is the file's own rule. */
  it("cannot be handed a marker position as the placement", () => {
    // @ts-expect-error a marker position has no centerXUm/centerYUm
    expect(() => chipMarksAt(CHIP, TWO_MARKERS.p)).toBeTruthy();
  });
});
