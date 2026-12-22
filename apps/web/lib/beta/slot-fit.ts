import {
  CALIBRATION_SECONDS,
  PER_LAYER_SECONDS,
  estimateExposureTimeFromCharge,
} from "@fab-dashboard/scheduling/fcfs";
import type { DictKey } from "@/lib/i18n";
import type { ExposureKind } from "./exposure-alignment";
import type { LayoutBBox, LayoutLayer } from "./layout-analysis";
import type { SlotRequirementSet } from "./slot-requirements";

/**
 * What the analyzer's measurement says about one layout against one slot.
 *
 * Pure. No database, no request, no analyzer call. Everything here reads the
 * per-layer area and bounding box that layouts.ts already stored from the
 * layout's analysis,
 * which is why the answer arrives the moment a designer picks a slot rather
 * than after a round trip to the sidecar.
 *
 * THE AREA IS MEASURED AND IS NEVER A TYPED FILL PERCENTAGE. area_um2 is
 * KLayout's region.area() over real polygons, taken once by the layout's analysis and stored
 * verbatim. An earlier prototype of this surface asked the designer for a
 * pattern-fill percentage instead and estimated an exposure in hours where the
 * real figure is minutes. Nothing in this file accepts a number a person typed
 * about geometry; the only typed value it reads is the dose, which is a process
 * parameter and not a measurement.
 */

/** Micrometres are what the analyzer answers and what the stored columns hold, so every conversion to a readable unit happens here. */
const MICROMETRES_PER_MILLIMETRE = 1000;

/**
 * How far off the origin a pattern's measured centre may sit, in millimetres.
 *
 * Not zero, although the requirement says centred. The number compared against
 * is the centre of a bounding box, and a layout centred by construction still
 * reports an offset when what it holds is asymmetric: a label down one side
 * moves the box without moving the design's intent. Zero would refuse those.
 *
 * 0.1 mm because the thing the rule protects is that the machine's coordinates
 * and the layout's agree, and an e-beam write field here is 1 mm, so a tenth of
 * a field is comfortably inside the one the pattern would be written in. It is
 * the one figure in this file nobody has measured, and a slot that wants it
 * tighter needs its own number on the requirement set rather than a change
 * here.
 */
export const CENTRE_TOLERANCE_MM = 0.1;

/** A tenth of a micrometre, which is below anything this lab draws and above the float noise of summing two stored coordinates. */
const EXTENT_TOLERANCE_MM = 0.0001;

/**
 * One rule of a requirement set, named.
 *
 * A union rather than a string, so the dictionary record below is exhaustive
 * and a rule added without its two sentences fails tsc rather than rendering as
 * a key.
 */
export type FitRuleName = "marker_layer" | "pattern_extent" | "pattern_centre";

/**
 * A rule's verdict as a designer reads it: what the slot asks for, what the
 * analyzer measured, and whether the two agree.
 *
 * Both numbers travel together because the refusal has to show both. A verdict
 * carrying only a boolean is one a designer cannot act on, and a verdict
 * carrying only the measured value is one they cannot check.
 */
export interface FitCheck {
  readonly rule: FitRuleName;
  readonly unit: "mm" | "count";
  readonly required: number;
  readonly measured: number;
  readonly satisfied: boolean;
}

/** The sentence each rule gets. Keyed on the union, so both languages go in together or tsc refuses. */
export const FIT_RULE_KEYS: Readonly<Record<FitRuleName, DictKey>> = {
  marker_layer: "betaBookFitMarkerLayer",
  pattern_extent: "betaBookFitPatternExtent",
  pattern_centre: "betaBookFitPatternCentre",
};

function millimetres(micrometres: number): number {
  return micrometres / MICROMETRES_PER_MILLIMETRE;
}

/** Rounded for display and for comparison alike, so a designer never reads a number that differs from the one that was judged. */
function round(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

/**
 * WHAT IDENTIFIES A LAYER, IN ONE PLACE.
 *
 * A GDS layer is a number and a datatype, never the number alone. The pair was
 * already compared in two functions below, and the designer's own choice of
 * layers makes it four, which is the shape assumption this file would otherwise
 * repeat across every reader.
 *
 * Structural on purpose: the two things compared are a measured layer off the
 * analyzer, a requirement set's marker or field-block entry, and a record a
 * designer stored, and the only thing those three have in common is this pair.
 *
 * A LAYER THE DESIGNER CHOSE IS EXACTLY THIS AND NOTHING MORE. It used to be
 * `ExposedLayer`, the pair plus a dose of its own, and the dose is gone: 1개
 * dose에 여러 개 레이어를 지정하는 식으로 가야 함, so the step carries the one
 * dose and a choice carries only which layers it writes. A second name for this
 * pair was the only thing that interface still held.
 */
export interface GdsLayerId {
  readonly layer: number;
  readonly datatype: number;
}

export function sameGdsLayer(a: GdsLayerId, b: GdsLayerId): boolean {
  return a.layer === b.layer && a.datatype === b.datatype;
}

function isMarkerLayer(layer: LayoutLayer, set: SlotRequirementSet): boolean {
  return sameGdsLayer(layer, set.alignMarkers);
}

/**
 * The field blocks, which the template draws and an exposure does not write.
 *
 * They are solid 1 mm squares tiling the whole allotted area, because the owner
 * needs the boundary of each field stated exactly. Measured on base.gds: 225 of
 * them merging into one solid 15 by 15 mm square, 225 mm2. The design rules
 * recommend merging a layout with that template, so counting this layer as
 * pattern prices every commissioned exposure against 225 mm2 where the bookings
 * recipe records 1.48 mm2 as 21 minutes.
 */
function isFieldBlockLayer(layer: LayoutLayer, set: SlotRequirementSet): boolean {
  return sameGdsLayer(layer, set.fieldBlocks);
}

/**
 * The layers that ARE the pattern: every layer the file has area on except the
 * two the slot's template draws.
 *
 * THIS IS THE DEFAULT AND THE BOUND, AND IT STOPPED BEING EVERYTHING THE BEAM
 * MAY WRITE. Two questions were being asked of this one list. A dose that names
 * no layers takes this, and the extent and centre rules are measured over this,
 * and both of those are questions about the designer's own pattern. What a dose
 * may write when it NAMES a layer is `writableLayers` below, which is wider by
 * the align markers.
 *
 * Markers are out of this list for the reason the marker rule measures them
 * against the chip rather than the pattern square. Markers are not the pattern.
 * A default holding them would inflate the area a silent dose is priced on,
 * which is a figure no designer asked for; and `pattern_extent` measured over them would read the 22 mm chip
 * and refuse every correct file.
 *
 * A layer with no area is dropped rather than counted, because a layer the file
 * declares and draws nothing on costs no exposure time and spans no extent.
 */
export function patternLayers(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet | null,
): readonly LayoutLayer[] {
  return layers.filter(
    (layer) =>
      layer.area_um2 > 0 && (set === null || (!isMarkerLayer(layer, set) && !isFieldBlockLayer(layer, set))),
  );
}

/**
 * The layers a dose may write when it names them: every layer the file has area
 * on except the field blocks.
 *
 * A DESIGNER MAY BUY THEMSELVES A MARKER AND MAY NEVER BUY THE FIELD BLOCKS,
 * which is the owner's own split: `필드 블록인 100/0 레이어는 아예 선택을 할
 * 수 없도록 하는거지 ... 99/0 레이어는 마커 레이어인데, 노광 시간에 포함이
 * 될 수도 안 될 수도 있으니까 ... 노광 시간 계산식에도 넣어서 포함 여부도 정할 수
 * 있도록 하는거지`. The field blocks are 225 mm2 of solid 1 mm squares against a
 * commissioned pattern's 1.48, which is a 30-minute window refusing a booking at
 * 93 minutes, and no tick anywhere may reach that. Writing the marker layer is
 * a real thing to ask the beam for, and whether this job asks is the designer's.
 *
 * NAMED AND NOT A DEFAULT, WHICH IS THE WHOLE OF WHY THIS IS A SECOND LIST
 * RATHER THAN A WIDER `patternLayers`. Every row written before the markers
 * became choosable states no layers, and a default taken from this list would
 * quietly start pricing their markers in. `exposedGroups` is where the two
 * lists meet one group at a time.
 *
 * A layer with no area is dropped for `patternLayers`' reason.
 */
export function writableLayers(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet | null,
): readonly LayoutLayer[] {
  return layers.filter(
    (layer) => layer.area_um2 > 0 && (set === null || !isFieldBlockLayer(layer, set)),
  );
}

/**
 * The pattern this exposure writes, which is the only thing `pattern_extent` and
 * `pattern_centre` are measured over.
 *
 * NOT WHAT THE BEAM WRITES, AND THIS FUNCTION WAS CALLED `exposedLayers` WHILE
 * IT ANSWERED BOTH. A marker the designer ticks is exposed and is not here.
 * Marks are usually drawn outside the pattern they align, so admitting one here
 * would make `pattern_extent` measure the marks and refuse such a layout. What
 * the beam writes is `exposedGroups`, and the two questions are two functions
 * now.
 *
 * THE SLOT'S REQUIREMENT SET WINS AND THE CHOICE ONLY NARROWS. The two filters
 * are not peers. The set says which layers can be the pattern at all, because
 * the align markers and the field blocks are drawn by the template: counted as
 * pattern they price `fits.gds` at 37.480 mm2 over two layers instead of
 * 1.480 mm2 over one. The choice says which of those the designer wants *this
 * time*. So the composition is an intersection in that order rather than two
 * filters either way round.
 *
 * A null choice is every pattern layer, and it is what every row written before
 * this read means. It is absence rather than a list holding everything, because
 * a stored list of every layer would be a copy of the file's own layer table
 * that goes stale the moment the layout is re-uploaded with a layer more.
 *
 * An empty choice cannot arrive here: the write schema demands at least one
 * entry and the form drops the key when its list empties, so a designer who
 * unticks everything is back to the null case. A choice that meets the pattern
 * layers nowhere *can* arrive, from a stale layer number or from ticking the
 * marker layer alone, and a box with no pattern in it passes the two rules
 * vacuously. That is the right answer rather than a gap: an exposure writing
 * only the markers breaks no bound on the pattern square, and whether it writes
 * anything at all is `exposedGroups`' question, which bookings.ts answers with
 * `no_exposed_layer`.
 */
export function boundedLayers(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet | null,
  chosen: readonly GdsLayerId[] | null,
): readonly LayoutLayer[] {
  const pattern = patternLayers(layers, set);
  if (chosen === null) return pattern;
  return pattern.filter((layer) => chosen.some((pick) => sameGdsLayer(pick, layer)));
}

/**
 * One of the doses an exposure step writes, with the layers that dose writes, as
 * the step stored it.
 *
 * The layer list is `null` for a group that stated none, which means every
 * pattern layer. step-registry.ts's `exposuresSchema` carries that decision.
 */
export interface ExposureGroupChoice {
  readonly doseUcCm2: number;
  readonly layers: readonly GdsLayerId[] | null;
}

/**
 * The doses this step writes and the layers each one writes, read off the step's
 * own parameters.
 *
 * HERE AND NOT IN bookings.ts, because the chip page's own estimate box reads
 * the same step and has to price it the way the gate does. bookings.ts reaches
 * the database, so a client component could not import it from there.
 *
 * READ DEFENSIVELY RATHER THAN TRUSTED. The row reached here through
 * STORED_STEP_PARAMS, which states the shape and none of the bounds on purpose,
 * and this gate prices equipment time off what it finds.
 *
 * A DOSE THIS BOUNDARY CANNOT PRICE REFUSES THE WHOLE STEP AND IS NEVER DROPPED
 * FROM IT, which is the one rule here worth stating twice. Dropping the group
 * would book the step without the minutes that dose takes, where the honest
 * answer is `dose_missing` naming the step to go and fix. A step whose every
 * group is illegible got that refusal anyway; this makes one illegible group get
 * it too.
 *
 * A group's layer list is read the other way, because a layer is not a price. An
 * entry that cannot be read is dropped, and a list that empties that way answers
 * null, because "nothing is legible here" and "this dose named no layers" are
 * the same instruction to everything downstream: it writes every pattern layer.
 * `exposedGroups` is what resolves that.
 */
export function exposuresOf(
  plannedParams: Readonly<Record<string, unknown>>,
): readonly ExposureGroupChoice[] {
  const stored = plannedParams.exposures;
  if (!Array.isArray(stored)) return [];
  const groups = stored.map((group) => {
    const { doseUcCm2, layers } = (group ?? {}) as { doseUcCm2?: unknown; layers?: unknown };
    return typeof doseUcCm2 === "number" && Number.isFinite(doseUcCm2) && doseUcCm2 > 0
      ? { doseUcCm2, layers: chosenLayersOf(layers) }
      : null;
  });
  return groups.includes(null) ? [] : (groups as readonly ExposureGroupChoice[]);
}

/** One group's layer list, or null for the group that named none and writes every pattern layer. */
function chosenLayersOf(stored: unknown): readonly GdsLayerId[] | null {
  if (!Array.isArray(stored)) return null;
  const chosen = stored.flatMap((entry) => {
    const { layer, datatype } = (entry ?? {}) as { layer?: unknown; datatype?: unknown };
    if (!Number.isInteger(layer) || !Number.isInteger(datatype)) return [];
    return [{ layer: layer as number, datatype: datatype as number }];
  });
  return chosen.length === 0 ? null : chosen;
}

/** One of those groups resolved against what the file measures and what the slot allows. */
export interface ExposedGroup {
  readonly doseUcCm2: number;
  readonly layers: readonly LayoutLayer[];
}

/**
 * Each group's dose beside the layers it actually writes.
 *
 * EACH GROUP IS RESOLVED BY ITSELF. A layer two groups name is in both answers,
 * because the beam writes it once at each dose, and everything that sums over
 * these groups charges it twice for the same reason. Nothing one group names
 * takes a layer from another.
 *
 * A GROUP THAT STATED NO LAYERS WRITES EVERY PATTERN LAYER, which is what a
 * single-group step and every row written before this field mean.
 *
 * SO THE TWO BRANCHES READ TWO LISTS AND THAT IS THE OWNER'S DECISION, NOT AN
 * ASYMMETRY TO TIDY AWAY. A group that NAMES its layers reaches
 * `writableLayers`, which holds the align markers, because `노광 시간에 포함이
 * 될 수도 안 될 수도 있으니까, 고를 수 있게 하고 ... 노광 시간 계산식에도
 * 넣어서`. A group that states none reaches `patternLayers`, which does not:
 * every row stored before this change states none, and an empty list read off
 * the wider list would start pricing the markers of every one of them without
 * anybody ticking a box. Neither branch reaches the field blocks.
 *
 * A group can resolve to no layer at all and that is not an error: a stale
 * layer number, or a group naming only the field blocks. Such a group costs no
 * write time and no setup, which is the same answer this gives a
 * chosen layer the file draws nothing on. The refusal is for the exposure as a
 * whole writing nothing, which bookings.ts answers with `no_exposed_layer`.
 */
export function exposedGroups(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet | null,
  groups: readonly ExposureGroupChoice[],
): readonly ExposedGroup[] {
  const pattern = patternLayers(layers, set);
  const writable = writableLayers(layers, set);
  return groups.map((group) => {
    // Bound, because a property's narrowing does not survive into the closure.
    const names = group.layers;
    return {
      doseUcCm2: group.doseUcCm2,
      layers:
        names === null
          ? pattern
          : writable.filter((layer) => names.some((pick) => sameGdsLayer(pick, layer))),
    };
  });
}

/** Every layer this exposure writes, once for each group that writes it. */
export function exposedGroupLayers(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet | null,
  groups: readonly ExposureGroupChoice[],
): readonly LayoutLayer[] {
  return exposedGroups(layers, set, groups).flatMap((group) => group.layers);
}

export function markerLayers(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet,
): readonly LayoutLayer[] {
  return layers.filter((layer) => layer.area_um2 > 0 && isMarkerLayer(layer, set));
}

/**
 * The box that contains every one of these layers.
 *
 * null for an empty selection, which is a real state: a layout with nothing on
 * any pattern layer has no extent and no centre, and answering zero would make
 * it read as a perfectly centred point.
 */
export function unionBBox(layers: readonly LayoutLayer[]): LayoutBBox | null {
  if (layers.length === 0) return null;
  return layers.reduce<LayoutBBox>(
    (box, layer) => ({
      xmin: Math.min(box.xmin, layer.bbox.xmin),
      ymin: Math.min(box.ymin, layer.bbox.ymin),
      xmax: Math.max(box.xmax, layer.bbox.xmax),
      ymax: Math.max(box.ymax, layer.bbox.ymax),
    }),
    layers[0].bbox,
  );
}

/**
 * Every rule of a set, judged against one layout's stored measurement, in the
 * order a designer can act on them.
 *
 * The marker rule comes first because a missing marker layer is the one failure
 * that says nothing about the pattern, and a designer reading a list wants the
 * structural problem before the dimensional ones.
 *
 * THE MARKER RULE IS ASKED OF AN ALIGNED EXPOSURE ONLY. A plain exposure finds
 * no pattern already written, so it needs no marks and gets no layer-99 check.
 * WHERE the marks sit is no rule of the slot's: marks are made and placed
 * differently by different people, and an aligned step carries the centres its
 * designer typed rather than a template's.
 *
 * Every rule is returned whether it passed or failed. The caller decides what
 * to do with the failures, and a designer who has fixed two of three wants to
 * see the two that now pass rather than a list that silently shortens.
 *
 * THE EXTENT AND THE CENTRE FOLLOW THE DESIGNER'S CHOICE, AND THAT IS A REAL
 * CHANGE IN WHAT PASSES. Both rules ask about the pattern that will be written,
 * so a layer nobody is exposing has no business failing them: a layout carrying
 * one good layer and one that overruns the 15 mm square used to be refused
 * outright, and a designer who exposes only the good layer now books.
 *
 * THE MARKER RULE IS UNTOUCHED BY THE CHOICE, AND THE REASON IS NO LONGER
 * THAT NOBODY CHOOSES A MARKER. A designer can now ask the beam to write the
 * marker layer, which `exposedGroups` prices, and layer 99 stays free to tick.
 * An aligned exposure needs its marks on the chip whether or not this exposure
 * writes them, so `markerLayers` reads the file and never the choice; and
 * `boundedLayers` holds a chosen marker out of the pattern box, because marks
 * drawn outside the pattern would otherwise fail the pattern square.
 */
export function checkLayoutFit(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet,
  exposureKind: ExposureKind,
  chosen: readonly GdsLayerId[] | null = null,
): readonly FitCheck[] {
  const patternBox = unionBBox(boundedLayers(layers, set, chosen));
  const dimensions = [patternExtentCheck(patternBox, set), patternCentreCheck(patternBox)];
  if (exposureKind === "plain") return dimensions;

  const markers = markerLayers(layers, set);
  return [
    {
      rule: "marker_layer",
      unit: "count",
      required: 1,
      measured: markers.length,
      satisfied: markers.length >= 1,
    },
    ...dimensions,
  ];
}

/** The pattern's widest edge against the square it has to fit inside. One number, because a square has one bound and the wider edge is the one that fails. */
function patternExtentCheck(patternBox: LayoutBBox | null, set: SlotRequirementSet): FitCheck {
  const required = set.patternSquareMm;
  if (patternBox === null) {
    return { rule: "pattern_extent", unit: "mm", required, measured: 0, satisfied: true };
  }
  const measured = round(
    millimetres(Math.max(patternBox.xmax - patternBox.xmin, patternBox.ymax - patternBox.ymin)),
    3,
  );
  return {
    rule: "pattern_extent",
    unit: "mm",
    required,
    measured,
    satisfied: measured <= required + EXTENT_TOLERANCE_MM,
  };
}

/** How far the pattern's measured centre sits from the origin. Required is zero, and CENTRE_TOLERANCE_MM says why the comparison is not exact. */
function patternCentreCheck(patternBox: LayoutBBox | null): FitCheck {
  if (patternBox === null) {
    return { rule: "pattern_centre", unit: "mm", required: 0, measured: 0, satisfied: true };
  }
  const measured = round(
    millimetres(
      Math.max(
        Math.abs((patternBox.xmin + patternBox.xmax) / 2),
        Math.abs((patternBox.ymin + patternBox.ymax) / 2),
      ),
    ),
    3,
  );
  return {
    rule: "pattern_centre",
    unit: "mm",
    required: 0,
    measured,
    satisfied: measured <= CENTRE_TOLERANCE_MM,
  };
}

/** What one exposure costs a slot, with the figures a designer needs to see beside the minutes. */
export interface ExposureReservation {
  /** Whole minutes, which is the unit a window's duration_minutes is in. */
  readonly reservedMinutes: number;
  /**
   * The midpoint in the same whole minutes, so a surface showing both figures
   * does not round seconds itself. Rounded by the rule `reservedMinutes` uses,
   * which ceils: a reservation may not come in under what it asked for, and a
   * second rule here would make two screens disagree by a minute on one
   * exposure.
   */
  readonly calculatedMinutes: number;
  /** The midpoint estimate in seconds, shown beside the reservation so the dose band is visible rather than folded away. */
  readonly calculatedSeconds: number;
  readonly maxSeconds: number;
  /** Measured, summed over the layers this exposure writes. Never derived from a typed fill figure. */
  readonly patternAreaUm2: number;
  /**
   * How many layers these minutes write, counted once per dose.
   *
   * IT IS A COUNT OF LAYERS WRITTEN AND NOT OF DISTINCT LAYERS. The beam writes a
   * layer two doses name twice, so a dose test of one layer at three doses reads
   * 3 here and three times the layer's area beside it. It is what a reader checks
   * the area against and no part of the overhead, which is per dose.
   */
  readonly patternLayerCount: number;
  /**
   * The doses these minutes were priced at, one per group that writes a layer,
   * in the order the step names them.
   *
   * D130. A RESERVATION THAT CANNOT EXPLAIN ITS OWN MINUTES. The area and the
   * layer count stopped deciding the price when a step gained a dose per group,
   * and measured, two chips off one layout both reading `7.400 mm²` and `2`
   * came out at 92 and 1442 minutes. The doses are the whole of that
   * difference and were the one input the figures did not carry.
   *
   * A RUN AND NOT ONE NUMBER, for `reserveExposure`'s own reason below: the
   * charge is a sum of products and there is no single dose the whole area
   * could be multiplied by. A group resolving to no layer is left out, because
   * its dose priced nothing and naming it would offer a reader a figure the
   * minutes do not come from.
   */
  readonly dosesUcCm2: readonly number[];
}

/**
 * One layout written inside one exposure, with the doses it is written at.
 *
 * A LAYOUT AND NOT A LAYER LIST, which is why the requirement set travels on it.
 * `exposedGroups` resolves every group against ONE layout's measured layers, so
 * two layouts flattened into one array and two groups flattened beside them is a
 * merge rather than a sum.
 *
 * WHAT THAT MERGE COSTS IS THE LAYERS THE TWO PATTERNS SHARE. A group is matched
 * against every copy of a layer in the flattened array, whichever pattern the
 * copy came from, so each pattern's group writes its own copy and the other's
 * too. The merge overprices and never drops a copy, and batch-exposure.test.ts
 * pins the case where the two patterns pick differently.
 */
export interface ExposurePattern {
  readonly layers: readonly LayoutLayer[];
  readonly set: SlotRequirementSet | null;
  /** The doses this pattern is written at, each with its own layers. At least one, which the write schema demands. */
  readonly exposures: readonly ExposureGroupChoice[];
}

/**
 * Every layer one run of patterns writes, as the charge the beam has to deliver
 * and the figures a reader checks that charge against.
 *
 * `area × dose` HAPPENS HERE AND NOWHERE ELSE ON THIS SURFACE. D130 is what a
 * second site costs. Two chips off one layout, both reading 7.400 mm² over two
 * layers, were priced at 92 and 1442 minutes, and the doses were the whole of
 * the difference.
 */
interface WrittenRun {
  /** Sum over every layer written of its measured area times the dose that layer runs at. */
  readonly areaDoseUm2UcCm2: number;
  readonly writtenLayerCount: number;
  readonly patternAreaUm2: number;
  readonly patternsWritten: number;
}

function writtenRun(patterns: readonly ExposurePattern[]): WrittenRun {
  const perPattern = patterns.map((pattern) =>
    exposedGroups(pattern.layers, pattern.set, pattern.exposures),
  );
  const groups = perPattern.flat();
  const written = groups.flatMap((group) => group.layers);
  return {
    areaDoseUm2UcCm2: groups.reduce(
      (total, group) =>
        total + group.layers.reduce((area, layer) => area + layer.area_um2, 0) * group.doseUcCm2,
      0,
    ),
    writtenLayerCount: written.length,
    patternAreaUm2: written.reduce((total, layer) => total + layer.area_um2, 0),
    patternsWritten: perPattern.filter((pattern) => pattern.some((group) => group.layers.length > 0))
      .length,
  };
}

/**
 * What one e-beam step costs: every dose it names is a Job of one Batch.
 *
 * ONE DOSE IS ONE JOB, WHICH IS THE OWNER'S RULE AND THE MACHINE'S: `노광 도즈가
 * 다른 레이어는 다른 Job으로 취급해야 하는데 (Job 1개당 dose 1개 원칙이기
 * 때문임.)`. So the setup is charged once per dose that writes, whatever number
 * of layers that dose writes, and two groups at one dose are one Job. This used
 * to charge it per layer, so the flow page and the Batch built from the same step
 * said two figures.
 *
 * NO ARITHMETIC OF ITS OWN. `reserveExposedJobs` below is the whole of it, and
 * three callers reach it from here: the booking gate, the flow page's 예상 노광
 * 시간 box and the calculator on 내 레이아웃.
 *
 * THE CURRENT IS THE CALLER'S. At the booking gate it is the slot's and never the
 * step's, because the opener fixes it and everybody in the window amortises the
 * reload. The other two take the designer's, because a question asked before any
 * slot exists has no slot to ask.
 *
 * THE RESERVATION IS THE UPPER END OF THE DOSE BAND, not the midpoint. The
 * formula answers a calculated figure with a -10/+20 per cent PEC band around the
 * write time, and the window's length is what absorbs that uncertainty. Reserving
 * the midpoint means half the bookings overrun the window they were accepted
 * into, which is the schedule nobody trusts.
 *
 * THE DOSES ARE THE DESIGNER'S AND THE SUM IS OVER THEM. 노광할 dose를 선택하고,
 * 레이어를 맞추어 선택해주면 이에 맞게 노광 시간을 계산해 예약하는 게 맞음, and
 * 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어
 * 지정해주는 식으로. A fine grating at 6000 and coarse pads at 300 is one loading
 * whose charge is two products added together.
 *
 * A stage move, a height sense and a mark detection are real costs of an entry on
 * the positionlist, and the formula has no term for them.
 */
export function reserveExposure({
  layers,
  set,
  exposures,
  beamCurrentNa,
}: {
  readonly layers: readonly LayoutLayer[];
  readonly set: SlotRequirementSet | null;
  /** The doses this step writes, each with its own layers. At least one, which the write schema demands. */
  readonly exposures: readonly ExposureGroupChoice[];
  readonly beamCurrentNa: number;
}): ExposureReservation {
  const doses = [...new Set(exposures.map((group) => group.doseUcCm2))];
  const batch = reserveExposedJobs({
    jobs: doses.map((dose) => ({
      beamCurrentNa,
      patterns: [{ layers, set, exposures: exposures.filter((group) => group.doseUcCm2 === dose) }],
    })),
  });
  return {
    reservedMinutes: batch.reservedMinutes,
    calculatedMinutes: batch.calculatedMinutes,
    calculatedSeconds: batch.calculatedSeconds,
    maxSeconds: batch.maxSeconds,
    patternAreaUm2: batch.patternAreaUm2,
    patternLayerCount: batch.patternLayerCount,
    dosesUcCm2: exposedGroups(layers, set, exposures)
      .filter((group) => group.layers.length > 0)
      .map((group) => group.doseUcCm2),
  };
}

/**
 * What one more Job adds to a Batch beyond its own writing.
 *
 * `PER_LAYER_SECONDS`, which is 30, and the substitution is the owner's own:
 * `기존 공식에서 Job 개수 = 레이어 개수 로 생각해서 계산하면 될거야 아마 ㅇㅇ`.
 * Read literally that puts the Batch's Job count where the formula takes a layer
 * count, so the term proportional to the Job count is the 30 s one and the fixed
 * 120 s is charged once for the Batch.
 *
 * THE OTHER READING IS 120 PER JOB AND IT IS ONE LINE AWAY. `여러 Job이 있는
 * 경우에 그 사이사이에 cal 시간이 들어가서 시간이 늘어나는거임` names a
 * calibration between Jobs, and `CALIBRATION_SECONDS` is what a calibration
 * costs everywhere else in this file. Measured on a four-Job Batch the two
 * readings are 240 s and 480 s of overhead. Whichever the column does, the
 * change is this constant and nothing else.
 */
export const PER_JOB_SECONDS = PER_LAYER_SECONDS;

/** One Job of a Batch: the patterns it writes, at the current and doses its own row names. */
export interface ExposureJob {
  readonly patterns: readonly ExposurePattern[];
  readonly beamCurrentNa: number;
}

/**
 * What the beam spends writing one Job, and nothing its Batch charges once.
 *
 * THE SECONDS ARE SPELT `write…` SO THEY CANNOT BE READ AS A TOTAL.
 * `ExposureReservation` carries `calculatedSeconds` with the overhead folded in,
 * and a Job's share has no overhead in it at all, so two fields of one name
 * meaning two things is the mistake a surface printing both would make. Summing
 * these over a Batch's Jobs is short of the Batch's own figure by exactly the
 * overhead, which is the arithmetic `reserveExposedJobs` does and the reason a
 * reader must not add the lines up themselves.
 */
export interface JobWrite {
  readonly writeCalculatedSeconds: number;
  readonly writeMaxSeconds: number;
  /**
   * The same two figures in whole minutes, ceiled by `ExposureReservation`'s own
   * rule and for its own reason, which is that a second rounding rule is how two
   * screens come to disagree by a minute about one exposure. The lines do not
   * add up to the Batch's minutes and are not meant to; the overhead and three
   * ceilings are both in the way.
   */
  readonly writeCalculatedMinutes: number;
  readonly writeMaxMinutes: number;
  /** Measured, summed over the layers this Job writes. Never derived from a typed fill figure. */
  readonly patternAreaUm2: number;
  /** Layers written rather than distinct layers, for `ExposureReservation.patternLayerCount`'s reason. */
  readonly patternLayerCount: number;
  readonly patternsWritten: number;
}

/**
 * What a whole Batch costs the column, which is the unit an exposure is made in.
 *
 * `노광은 Batch 단위로 되는거고.` One figure per Batch, with each Job's write
 * time beside it as the breakdown that figure is made of.
 */
export interface BatchReservation {
  /** Whole minutes at the top of the dose band, which is what a window would have to hold. */
  readonly reservedMinutes: number;
  /** The midpoint in the same whole minutes, ceiled by the same rule so two screens cannot differ by a minute. */
  readonly calculatedMinutes: number;
  readonly calculatedSeconds: number;
  readonly maxSeconds: number;
  /**
   * How many Jobs these minutes carry a `PER_JOB_SECONDS` setup for.
   *
   * A JOB THAT WRITES NOTHING IS NOT ONE OF THEM. The term is what the column
   * spends arriving at a Job and writing it, and a Job with no pattern placed,
   * or with every layer it names excluded by the requirement set, is a Job the
   * beam never sits down to. Counting it would charge the Batch for an entry the
   * machine's own positionlist does not hold. It is also the only reading under
   * which this figure, `patternsWritten` and the area can be made to add up.
   */
  readonly chargedJobCount: number;
  readonly patternAreaUm2: number;
  readonly patternLayerCount: number;
  readonly patternsWritten: number;
  /** One per Job the caller named, in that order, whether or not it writes anything. */
  readonly jobs: readonly JobWrite[];
}

/**
 * The Batch's one figure: every Job's writing, plus one calibration, plus one
 * setup per Job that writes.
 *
 * THE SUM IS OVER JOBS BECAUSE THE CURRENT IS A JOB'S. `ebeam_jobs` carries
 * `current_na` and `dose_uc_cm2` per row, and time is charge over current, so a
 * Batch's charge cannot be totalled and divided once. Each Job's charge is
 * divided by that Job's own current and the seconds are what add. Two Jobs at 5
 * and 2 nA off the same layout are not two halves of anything.
 *
 * THE PATTERNS INSIDE A JOB ADD CHARGE AND NO OVERHEAD, which is the half
 * `f01793c` had backwards. `estimateExposureTimeFromCharge` is called per Job
 * with its overhead parameters at nought, so the only figure that moves when a
 * Job gains a pattern is the charge, and the only figure that moves when the
 * Batch gains a Job is `chargedJobCount`.
 *
 * NO SECOND FORMULA, WHICH IS WHY THE OVERHEAD IS ZEROED RATHER THAN SUBTRACTED.
 * The write time is still `estimateExposureTimeFromCharge`'s, down to the `1e-8`
 * that turns µm² µC/cm² into µC and the nA-to-µA conversion beside it, and the
 * charge is still `writtenRun`'s. What this adds is one sum and one overhead
 * term, and the term is that function's own `calibrationSeconds + perLayerSeconds
 * × layerCount` with the Job count in the layer slot.
 *
 * THE BAND IS ON THE WRITING AND NOT ON THE OVERHEAD, which falls out of summing
 * each Job's own `timeMaxSeconds` and adding the overhead once. PEC moves a dose
 * and a calibration does not scale with one.
 *
 * Ceiling, not round, for the same reason minutesBetween floors: a slot hands
 * out whole minutes and rounding down oversubscribes it by up to a minute per
 * booking.
 */
export function reserveExposedJobs({ jobs }: { readonly jobs: readonly ExposureJob[] }): BatchReservation {
  const writes: readonly JobWrite[] = jobs.map((job) => {
    const run = writtenRun(job.patterns);
    // The overhead is the Batch's, so this call is asked for the writing alone.
    // `layerCount` is still nought rather than the written count, because a
    // layer costs this model nothing beyond the charge it carries.
    const estimate = estimateExposureTimeFromCharge({
      areaDoseUm2UcCm2: run.areaDoseUm2UcCm2,
      currentNa: job.beamCurrentNa,
      layerCount: 0,
      calibrationSeconds: 0,
      perLayerSeconds: 0,
    });
    return {
      writeCalculatedSeconds: estimate.timeCalculatedSeconds,
      writeMaxSeconds: estimate.timeMaxSeconds,
      writeCalculatedMinutes: Math.max(1, Math.ceil(estimate.timeCalculatedSeconds / 60)),
      writeMaxMinutes: Math.max(1, Math.ceil(estimate.timeMaxSeconds / 60)),
      patternAreaUm2: run.patternAreaUm2,
      patternLayerCount: run.writtenLayerCount,
      patternsWritten: run.patternsWritten,
    };
  });
  const chargedJobCount = writes.filter((write) => write.patternLayerCount > 0).length;
  const overheadSeconds = CALIBRATION_SECONDS + PER_JOB_SECONDS * chargedJobCount;
  const calculatedSeconds =
    writes.reduce((total, write) => total + write.writeCalculatedSeconds, 0) + overheadSeconds;
  const maxSeconds =
    writes.reduce((total, write) => total + write.writeMaxSeconds, 0) + overheadSeconds;
  return {
    reservedMinutes: Math.max(1, Math.ceil(maxSeconds / 60)),
    calculatedMinutes: Math.max(1, Math.ceil(calculatedSeconds / 60)),
    calculatedSeconds,
    maxSeconds,
    chargedJobCount,
    patternAreaUm2: writes.reduce((total, write) => total + write.patternAreaUm2, 0),
    patternLayerCount: writes.reduce((total, write) => total + write.patternLayerCount, 0),
    patternsWritten: writes.reduce((total, write) => total + write.patternsWritten, 0),
    jobs: writes,
  };
}
