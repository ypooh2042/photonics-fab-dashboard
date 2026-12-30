import { countPhrase, type DictKey } from "@/lib/i18n";
import { shownMarkers, type AlignmentMarkers } from "../alignment-markers";
import type { CassetteWindow } from "../cassette";
import type { Job, Loading, PatternSlot, Placement } from "../ebeam-jobs";
import { layerKey } from "../exposure-layer-pick";
import { patternKey } from "../loading-pattern-list";
import { factRun, NBSP, withUnit } from "../fact-run";
import { patternFrame } from "../pattern-frame";
import { displayNameFor, type PersonNames } from "../person-name";
import { inThousands, midpoint, plainNumber, span } from "../plain-number";
import type { RequirementSetName } from "../slot-requirements";
import { mixedWindows } from "../substrate-thickness";
import { factsBlock, tableBlock, type DocBlock, type Fact } from "./doc-model";
import { filled, point, type Voice } from "./voice";
import { missesOf, missingLayers, offTargetsIn, type OffTarget } from "./off-target";
import { placementsOffTheFigure, windowFigure } from "./window-figure";
import { layersText, readLayers, RULES_WITHOUT_A_SLOT } from "./written-layers";

/**
 * The cassette, chips and patterns are common to a Batch. Each window
 * then travels with its Jobs and placement tables, even across page turns.
 *
 * THE ONE PLACE A BATCH IS PRINTED FROM. A flow's document, a slot's and the
 * button in the 모의 JobMaker all end in it, so the three cannot come to say
 * different things about one arrangement.
 *
 * THE COORDINATES ARE THE STORED ONES IN THE SCREEN'S OWN UNITS: millimetres
 * for where a chip sits, micrometres for everything the machine takes in
 * micrometres. Each column says which in its header. A stored figure is printed
 * to its last digit, and one worked out here is worked out exactly, both by
 * plain-number.ts.
 */

/** The slot a Batch was built for, as far as its pages are read against it. */
export interface BatchSlot {
  readonly process: string;
  readonly onDate: string;
  readonly currentNa: number | null;
  /** The 규약 a layout is checked against for this slot, which also says which layers an exposure writes. */
  readonly requirementSet: RequirementSetName | null;
  /** Every step booked in the slot now. A placing of any other was put off or cancelled after it was placed. */
  readonly requestedSteps: ReadonlySet<number>;
}

export interface BatchSheet {
  readonly loading: Loading;
  /** Whose chip each step pattern is on, by step. A step missing from it prints no name. */
  readonly owners: ReadonlyMap<number, PersonNames>;
  /** Null where the Batch was built for none. */
  readonly slot: BatchSlot | null;
}

const CURRENT = "nA";
const DOSE = "µC/cm²";

export const doseText = (doseUcCm2: number) => withUnit(plainNumber(doseUcCm2), DOSE);
export const currentText = (currentNa: number) => withUnit(plainNumber(currentNa), CURRENT);

export function batchBlocks(sheet: BatchSheet, voice: Voice): readonly DocBlock[] {
  const { t } = voice;
  const { loading, slot } = sheet;
  const windows = usedWindows(loading);
  return [
    { kind: "heading", level: 1, text: loading.name },
    ...factsBlock([
      { label: t("betaPdfCassette"), value: loading.cassetteType },
      slot === null ? null : { label: t("betaHeldSlot"), value: factRun([slot.process, slot.onDate]) },
      slot === null || slot.currentNa === null
        ? null
        : { label: t("betaPdfSlotCurrent"), value: currentText(slot.currentNa) },
    ]),
    ...batchWarnings(sheet, voice),
    ...chipBlocks(loading, voice),
    ...patternBlocks(sheet, voice),
    ...windows.map((win, index): DocBlock => ({
      kind: "together",
      blocks: [
        ...(index === 0 ? [{ kind: "text" as const, tone: "meta" as const, text: t("betaPdfFigureKey") }] : []),
        windowBlock(loading, win, voice),
        ...loading.jobs.filter((job) => job.window.letter === win.letter).map((job) => jobBlock(job, sheet, voice)),
      ],
    })),
    ...(loading.jobs.length === 0 ? [{ kind: "text" as const, text: t("betaLoadingJobsNone") }] : []),
  ];
}

/** The windows holding a chip or shot by a Job, in seat order. */
function usedWindows(loading: Loading): readonly CassetteWindow[] {
  const used = new Set([...loading.chips, ...loading.jobs].map((one) => one.window.letter));
  return loading.windows.filter((win) => used.has(win.letter));
}

/** A placement whose pattern is alive and is not in this reader's own list, so its letter and its size are unknown to them. */
export const isUnnamed = (placement: Placement) => placement.letter === null && placement.pattern !== null;

/** A placing of a step nobody has booked in this Batch's slot now, among the ones this reader may name. */
const isNotRequested = (placement: Placement, slot: BatchSlot | null) =>
  slot !== null &&
  placement.letter !== null &&
  placement.pattern?.kind === "step" &&
  !slot.requestedSteps.has(placement.pattern.stepId);

const rulesOf = (slot: BatchSlot | null) => (slot === null ? RULES_WITHOUT_A_SLOT : slot.requirementSet);

const OFF_TARGET_KEYS = {
  off_window: { warning: "betaPdfOffWindowPlacements", row: "betaPdfOffWindowPlacing" },
  off_chip: { warning: "betaPdfOffChipPlacements", row: "betaPdfOffChipPlacing" },
} as const satisfies Readonly<Record<OffTarget, Readonly<Record<string, DictKey>>>>;
const OFF_TARGETS = Object.keys(OFF_TARGET_KEYS) as readonly OffTarget[];

/** What a placing's own row says to check: that nobody asked for it now, and that it lands on nothing. */
function placementChecks(placement: Placement, job: Job, { loading, slot }: BatchSheet, { t }: Voice): string {
  const key = placement.pattern === null ? null : patternKey(placement.pattern);
  const pattern = loading.patterns.find((one) => patternKey(one) === key);
  const misses = pattern === undefined ? [] : missesOf({ loading, job, placement, pattern }, rulesOf(slot));
  return factRun([
    ...(isNotRequested(placement, slot) ? [t("betaPdfNotRequestedPlacing")] : []),
    ...misses.map((miss) => `${t(OFF_TARGET_KEYS[miss.off].row)}${missingLayers(miss)}`),
  ]);
}

/** Everything the builder warns of about the whole Batch, and what the figures under it cannot show. */
function batchWarnings({ loading, slot }: BatchSheet, { t, lang }: Voice): readonly DocBlock[] {
  const placements = loading.jobs.flatMap((job) => job.placements);
  const unnamed = placements.filter(isUnnamed).length;
  const letters = [
    ...new Set(placements.flatMap((one) => (one.letter !== null && isNotRequested(one, slot) ? [one.letter] : []))),
  ];
  const off = offTargetsIn(loading, rulesOf(slot));
  const placed = new Set(placements.map((one) => one.letter));
  const gone = loading.patterns.flatMap((pattern) => {
    if (!placed.has(pattern.letter)) return [];
    const { notInFile } = readLayers(pattern.layoutLayers, rulesOf(slot), pattern.exposedLayers);
    return notInFile.length === 0 ? [] : [{ letter: pattern.letter, layers: notInFile.map(layerKey).join(", ") }];
  });
  return [
    ...(loading.unresolvedPlacementCount === 0
      ? []
      : [countPhrase(loading.unresolvedPlacementCount, "betaLoadingUnresolvedWarning", lang)]),
    ...mixedWindows(loading.chips).map(({ letter, thicknesses }) =>
      filled(t("betaLoadingMixedThickness"), {
        window: letter,
        um: thicknesses.map((um) => withUnit(plainNumber(um), "µm")).join(", "),
      }),
    ),
    ...gone.map((one) => filled(t("betaPdfPatternNotInFile"), one)),
    ...(letters.length === 0 ? [] : [filled(t("betaPdfNotRequestedLetters"), { letters: letters.join(", ") })]),
    ...OFF_TARGETS.flatMap((where) =>
      off[where].length === 0
        ? []
        : [filled(t(OFF_TARGET_KEYS[where].warning), { placements: off[where].join(", ") })],
    ),
    ...(unnamed === 0 ? [] : [filled(t("betaPdfUnnamedPlacements"), { count: unnamed })]),
  ].map((text) => ({ kind: "warning", text }));
}

function windowBlock(loading: Loading, win: CassetteWindow, { t }: Voice): DocBlock {
  const figure = windowFigure(loading, win);
  const off = placementsOffTheFigure(figure);
  return {
    kind: "together",
    blocks: [
      {
        kind: "heading",
        level: 2,
        text: `Window ${win.letter} · ${inThousands(win.widthUm)} × ${withUnit(inThousands(win.heightUm), "mm")}`,
      },
      { kind: "figure", figure },
      ...(off.length === 0
        ? []
        : [{ kind: "warning" as const, text: filled(t("betaPdfOffFigure"), { placements: off.join(", ") }) }]),
    ],
  };
}

function chipBlocks(loading: Loading, { t }: Voice): readonly DocBlock[] {
  return [
    { kind: "heading", level: 3, text: t("betaLoadingChipsHeading") },
    ...(loading.chips.length === 0 ? [{ kind: "text" as const, text: t("betaLoadingChipsNone") }] : []),
    ...tableBlock({
      columns: [
        { header: t("betaLoadingNameLabel") },
        { header: "Window" },
        { header: t("betaLoadingChipWidth"), align: "end" },
        { header: t("betaPdfCentreXMm"), align: "end" },
        { header: t("betaPdfThicknessUm"), align: "end" },
      ],
      rows: loading.chips.map((chip) => [
        chip.name,
        chip.window.letter,
        inThousands(chip.widthUm),
        inThousands(chip.centerXUm),
        chip.thicknessUm === null ? t("betaPdfUnknown") : plainNumber(chip.thicknessUm),
      ]),
    }),
  ];
}

/** Whose chip, which chip and which step of it, or that it is an upload and on no chip. */
function originOf(pattern: PatternSlot, owners: BatchSheet["owners"], { t, lang }: Voice): string {
  if (pattern.kind === "layout") return t("betaPdfOwnUpload");
  const owner = owners.get(pattern.stepId);
  return factRun([
    owner === undefined ? "" : displayNameFor(owner, lang),
    pattern.chipName,
    filled(t("betaPdfNthStep"), { n: pattern.position }),
  ]);
}

function patternBlocks({ loading, owners, slot }: BatchSheet, voice: Voice): readonly DocBlock[] {
  const { t } = voice;
  return [
    { kind: "heading", level: 3, text: t("betaLoadingPatternsHeading") },
    ...(loading.patterns.length === 0 ? [{ kind: "text" as const, text: t("betaPdfPatternsNone") }] : []),
    ...tableBlock({
      columns: [
        { header: t("betaPdfLetter") },
        { header: t("betaPdfFileName") },
        { header: t("betaFlowExposureLayersLabel") },
        { header: t("betaPdfRegionSize") },
        { header: t("betaPdfRegionCentre") },
        { header: t("betaPdfPatternOrigin") },
      ],
      rows: loading.patterns.map((pattern) => {
        const frame = patternFrame(pattern);
        return [
          pattern.letter,
          pattern.layoutName ?? t("betaPdfNoLayout"),
          layersText(pattern.layoutLayers, rulesOf(slot), pattern.exposedLayers, voice),
          frame === null
            ? t("betaPdfUnknown")
            : `${span(frame.region.xminUm, frame.region.xmaxUm)}${NBSP}×${NBSP}${span(frame.region.yminUm, frame.region.ymaxUm)}`,
          frame === null
            ? t("betaPdfUnknown")
            : point(
                midpoint(frame.region.xminUm, frame.region.xmaxUm),
                midpoint(frame.region.yminUm, frame.region.ymaxUm),
              ),
          originOf(pattern, owners, voice),
        ];
      }),
    }),
  ];
}

function markerFacts(markers: AlignmentMarkers, { t }: Voice): readonly Fact[] {
  return [
    { label: t("betaPdfMarkerArm"), value: withUnit(plainNumber(markers.armUm), "µm") },
    { label: t("betaPdfMarkerWidth"), value: withUnit(plainNumber(markers.widthUm), "µm") },
  ];
}

/** `P (-500, 0) · Q (500, 0)`, then the size every one of them shares. */
function chipMarkText(marks: AlignmentMarkers | null, { t }: Voice): string {
  if (marks === null) return "";
  return factRun([
    ...shownMarkers(marks).map(({ letter, at }) => `${letter} ${point(plainNumber(at.xUm), plainNumber(at.yUm))}`),
    `${t("betaPdfMarkArm")} ${plainNumber(marks.armUm)}`,
    `${t("betaPdfMarkWidth")} ${plainNumber(marks.widthUm)}`,
  ]);
}

/**
 * What a placement is called, or what is known of one without a letter. Not the
 * screen's `다른 사람의 패턴`: a request that was cancelled leaves this reader's
 * sight too, so whose it is is one more thing the page cannot say.
 */
function placementName(placement: Placement, { t }: Voice): string {
  if (placement.letter !== null) return placement.letter;
  return t(placement.pattern === null ? "betaLoadingMissingPattern" : "betaPdfUnnamedPattern");
}

function jobBlock(job: Job, sheet: BatchSheet, voice: Voice): DocBlock {
  const { t } = voice;
  const floor = filled(t("betaLoadingScanStepFloor"), { min: job.minScanStep });
  return {
    kind: "together",
    blocks: [
      { kind: "heading", level: 2, text: job.name },
      ...(job.scanStep < job.minScanStep
        ? [
            {
              kind: "warning" as const,
              text: filled(t("betaLoadingScanStepBelow"), { min: job.minScanStep }),
            },
          ]
        : []),
      ...factsBlock([
        { label: "Window", value: job.window.letter },
        { label: t("betaPdfCurrent"), value: currentText(job.currentNa) },
        { label: t("betaFlowExposureWord"), value: doseText(job.doseUcCm2) },
        { label: "scan step", value: `${job.scanStep} (${floor})` },
        ...markerFacts(job.markers, voice),
      ]),
      {
        kind: "together",
        pairTables: true,
        blocks: [
          {
            kind: "together",
            blocks: [
              { kind: "heading", level: 3, text: t("betaLoadingMarkers") },
              ...tableBlock({
                columns: [
                  { header: t("betaPdfMarker") },
                  { header: "X (µm)", align: "end" },
                  { header: "Y (µm)", align: "end" },
                ],
                rows: shownMarkers(job.markers).map(({ letter, at }) => [
                  letter,
                  plainNumber(at.xUm),
                  plainNumber(at.yUm),
                ]),
              }),
            ],
          },
          {
            kind: "together",
            blocks: [
              { kind: "heading", level: 3, text: t("betaLoadingPlacementsHeading") },
              ...(job.placements.length === 0
                ? [{ kind: "text" as const, text: t("betaLoadingPlacementsNone") }]
                : []),
              ...tableBlock({
                columns: [
                  { header: t("betaPdfLetter") },
                  { header: t("betaPdfCentreXUm"), align: "end" },
                  { header: t("betaPdfCentreYUm"), align: "end" },
                  { header: t("betaPdfChipMarks") },
                  { header: t("betaPdfCheckState") },
                ],
                rows: job.placements.map((placement) => [
                  placementName(placement, voice),
                  plainNumber(placement.centerXUm),
                  plainNumber(placement.centerYUm),
                  chipMarkText(placement.chipMarks, voice),
                  placementChecks(placement, job, sheet, voice),
                ]),
              }),
            ],
          },
        ],
      },
    ],
  };
}
