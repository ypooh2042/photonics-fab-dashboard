import { countPhrase } from "@/lib/i18n";
import { shownMarkers, type AlignmentMarkers } from "../alignment-markers";
import type { CassetteWindow } from "../cassette";
import type { Job, Loading, PatternSlot, Placement } from "../ebeam-jobs";
import { factRun, NBSP, withUnit } from "../fact-run";
import { displayLayoutName } from "../layout-name";
import { patternKey } from "../loading-pattern-list";
import { layerRun } from "../loading-view";
import { patternFrame } from "../pattern-frame";
import { displayNameFor, type PersonNames } from "../person-name";
import { mixedWindows } from "../substrate-thickness";
import { factsBlock, tableBlock, type DocBlock, type Fact } from "./doc-model";
import { exactFigure, exactMm, filled, point, type Voice } from "./voice";
import { placementsOffTheFigure, windowFigure } from "./window-figure";

/**
 * One Batch as the pages somebody types it into the machine from, in the order
 * the machine asks: the cassette and its windows, the chips, the patterns to
 * load, and then each Job.
 *
 * THE ONE PLACE A BATCH IS PRINTED FROM. A flow's document, a slot's and the
 * button in the 모의 JobMaker all end in it, so the three cannot come to say
 * different things about one arrangement.
 *
 * THE COORDINATES ARE THE STORED ONES IN THE SCREEN'S OWN UNITS: millimetres
 * for where a chip sits, micrometres for everything the machine takes in
 * micrometres. Each column says which in its header.
 */

export interface BatchSheet {
  readonly loading: Loading;
  /** Whose chip each step pattern is on, by step. A step missing from it prints no name. */
  readonly owners: ReadonlyMap<number, PersonNames>;
  /** The slot this Batch was built for, where it was built for one. */
  readonly slot: { readonly process: string; readonly onDate: string; readonly currentNa: number | null } | null;
}

const CURRENT = "nA";
const DOSE = "µC/cm²";

export const doseText = (doseUcCm2: number) => withUnit(exactFigure(doseUcCm2), DOSE);
export const currentText = (currentNa: number) => withUnit(exactFigure(currentNa), CURRENT);

export function batchBlocks({ loading, owners, slot }: BatchSheet, voice: Voice): readonly DocBlock[] {
  const { t } = voice;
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
    ...batchWarnings(loading, voice),
    ...(windows.length === 0 ? [] : [{ kind: "text" as const, tone: "meta" as const, text: t("betaPdfFigureKey") }]),
    ...windows.map((win) => windowBlock(loading, win, voice)),
    ...chipBlocks(loading, voice),
    ...patternBlocks(loading, owners, voice),
    ...(loading.jobs.length === 0
      ? [{ kind: "text" as const, text: t("betaLoadingJobsNone") }]
      : loading.jobs.map((job) => jobBlock(job, voice))),
  ];
}

/** The windows holding a chip or shot by a Job, in seat order. */
function usedWindows(loading: Loading): readonly CassetteWindow[] {
  const used = new Set([...loading.chips, ...loading.jobs].map((one) => one.window.letter));
  return loading.windows.filter((win) => used.has(win.letter));
}

/** A placement whose pattern is alive and is not in this reader's own list, so its letter and its size are unknown to them. */
const isUnnamed = (placement: Placement) => placement.letter === null && placement.pattern !== null;

/** Everything the builder warns of about the whole Batch, and what the figures under it cannot show. */
function batchWarnings(loading: Loading, { t, lang }: Voice): readonly DocBlock[] {
  const unnamed = loading.jobs.flatMap((job) => job.placements.filter(isUnnamed)).length;
  return [
    ...(loading.unresolvedPlacementCount === 0
      ? []
      : [countPhrase(loading.unresolvedPlacementCount, "betaLoadingUnresolvedWarning", lang)]),
    ...mixedWindows(loading.chips).map(({ letter, thicknesses }) =>
      filled(t("betaLoadingMixedThickness"), {
        window: letter,
        um: thicknesses.map((um) => withUnit(String(um), "µm")).join(", "),
      }),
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
        text: `Window ${win.letter} · ${exactMm(win.widthUm)} × ${withUnit(exactMm(win.heightUm), "mm")}`,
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
        exactMm(chip.widthUm),
        exactMm(chip.centerXUm),
        chip.thicknessUm === null ? t("betaPdfUnknown") : exactFigure(chip.thicknessUm),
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

function patternBlocks(loading: Loading, owners: BatchSheet["owners"], voice: Voice): readonly DocBlock[] {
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
          pattern.layoutName === null ? t("betaPdfNoLayout") : displayLayoutName(pattern.layoutName),
          pattern.exposedLayers === null ? t("betaLoadingLayersAll") : layerRun(pattern.exposedLayers),
          frame === null
            ? t("betaPdfUnknown")
            : `${exactFigure(frame.widthUm)}${NBSP}×${NBSP}${exactFigure(frame.heightUm)}`,
          frame === null ? t("betaPdfUnknown") : point(frame.centreXUm, frame.centreYUm),
          originOf(pattern, owners, voice),
        ];
      }),
    }),
  ];
}

function markerFacts(markers: AlignmentMarkers, { t }: Voice): readonly Fact[] {
  return [
    { label: t("betaPdfMarkerArm"), value: withUnit(exactFigure(markers.armUm), "µm") },
    { label: t("betaPdfMarkerWidth"), value: withUnit(exactFigure(markers.widthUm), "µm") },
  ];
}

/** `P (-500, 0) · Q (500, 0)`, then the size every one of them shares. */
function chipMarkText(marks: AlignmentMarkers | null, { t }: Voice): string {
  if (marks === null) return "";
  return factRun([
    ...shownMarkers(marks).map(({ letter, at }) => `${letter} ${point(at.xUm, at.yUm)}`),
    `${t("betaPdfMarkArm")} ${exactFigure(marks.armUm)}`,
    `${t("betaPdfMarkWidth")} ${exactFigure(marks.widthUm)}`,
  ]);
}

/** What a placement is called, and the builder's own words for one that has lost its name. */
function placementName(placement: Placement, { t }: Voice): string {
  if (placement.letter !== null) return placement.letter;
  return t(placement.pattern === null ? "betaLoadingMissingPattern" : "betaLoadingUnnamedPattern");
}

function jobBlock(job: Job, voice: Voice): DocBlock {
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
              exactFigure(at.xUm),
              exactFigure(at.yUm),
            ]),
          }),
        ],
      },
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
        ],
        rows: job.placements.map((placement) => [
          placementName(placement, voice),
          exactFigure(placement.centerXUm),
          exactFigure(placement.centerYUm),
          chipMarkText(placement.chipMarks, voice),
        ]),
      }),
    ],
  };
}

/** Every pattern a Batch's Jobs actually write, by its place in the list. */
export function placedPatterns(loading: Loading): readonly { readonly pattern: PatternSlot; readonly doseUcCm2: number }[] {
  const listed = new Map(loading.patterns.map((pattern) => [patternKey(pattern), pattern]));
  return loading.jobs.flatMap((job) =>
    job.placements.flatMap((placement) => {
      const pattern = placement.pattern === null ? undefined : listed.get(patternKey(placement.pattern));
      return pattern === undefined ? [] : [{ pattern, doseUcCm2: job.doseUcCm2 }];
    }),
  );
}
