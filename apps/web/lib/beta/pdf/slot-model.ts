import type { Loading } from "../ebeam-jobs";
import { EXPOSURE_KIND_RULES, type ExposureKind } from "../exposure-alignment";
import { factRun, withUnit } from "../fact-run";
import { displayNameFor, type PersonNames } from "../person-name";
import { REQUIREMENT_SET_LABEL_KEYS } from "../slot-step-types";
import { batchBlocks, currentText, doseText, type BatchSheet, type BatchSlot } from "./batch-model";
import { factsBlock, tableBlock, type DocBlock, type PdfDocument } from "./doc-model";
import { slotChecks } from "./slot-checks";
import type { RequestedExposure } from "./unplaced-exposures";
import { filled, type Voice } from "./voice";
import { layersText } from "./written-layers";

/**
 * What the 담당자 takes to the machine for one slot: what has to be looked at
 * before anything is exposed, who asked for what, and then every Batch saved for
 * the slot.
 */

export interface SlotRequest extends RequestedExposure {
  readonly chipName: string;
  readonly position: number;
  readonly requester: PersonNames | null;
  readonly reservedMinutes: number | null;
  readonly kind: ExposureKind;
}

export interface SlotSheet extends BatchSlot {
  readonly loadingCount: number | null;
  readonly requests: readonly SlotRequest[];
  readonly loadings: readonly Loading[];
  readonly owners: BatchSheet["owners"];
}

function requestedDoses(request: SlotRequest, sheet: SlotSheet, voice: Voice): string {
  return request.groups
    .map((group) =>
      factRun([doseText(group.doseUcCm2), layersText(request.layoutLayers, sheet.requirementSet, group.layers, voice)]),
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
      requestedDoses(request, sheet, voice),
      t(EXPOSURE_KIND_RULES[request.kind].labelKey),
    ]),
  });
}

export function slotDocument(sheet: SlotSheet, voice: Voice): PdfDocument {
  const { t } = voice;
  const name = factRun([sheet.process, sheet.onDate, "e-beam Job"]);
  return {
    name,
    blocks: [
      { kind: "title", text: name },
      ...slotChecks(sheet, voice),
      ...factsBlock([
        { label: t("betaSlotsDate"), value: sheet.onDate },
        { label: t("betaPdfProcess"), value: sheet.process },
        sheet.currentNa === null ? null : { label: t("betaSlotsBeamCurrent"), value: currentText(sheet.currentNa) },
        { label: t("betaPdfLayoutRules"), value: t(sheet.requirementSet === null ? "betaSlotsRequirementSetNone" : REQUIREMENT_SET_LABEL_KEYS[sheet.requirementSet]) },
        sheet.loadingCount === null ? null : { label: t("betaSlotsLoadingCount"), value: String(sheet.loadingCount) },
        {
          label: t("betaPdfSavedBatches"),
          value: sheet.loadings.map((loading) => loading.name).join(", "),
        },
      ]),
      { kind: "heading", level: 1, text: t("betaPdfRequests") },
      ...requestTable(sheet, voice),
      ...sheet.loadings.flatMap((loading): readonly DocBlock[] => [
        { kind: "pageBreak" },
        ...batchBlocks({ loading, owners: sheet.owners, slot: sheet }, voice),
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
