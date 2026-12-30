import type { NamedValue, ParamReadout } from "../flow-fields";
import { factRun } from "../fact-run";
import { batchBlocks, type BatchSheet } from "./batch-model";
import { factsBlock, tableBlock, type Column, type DocBlock, type PdfDocument } from "./doc-model";
import { filled, type Voice } from "./voice";

/**
 * A person's own flow as one document: what it is, its steps in a list, each
 * step in full, and then the e-beam Jobs saved for it.
 *
 * THE JOBS COME LAST AND NOT AFTER THEIR STEP. One Batch often holds the
 * exposures of several steps and belongs after none of them, and a reader
 * following the process should not have pages of coordinates in the middle of
 * it. The step names the Batches it is in, which is how the two are joined.
 */

export interface FlowStepSheet {
  readonly position: number;
  readonly process: string;
  /** The one line the editor's list gives this step. */
  readonly summary: string;
  readonly done: boolean;
  readonly equipment: string | null;
  /** The recipe and the materials, each under its own box's name. */
  readonly materials: readonly NamedValue[];
  readonly readout: ParamReadout;
  readonly measured: readonly NamedValue[];
  /** The rates and selectivity its measured heights give. */
  readonly etchLine: string | null;
  readonly note: string | null;
  readonly slot: { readonly process: string; readonly onDate: string } | null;
  /** The boxes the editor says are still empty, by name. */
  readonly owed: readonly string[];
  readonly batchNames: readonly string[];
}

export interface FlowSheet {
  readonly name: string;
  readonly owner: string;
  /** 직접 공정 or 의뢰 공정, in the badge's words. */
  readonly mode: string;
  readonly substrate: string | null;
  readonly chipSize: string;
  readonly layoutName: string | null;
  readonly tags: readonly string[];
  /** Whether its owner has closed it, which is their word and not the marks'. */
  readonly closed: boolean;
  readonly madeOn: string;
  readonly steps: readonly FlowStepSheet[];
  /** Empty where the reader left the Jobs out, and where there are none. */
  readonly batches: readonly BatchSheet[];
}

const stepTitle = (step: FlowStepSheet) => `${step.position}. ${step.process}`;

/** Columns of figures read down their last digit; a column of names does not. */
function columnsOf(headers: readonly string[], rows: readonly (readonly string[])[]): readonly Column[] {
  return headers.map((header, at) => ({
    header,
    align: rows.every((row) => row[at] === "" || Number.isFinite(Number(row[at]))) ? "end" : "start",
  }));
}

function stepBlock(step: FlowStepSheet, { t }: Voice): DocBlock {
  const measured = [...step.measured];
  return {
    kind: "together",
    blocks: [
      {
        kind: "heading",
        level: 2,
        text: factRun([stepTitle(step), step.done ? t("betaChipsDone") : ""]),
      },
      ...factsBlock([
        step.slot === null
          ? null
          : { label: t("betaPdfBookedSlot"), value: factRun([step.slot.process, step.slot.onDate]) },
        step.equipment === null ? null : { label: t("betaFlowEquipment"), value: step.equipment },
        ...step.materials,
        ...step.readout.values,
        { label: t("betaPdfSavedJobs"), value: step.batchNames.join(", ") },
      ]),
      ...step.readout.tables.map(
        (table): DocBlock => ({
          kind: "together",
          blocks: [
            { kind: "heading", level: 3, text: table.label },
            ...tableBlock({ columns: columnsOf(table.columns, table.rows), rows: table.rows }),
          ],
        }),
      ),
      ...(measured.length === 0 && step.etchLine === null
        ? []
        : [{ kind: "heading" as const, level: 3 as const, text: t("betaFlowMeasured") }]),
      ...factsBlock(measured),
      ...(step.etchLine === null ? [] : [{ kind: "text" as const, text: step.etchLine }]),
      ...(step.note === null || step.note.trim() === ""
        ? []
        : [
            { kind: "heading" as const, level: 3 as const, text: t("betaPdfNote") },
            { kind: "text" as const, text: step.note },
          ]),
      ...(step.owed.length === 0
        ? []
        : [
            {
              kind: "text" as const,
              tone: "meta" as const,
              text: `${t("betaFlowOwedBoxesLead")}: ${step.owed.join(", ")}`,
            },
          ]),
    ],
  };
}

export function flowDocument(sheet: FlowSheet, voice: Voice): PdfDocument {
  const { t } = voice;
  const done = filled(t("betaPdfDoneOf"), {
    done: sheet.steps.filter((step) => step.done).length,
    total: sheet.steps.length,
  });
  return {
    name: factRun([sheet.name, t("betaPdfFlowName")]),
    blocks: [
      { kind: "title", text: sheet.name, note: t("betaPdfFlowName") },
      ...factsBlock([
        { label: t("betaPdfOwner"), value: sheet.owner },
        { label: t("betaPdfMode"), value: sheet.mode },
        { label: t("betaCatalogSubstrate"), value: sheet.substrate ?? "" },
        { label: t("betaPdfChipSize"), value: sheet.chipSize },
        { label: t("betaChipsFieldLayout"), value: sheet.layoutName ?? t("betaChipsLayoutNone") },
        { label: t("betaPdfTags"), value: sheet.tags.join(", ") },
        {
          label: t("betaChipsProgress"),
          value: factRun([done, sheet.closed ? t("betaChipsCompleted") : ""]),
        },
        { label: t("betaPdfMadeOn"), value: sheet.madeOn },
      ]),
      { kind: "heading", level: 1, text: t("betaPdfStepList") },
      ...(sheet.steps.length === 0 ? [{ kind: "text" as const, text: t("betaChipsNoSteps") }] : []),
      ...tableBlock({
        stepList: true,
        columns: [
          { header: t("betaPdfNumber"), align: "end" },
          { header: t("betaPdfStepType") },
          { header: t("betaPdfSummary") },
          { header: t("betaPdfDone") },
        ],
        rows: sheet.steps.map((step) => [
          String(step.position),
          step.process,
          step.summary,
          step.done ? t("betaPdfDone") : "",
        ]),
      }),
      ...(sheet.steps.length === 0
        ? []
        : [{ kind: "heading" as const, level: 1 as const, text: t("betaPdfStepsInFull") }]),
      ...sheet.steps.map((step) => stepBlock(step, voice)),
      ...sheet.batches.flatMap((batch): readonly DocBlock[] => [
        { kind: "pageBreak" },
        ...batchBlocks(batch, voice),
      ]),
    ],
  };
}
