import type { DictKey } from "@/lib/i18n";
import { DEFAULT_ARM_UM, DEFAULT_CROSS_WIDTH_UM } from "./align-marks";
import type { AlignmentMarkers, MarkerPos } from "./alignment-markers";
import {
  CASSETTE_TYPES,
  CHIPS_PER_WINDOW,
  DEFAULT_CASSETTE,
  windowsOf,
  type CassetteType,
  type CassetteWindow,
  type SeatLetter,
} from "./cassette";
import type { Alignment } from "./exposure-alignment";
import {
  layerKey,
  previewLayerKey,
  writtenLayers,
  type LayerExtent,
} from "./exposure-layer-pick";
import type { PickedLayer } from "./loading-pattern-list";
import { patternFrame } from "./pattern-frame";
import type { ExposureGroupChoice } from "./slot-fit";
import { sameThickness } from "./substrate-thickness";

/**
 * 추천 Job 생성. Which cassettes, chips, Jobs and placements a set of e-beam
 * steps asks for.
 *
 * `칩 사이즈에 맞는 Window 에 요청받은 노광 도즈와 빔 전류, 노광 레이어를
 * 바탕으로 적절히 배치해줘서 생성해주는 기능.` The rules are the owner's:
 *
 * - The window is the largest one smaller than the chip, because a chip rests on
 *   the window's edges. 22 mm goes over 18 mm and 32 mm over 28 mm.
 * - `일단 칩을 window 좌/우로 1개씩 배치한다고 생각해.` Two chips meet at the
 *   window's centre line. One alone sits on it.
 * - `두께가 다른 칩은 같은 윈도우에 로딩이 안된다.` Two chips share a window only
 *   where substrate-thickness.ts calls them one thickness.
 * - `그 칩의 정중앙부 부터 배치한다고 생각하고 배치해(가운데 맞춤)그리고 패턴 간의
 *   간격은 0으로.` A step writing one layer at several doses gets one copy per
 *   dose, edge to edge, the run centred on the chip.
 * - One window, current and dose is one Job, and an aligned chip has Jobs of its
 *   own, `정렬 마크가 Job을 따라가니까`.
 *
 * It decides and writes nothing, so the popup and the press that makes the Batch
 * read one answer. lib/beta/recommended-jobs.ts gathers the steps and does the
 * writing.
 */

const UM_PER_MM = 1000;

/** The one chip window the optical microscope can align under: `오른쪽 열(B·C)만 OM으로 얼라인할 수 있습니다`, and C takes a wafer. */
const ALIGNING_WINDOW: SeatLetter = "B";

export interface ChipSizeMm {
  readonly widthMm: number;
  readonly heightMm: number;
}

/** One e-beam step that wants exposing, with everything the arrangement turns on. */
export interface WantedExposure {
  readonly stepId: number;
  readonly chipId: number;
  readonly chipName: string;
  readonly sizeMm: ChipSizeMm;
  /** The substrate's, or null where nobody has said, which seats the chip alone. */
  readonly thicknessUm: number | null;
  readonly layoutLayers: readonly LayerExtent[];
  readonly groups: readonly ExposureGroupChoice[];
  readonly alignment: Alignment;
  readonly currentNa: number | null;
}

/** Why a step is in no Batch, each with the sentence that says what to go and fix. */
export const LEFT_OUT_REASONS = {
  no_layout: "betaRecommendNoLayout",
  no_dose: "betaRecommendNoDose",
  no_current: "betaRecommendNoCurrent",
  no_layer: "betaRecommendNoLayer",
  no_marks: "betaRecommendNoMarks",
  chip_too_small: "betaRecommendChipTooSmall",
  aligned_window: "betaRecommendAlignedWindow",
} as const satisfies Record<string, DictKey>;
export type LeftOutReason = keyof typeof LEFT_OUT_REASONS;

/** The reasons another chip size can answer. Any other one stands whatever the size. */
export const SIZE_REASONS: ReadonlySet<LeftOutReason> = new Set(["chip_too_small", "aligned_window"]);

/** What to look at in a Batch that was arranged all the same. */
export const ARRANGED_CAUTIONS = {
  patterns_past_chip: "betaRecommendPastChip",
  aligned_copies: "betaRecommendAlignedCopies",
  thickness_unknown: "betaRecommendThicknessUnknown",
} as const satisfies Record<string, DictKey>;
export type ArrangedCaution = keyof typeof ARRANGED_CAUTIONS;

export interface RecommendedChip {
  readonly stepId: number;
  readonly chipId: number;
  readonly name: string;
  readonly window: CassetteWindow;
  readonly widthUm: number;
  readonly centerXUm: number;
}

/** One pattern in one Job. The size is the drawing's; the write needs the step, the layers and the centre. */
export interface RecommendedPlacement {
  readonly stepId: number;
  readonly layers: readonly PickedLayer[] | null;
  readonly centerXUm: number;
  readonly centerYUm: number;
  readonly widthUm: number;
  readonly heightUm: number;
}

export interface RecommendedJob {
  readonly window: CassetteWindow;
  readonly currentNa: number;
  readonly doseUcCm2: number;
  readonly scanStep: number;
  /** The marks this Job aligns to, measured from the window's centre, or null for a plain exposure. */
  readonly markers: AlignmentMarkers | null;
  readonly placements: readonly RecommendedPlacement[];
}

export interface RecommendedLoading {
  readonly cassetteType: CassetteType;
  readonly chips: readonly RecommendedChip[];
  readonly jobs: readonly RecommendedJob[];
}

/** One step and one thing to say about it. */
export interface StepRemark<Reason> {
  readonly stepId: number;
  readonly chipName: string;
  readonly reason: Reason;
}

export interface Recommendation {
  readonly loadings: readonly RecommendedLoading[];
  readonly leftOut: readonly StepRemark<LeftOutReason>[];
  readonly cautions: readonly StepRemark<ArrangedCaution>[];
}

/** One dose of a step, with where its drawing's centre is in the layout. */
interface DosedPattern {
  readonly doseUcCm2: number;
  readonly layers: readonly PickedLayer[] | null;
  readonly written: ReadonlySet<string>;
  readonly centreXUm: number;
  readonly centreYUm: number;
  readonly widthUm: number;
  readonly heightUm: number;
}

/** Doses that write different layers of one drawing, so they lie on top of each other as the layout drew them. */
type Copy = readonly DosedPattern[];

interface Box {
  readonly xmin: number;
  readonly ymin: number;
  readonly xmax: number;
  readonly ymax: number;
}

/** One pattern's centre measured from its chip's centre. */
interface PlacedOnChip {
  readonly pattern: DosedPattern;
  readonly xUm: number;
  readonly yUm: number;
}

interface Seated {
  readonly wanted: WantedExposure;
  readonly placed: readonly PlacedOnChip[];
  readonly currentNa: number;
  readonly window: CassetteWindow;
}

interface Cassette {
  readonly type: CassetteType;
  readonly seated: readonly Seated[];
}

export function recommendLoadings(
  wanted: readonly WantedExposure[],
  minScanStep: (currentNa: number, doseUcCm2: number) => number,
): Recommendation {
  // A chip takes the first window with room, so a plain chip goes to the window
  // that does not align even where an aligned one is alone in the other. That can
  // spend the window a second thickness needs. Joining a chip of its own thickness
  // first cannot, so that order is used where it saves a Batch.
  const firstFit = seatAll(wanted, minScanStep, (spots) => spots);
  const paired = seatAll(wanted, minScanStep, (spots) => [
    ...spots.filter((spot) => spot.beside > 0),
    ...spots.filter((spot) => spot.beside === 0),
  ]);
  return paired.loadings.length < firstFit.loadings.length ? paired : firstFit;
}

/** One free place for a chip: which cassette, which window and how many chips are in it already. */
interface Spot {
  readonly index: number;
  readonly window: CassetteWindow;
  readonly beside: number;
}

type SpotOrder = (spots: readonly Spot[]) => readonly Spot[];

function seatAll(
  wanted: readonly WantedExposure[],
  minScanStep: (currentNa: number, doseUcCm2: number) => number,
  prefer: SpotOrder,
): Recommendation {
  // Aligned steps are seated first because they fit in one window and a plain
  // chip fits in any, so a plain chip seated early could push one out to a
  // second Batch.
  const order = [
    ...wanted.filter((step) => step.alignment.kind === "aligned"),
    ...wanted.filter((step) => step.alignment.kind === "plain"),
  ];

  const start: {
    readonly cassettes: readonly Cassette[];
    readonly leftOut: Recommendation["leftOut"];
    readonly cautions: Recommendation["cautions"];
  } = { cassettes: [], leftOut: [], cautions: [] };

  const seated = order.reduce((done, step) => {
    const read = readExposure(step);
    if (read.kind === "left_out") {
      return { ...done, leftOut: [...done.leftOut, ...remarksOn(step, read.reasons)] };
    }
    const placed = arrangeOnChip(step, read.copies);
    const cautions: readonly ArrangedCaution[] = [
      ...(reachesPastChip(step, placed, read.windows[0]) ? (["patterns_past_chip"] as const) : []),
      ...(step.alignment.kind === "aligned" && read.copies.length > 1
        ? (["aligned_copies"] as const)
        : []),
      ...(step.thicknessUm === null && wanted.length > 1 ? (["thickness_unknown"] as const) : []),
    ];
    return {
      ...done,
      cassettes: withSeat(done.cassettes, step, placed, read.currentNa, read.windows, prefer),
      cautions: [...done.cautions, ...remarksOn(step, cautions)],
    };
  }, start);

  return {
    loadings: seated.cassettes.map((cassette) => loadingOf(cassette, minScanStep)),
    leftOut: seated.leftOut,
    cautions: seated.cautions,
  };
}

function remarksOn<Reason>(
  step: WantedExposure,
  reasons: readonly Reason[],
): readonly StepRemark<Reason>[] {
  return reasons.map((reason) => ({ stepId: step.stepId, chipName: step.chipName, reason }));
}

type ReadExposure =
  | { readonly kind: "left_out"; readonly reasons: readonly LeftOutReason[] }
  | {
      readonly kind: "ready";
      readonly copies: readonly Copy[];
      readonly currentNa: number;
      readonly windows: readonly CassetteWindow[];
    };

/** What a step has to say before it can be arranged, or every reason it cannot be. */
function readExposure(step: WantedExposure): ReadExposure {
  const noLayout = step.layoutLayers.length === 0;
  const patterns = step.groups.flatMap((group) => dosedPattern(step.layoutLayers, group) ?? []);
  const windows = windowsUnder(step);
  const aligned = step.alignment.kind === "aligned";
  const usable = aligned ? windows.filter(canAlign) : windows;

  const reasons: readonly LeftOutReason[] = [
    ...(noLayout ? (["no_layout"] as const) : []),
    ...(step.groups.length === 0 ? (["no_dose"] as const) : []),
    ...(step.currentNa === null ? (["no_current"] as const) : []),
    ...(!noLayout && patterns.length < step.groups.length ? (["no_layer"] as const) : []),
    ...(aligned && markersAt(step.alignment, 0) === null ? (["no_marks"] as const) : []),
    ...(windows.length === 0 ? (["chip_too_small"] as const) : []),
    ...(windows.length > 0 && usable.length === 0 ? (["aligned_window"] as const) : []),
  ];
  return reasons.length > 0 || step.currentNa === null
    ? { kind: "left_out", reasons }
    : {
        kind: "ready",
        copies: copiesOf(patterns),
        currentNa: step.currentNa,
        windows: usable,
      };
}

function dosedPattern(
  layoutLayers: readonly LayerExtent[],
  group: ExposureGroupChoice,
): DosedPattern | null {
  const frame = patternFrame({ layoutLayers, exposedLayers: group.layers, region: null });
  if (frame === null) return null;
  return {
    doseUcCm2: group.doseUcCm2,
    layers: group.layers,
    written: new Set(writtenLayers(layoutLayers, group.layers ?? []).map(previewLayerKey)),
    centreXUm: frame.centreXUm,
    centreYUm: frame.centreYUm,
    widthUm: frame.widthUm,
    heightUm: frame.heightUm,
  };
}

/**
 * A step's doses as copies of its drawing.
 *
 * TWO DOSES OF ONE LAYER ARE TWO COPIES AND TWO LAYERS AT TWO DOSES ARE ONE. A
 * dose test writes 1/0 again and again and each has to land on bare resist; a
 * drawing whose 1/0 and 2/0 need different doses has to keep them where the
 * layout put them. So a dose joins the first copy that does not write any of its
 * layers yet.
 */
function copiesOf(patterns: readonly DosedPattern[]): readonly Copy[] {
  return patterns.reduce<readonly Copy[]>((copies, pattern) => {
    const at = copies.findIndex((copy) =>
      copy.every((held) => held.written.isDisjointFrom(pattern.written)),
    );
    return at === -1
      ? [...copies, [pattern]]
      : copies.map((copy, index) => (index === at ? [...copy, pattern] : copy));
  }, []);
}

/**
 * The windows this chip rests over, plain ones first: every window of the
 * largest height smaller than the chip, on one cassette. The default cassette
 * where it has that height, because it holds more chips.
 */
function windowsUnder(step: WantedExposure): readonly CassetteWindow[] {
  const cassettes = [
    DEFAULT_CASSETTE,
    ...CASSETTE_TYPES.filter((cassette) => cassette !== DEFAULT_CASSETTE),
  ];
  const smaller = cassettes
    .flatMap(windowsOf)
    .filter((win) => win.heightUm < step.sizeMm.heightMm * UM_PER_MM);
  const height = Math.max(...smaller.map((win) => win.heightUm));
  const cassette = smaller.find((win) => win.heightUm === height)?.cassette;
  const fitting = smaller.filter((win) => win.heightUm === height && win.cassette === cassette);
  return [...fitting.filter((win) => !canAlign(win)), ...fitting.filter(canAlign)];
}

function canAlign(win: CassetteWindow): boolean {
  return win.letter === ALIGNING_WINDOW;
}

/**
 * Where each pattern goes, from the chip's centre.
 *
 * AN ALIGNED EXPOSURE KEEPS THE LAYOUT'S OWN ORIGIN AND A PLAIN ONE IS CENTRED BY
 * ITS DRAWING. The marks are typed from the layout's centre and are already on
 * the chip, so a drawing off to one side has to stay off to that side. A plain
 * exposure has nothing to line up with, and a layout drawn from its own corner
 * would otherwise start at the chip's centre and run off its edge.
 */
function arrangeOnChip(step: WantedExposure, copies: readonly Copy[]): readonly PlacedOnChip[] {
  const boxes = copies.map(boxOfCopy);
  const whole = unionOf(boxes);
  const originXUm = step.alignment.kind === "aligned" ? (whole.xmin + whole.xmax) / 2 : 0;
  const originYUm = step.alignment.kind === "aligned" ? (whole.ymin + whole.ymax) / 2 : 0;

  const spots = centredRows(
    boxes.map((box) => ({ widthUm: box.xmax - box.xmin, heightUm: box.ymax - box.ymin })),
    step.sizeMm.widthMm * UM_PER_MM,
  );
  return copies.flatMap((copy, index) => {
    const box = boxes[index];
    const spot = spots[index];
    return copy.map((pattern) => ({
      pattern,
      xUm: originXUm + spot.xUm + pattern.centreXUm - (box.xmin + box.xmax) / 2,
      yUm: originYUm + spot.yUm + pattern.centreYUm - (box.ymin + box.ymax) / 2,
    }));
  });
}

function boxOfCopy(copy: Copy): Box {
  return unionOf(
    copy.map((pattern) => ({
      xmin: pattern.centreXUm - pattern.widthUm / 2,
      ymin: pattern.centreYUm - pattern.heightUm / 2,
      xmax: pattern.centreXUm + pattern.widthUm / 2,
      ymax: pattern.centreYUm + pattern.heightUm / 2,
    })),
  );
}

function unionOf(boxes: readonly Box[]): Box {
  return {
    xmin: Math.min(...boxes.map((box) => box.xmin)),
    ymin: Math.min(...boxes.map((box) => box.ymin)),
    xmax: Math.max(...boxes.map((box) => box.xmax)),
    ymax: Math.max(...boxes.map((box) => box.ymax)),
  };
}

interface Size {
  readonly widthUm: number;
  readonly heightUm: number;
}

/**
 * Boxes set edge to edge in rows, the first at the top left, the whole block and
 * every row in it centred on zero. A row takes as many as `limitUm` holds, so a
 * run that fits the chip is one row.
 */
function centredRows(
  boxes: readonly Size[],
  limitUm: number,
): readonly { readonly xUm: number; readonly yUm: number }[] {
  const rows = boxes.reduce<readonly (readonly Size[])[]>((held, box) => {
    const last = held.at(-1);
    return last !== undefined && widthOf(last) + box.widthUm <= limitUm
      ? [...held.slice(0, -1), [...last, box]]
      : [...held, [box]];
  }, []);
  const heights = rows.map((row) => Math.max(...row.map((box) => box.heightUm)));
  const top = sum(heights) / 2;
  return rows.flatMap((row, index) => {
    const yUm = top - sum(heights.slice(0, index)) - heights[index] / 2;
    const left = -widthOf(row) / 2;
    return row.map((box, at) => ({
      xUm: left + widthOf(row.slice(0, at)) + box.widthUm / 2,
      yUm,
    }));
  });
}

function widthOf(row: readonly Size[]): number {
  return sum(row.map((box) => box.widthUm));
}

function sum(figures: readonly number[]): number {
  return figures.reduce((total, figure) => total + figure, 0);
}

/** To the nanometre, so thirds of a run do not leave a stored coordinate ending in float noise. */
function nm(um: number): number {
  const rounded = Math.round(um * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/** Whether any pattern leaves the part of the chip its window opens. */
function reachesPastChip(
  step: WantedExposure,
  placed: readonly PlacedOnChip[],
  win: CassetteWindow,
): boolean {
  const halfWidth = Math.min(step.sizeMm.widthMm * UM_PER_MM, win.widthUm) / 2;
  const halfHeight = win.heightUm / 2;
  return placed.some(
    ({ pattern, xUm, yUm }) =>
      nm(Math.abs(xUm) + pattern.widthUm / 2) > halfWidth ||
      nm(Math.abs(yUm) + pattern.heightUm / 2) > halfHeight,
  );
}

/** The chip in the first window with room by `prefer`'s order, in a new cassette when none has any. */
function withSeat(
  cassettes: readonly Cassette[],
  wanted: WantedExposure,
  placed: readonly PlacedOnChip[],
  currentNa: number,
  windows: readonly CassetteWindow[],
  prefer: SpotOrder,
): readonly Cassette[] {
  const type = windows[0].cassette;
  const spots = cassettes.flatMap((cassette, index) =>
    // A chip with two steps here cannot be in one cassette twice: what is
    // between the two exposures happens outside the machine.
    cassette.type !== type || cassette.seated.some((held) => held.wanted.chipId === wanted.chipId)
      ? []
      : windows.filter((win) => hasRoom(cassette, win, wanted)).map((window) => ({
          index,
          window,
          beside: besideIn(cassette, window).length,
        })),
  );
  const [spot] = prefer(spots);
  return spot === undefined
    ? [...cassettes, { type, seated: [{ wanted, placed, currentNa, window: windows[0] }] }]
    : cassettes.map((cassette, index) =>
        index === spot.index
          ? {
              ...cassette,
              seated: [...cassette.seated, { wanted, placed, currentNa, window: spot.window }],
            }
          : cassette,
      );
}

function besideIn(cassette: Cassette, win: CassetteWindow): readonly WantedExposure[] {
  return cassette.seated.filter((held) => held.window.letter === win.letter).map((held) => held.wanted);
}

function hasRoom(cassette: Cassette, win: CassetteWindow, wanted: WantedExposure): boolean {
  const beside = besideIn(cassette, win);
  const together = [...beside, wanted];
  return (
    beside.length < CHIPS_PER_WINDOW &&
    (beside.length === 0 || sum(together.map((one) => one.sizeMm.widthMm)) * UM_PER_MM <= win.widthUm) &&
    sameThickness(together.map((one) => one.thicknessUm))
  );
}

function loadingOf(
  cassette: Cassette,
  minScanStep: (currentNa: number, doseUcCm2: number) => number,
): RecommendedLoading {
  const seats = windowsOf(cassette.type).flatMap((win) => {
    const inWindow = cassette.seated.filter((held) => held.window.letter === win.letter);
    return inWindow.map((held, index) => ({ ...held, centerXUm: seatCentreUm(inWindow, index) }));
  });
  return {
    cassetteType: cassette.type,
    chips: seats.map((seat) => ({
      stepId: seat.wanted.stepId,
      chipId: seat.wanted.chipId,
      name: seat.wanted.chipName,
      window: seat.window,
      widthUm: seat.wanted.sizeMm.widthMm * UM_PER_MM,
      centerXUm: seat.centerXUm,
    })),
    jobs: jobsOf(seats, minScanStep),
  };
}

/** Left of the centre line, then right of it, each touching it. Alone, on it. */
function seatCentreUm(inWindow: readonly Seated[], index: number): number {
  if (inWindow.length === 1) return 0;
  const half = (inWindow[index].wanted.sizeMm.widthMm * UM_PER_MM) / 2;
  return index === 0 ? -half : half;
}

function jobsOf(
  seats: readonly (Seated & { readonly centerXUm: number })[],
  minScanStep: (currentNa: number, doseUcCm2: number) => number,
): readonly RecommendedJob[] {
  const shots = seats.flatMap((seat) => {
    const { alignment, stepId } = seat.wanted;
    return seat.placed.map(({ pattern, xUm, yUm }) => ({
      key: [
        seat.window.letter,
        seat.currentNa,
        pattern.doseUcCm2,
        alignment.kind === "aligned" ? stepId : "shared",
      ].join("|"),
      job: {
        window: seat.window,
        currentNa: seat.currentNa,
        doseUcCm2: pattern.doseUcCm2,
        markers: markersAt(alignment, seat.centerXUm),
      },
      placement: {
        stepId,
        layers: pattern.layers,
        centerXUm: nm(seat.centerXUm + xUm),
        centerYUm: nm(yUm),
        widthUm: pattern.widthUm,
        heightUm: pattern.heightUm,
      },
    }));
  });
  return [...Map.groupBy(shots, (shot) => shot.key).values()].map((sharing) => {
    const { job } = sharing[0];
    return {
      ...job,
      scanStep: minScanStep(job.currentNa, job.doseUcCm2),
      placements: sharing.map((shot) => shot.placement),
    };
  });
}

/**
 * A chip's marks as its Jobs carry them, from the window's centre, or null.
 *
 * NULL FOR AN ALIGNED STEP WITHOUT P OR Q, which is a step that stays out: a Job
 * always has both, and naming the designer's R as P would be this module
 * inventing which mark is which.
 */
function markersAt(alignment: Alignment, chipCentreXUm: number): AlignmentMarkers | null {
  if (alignment.kind === "plain") return null;
  const { P, Q, R, S } = alignment.marks;
  if (P === undefined || Q === undefined) return null;
  const inWindow = (mark: MarkerPos): MarkerPos => ({ xUm: chipCentreXUm + mark.xUm, yUm: mark.yUm });
  return {
    armUm: DEFAULT_ARM_UM,
    widthUm: DEFAULT_CROSS_WIDTH_UM,
    p: inWindow(P),
    q: inWindow(Q),
    r: R === undefined ? null : inWindow(R),
    s: S === undefined ? null : inWindow(S),
  };
}

/** Which line of the pattern list a placement needs: one per drawing and set of layers, whatever the doses. */
export function patternLineKey(placement: Pick<RecommendedPlacement, "stepId" | "layers">): string {
  const layers = placement.layers?.map(layerKey).sort().join(",") ?? "all";
  return `${placement.stepId}|${layers}`;
}
