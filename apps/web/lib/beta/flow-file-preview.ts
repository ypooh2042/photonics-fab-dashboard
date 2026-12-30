import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { nameCatalogChoice } from "./catalog-details";
import { tagText } from "./chip-tags";
import { EBEAM_MODE_RULES } from "./commissions";
import { FACT_SEPARATOR } from "./fact-run";
import { describeLines, labelled } from "./flow-fields";
import { machinesFor, type FlowFileLists } from "./flow-file-names";
import type { FlowFilePlan } from "./flow-file-read";
import type { Remark } from "./flow-file-says";
import type { PlannedStep } from "./flow-file-step";
import type { StepReadout } from "./flow-readout";
import { STEP_REGISTRY, pickedCatalogsOf } from "./step-registry";

/**
 * What 만들기 would make, in words, for the dialog. No id of a list's is in it:
 * the write reads the text again and takes nothing from here.
 *
 * The steps are `StepReadout`s, so the dialog prints them with the component the
 * listing's eye opens a flow with, and a flow looks the same before it is made
 * as after.
 */
export interface FlowFilePreview {
  readonly name: string;
  /** 기판, 직접 or 의뢰, and the tags, in that order. */
  readonly facts: readonly string[];
  readonly layoutId: number | null;
  readonly steps: readonly StepReadout[];
}

/** What the check route answers with. */
export type FlowFileAnswer =
  | { readonly ok: true; readonly preview: FlowFilePreview; readonly notices: readonly Remark[] }
  | { readonly ok: false; readonly problems: readonly Remark[]; readonly more: number };

export function flowFilePreview(plan: FlowFilePlan, lists: FlowFileLists, lang: Lang): FlowFilePreview {
  const t = (key: DictKey) => translate(key, lang);
  const nameChoice = nameCatalogChoice(Object.values(lists.offered).flat(), lang, t);
  /** The machine, then what it picked, then its figures, in the order `plannedLinesOf` prints a stored step. */
  const linesOf = (step: PlannedStep): readonly string[] => {
    const machine = machinesFor(lists, step.stepType)?.find((one) => one.id === step.equipmentId);
    const picked = pickedCatalogsOf(step.stepType).flatMap((catalog) => {
      const choice = step.materials[catalog];
      return choice === undefined ? [] : [nameChoice(choice)];
    });
    return describeLines(
      [...(machine === undefined ? [] : [machine.name]), ...picked],
      step.stepType,
      { ...step.params },
      t,
      nameChoice,
    );
  };
  return {
    name: plan.name,
    facts: [
      labelled(t("betaFlowFileKeySubstrate"), nameChoice(plan.substrate)),
      t(EBEAM_MODE_RULES[plan.ebeamMode].labelKey),
      ...plan.tags.map(tagText),
    ],
    layoutId: plan.layoutId,
    steps: plan.blocks
      .flatMap(({ commission, steps }) => steps.map((step) => ({ step, commission })))
      .map(({ step, commission }, index) => {
        const process = t(STEP_REGISTRY[step.stepType].label);
        return {
          stepId: index + 1,
          position: index + 1,
          process: commission ? `${process}${FACT_SEPARATOR}${t("betaFlowCommissionTag")}` : process,
          done: false,
          planned: linesOf(step),
          measured: [],
          etchLine: null,
          note: step.note,
        };
      }),
  };
}
