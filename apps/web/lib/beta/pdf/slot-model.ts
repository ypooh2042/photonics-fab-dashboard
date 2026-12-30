import type { Loading } from "../ebeam-jobs";
import { EXPOSURE_KIND_RULES, type ExposureKind } from "../exposure-alignment";
import { factRun, withUnit } from "../fact-run";
import { layerRun } from "../loading-view";
import { displayNameFor, type PersonNames } from "../person-name";
import { batchBlocks, currentText, doseText, type BatchSheet } from "./batch-model";
import { factsBlock, tableBlock, type DocBlock, type PdfDocument } from "./doc-model";
import { coverageOf, type Coverage, type RequestedExposure } from "./unplaced-exposures";
import { filled, type Voice } from "./voice";

/**
 * What the 담당자 takes to the machine for one slot: who asked for what, which of
 * it no Batch writes, and then every Batch saved for the slot.
 */

export interface SlotRequest extends RequestedExposure {
  readonly chipName: string;
  readonly position: number;
  readonly requester: PersonNames | null;
  readonly reservedMinutes: number | null;
  readonly kind: ExposureKind;
}

export interface SlotSheet {
  readonly process: string;
  readonly onDate: string;
  readonly currentNa: number | null;
  /** The 규약 a layout is checked against for this slot, in the reader's words. */
  readonly rules: string | null;
  readonly loadingCount: number | null;
  readonly requests: readonly SlotRequest[];
  readonly loadings: readonly Loading[];
  readonly owners: BatchSheet["owners"];
}

function requestedDoses(request: SlotRequest, { t }: Voice): string {
  return request.groups
    .map((group) =>
      factRun([doseText(group.doseUcCm2), group.layers === null ? t("betaLoadingLayersAll") : layerRun(group.layers)]),
    )
    .join("\n");
}

function requestTable(sheet: SlotSheet, voice: Voice): readonly DocBlock[] {
  const { t, lang } = voice;
  if (sheet.requests.length === 0) return [{ kind: "text", text: t("betaSlotsHoldingsNone") }];
  return tableBlock({
    columns: [
      { header: t("betaHeldRequester") },
      { header: t("betaPdfChip") },
      { header: t("betaPdfStep") },
      { header: t("betaPdfReserved"), align: "end" },
      { header: t("betaPdfDoseAndLayers") },
      { header: t("betaHeldExposureKind") },
    ],
    rows: sheet.requests.map((request) => [
      request.requester === null ? "" : displayNameFor(request.requester, lang),
      request.chipName,
      filled(t("betaPdfNthStep"), { n: request.position }),
      request.reservedMinutes === null ? "" : String(request.reservedMinutes),
      requestedDoses(request, voice),
      t(EXPOSURE_KIND_RULES[request.kind].labelKey),
    ]),
  });
}

function missingText(coverage: Exclude<Coverage, { kind: "placed" }>, { t }: Voice): string {
  if (coverage.kind === "absent") return t("betaPdfUnplacedWhole");
  return coverage.missing
    .map((dose) => factRun([doseText(dose.doseUcCm2), dose.layers === null ? "" : layerRun(dose.layers)]))
    .join("\n");
}

function unplacedBlocks(sheet: SlotSheet, voice: Voice): readonly DocBlock[] {
  const { t } = voice;
  if (sheet.requests.length === 0) return [];
  const left = sheet.requests.flatMap((request) => {
    const coverage = coverageOf(request, sheet.loadings);
    return coverage.kind === "placed" ? [] : [{ request, coverage }];
  });
  if (left.length === 0) return [{ kind: "text", text: t("betaPdfAllPlaced") }];
  return [
    { kind: "warning", text: t("betaPdfUnplacedWarning") },
    ...tableBlock({
      columns: [{ header: t("betaPdfChip") }, { header: t("betaPdfStep") }, { header: t("betaPdfUnplacedPart") }],
      rows: left.map(({ request, coverage }) => [
        request.chipName,
        filled(t("betaPdfNthStep"), { n: request.position }),
        missingText(coverage, voice),
      ]),
    }),
  ];
}

export function slotDocument(sheet: SlotSheet, voice: Voice): PdfDocument {
  const { t } = voice;
  const name = factRun([sheet.process, sheet.onDate, "e-beam Job"]);
  const slot = { process: sheet.process, onDate: sheet.onDate, currentNa: sheet.currentNa };
  return {
    name,
    blocks: [
      { kind: "title", text: name },
      ...factsBlock([
        { label: t("betaSlotsDate"), value: sheet.onDate },
        { label: t("betaPdfProcess"), value: sheet.process },
        sheet.currentNa === null ? null : { label: t("betaSlotsBeamCurrent"), value: currentText(sheet.currentNa) },
        { label: t("betaPdfLayoutRules"), value: sheet.rules ?? t("betaSlotsRequirementSetNone") },
        sheet.loadingCount === null ? null : { label: t("betaSlotsLoadingCount"), value: String(sheet.loadingCount) },
        {
          label: t("betaPdfSavedBatches"),
          value: sheet.loadings.map((loading) => loading.name).join(", "),
        },
      ]),
      { kind: "heading", level: 1, text: t("betaPdfRequests") },
      ...requestTable(sheet, voice),
      ...unplacedBlocks(sheet, voice),
      ...sheet.loadings.flatMap((loading): readonly DocBlock[] => [
        { kind: "pageBreak" },
        ...batchBlocks({ loading, owners: sheet.owners, slot }, voice),
      ]),
    ],
  };
}

/** One Batch by itself, which is what the 모의 JobMaker's own button gives. */
export function batchDocument(sheet: BatchSheet, voice: Voice): PdfDocument {
  return {
    name: factRun([sheet.loading.name, "e-beam Job"]),
    blocks: batchBlocks(sheet, voice),
  };
}

/** A figure of minutes, which the flow's document prints in a sentence rather than a column. */
export const minutesText = (minutes: number, { t }: Voice) => withUnit(String(minutes), t("betaSlotsMinutes"));
