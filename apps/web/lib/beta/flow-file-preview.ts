import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { nameCatalogChoice } from "./catalog-details";
import { tagText } from "./chip-tags";
import { EBEAM_MODE_RULES } from "./commissions";
import { layerKey, type LayerId } from "./exposure-layer-pick";
import { FACT_SEPARATOR } from "./fact-run";
import { describeLines, labelled } from "./flow-fields";
import { machineShown, machinesFor, type FlowFileLayout, type FlowFileLists } from "./flow-file-names";
import type { FlowFilePlan } from "./flow-file-read";
import { say, type Remark } from "./flow-file-says";
import { DOSES_KEY, type PlannedStep } from "./flow-file-step";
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
  /** Every layer a step names and where, for the dialog to hold against the layout chosen in it. */
  readonly layers: readonly PlacedLayer[];
}

export interface PlacedLayer {
  readonly where: string;
  readonly key: string;
}

/** What the check route answers with. */
export type FlowFileAnswer =
  | {
      readonly ok: true;
      readonly preview: FlowFilePreview;
      readonly notices: readonly Remark[];
      readonly more: number;
      /**
       * This designer's layouts at the moment of the check. The page's own list
       * is as old as the page, and a layout uploaded since was linked under a
       * line that said there was none.
       */
      readonly layouts: readonly FlowFileLayout[];
      /** The plan and what is shown of it (flow-file-fingerprint.ts), which 만들기 sends back. */
      readonly fingerprint: string;
    }
  | { readonly ok: false; readonly problems: readonly Remark[]; readonly more: number };

export function flowFilePreview(plan: FlowFilePlan, lists: FlowFileLists, lang: Lang): FlowFilePreview {
  const t = (key: DictKey) => translate(key, lang);
  const nameChoice = nameCatalogChoice(Object.values(lists.offered).flat(), lang, t);
  /** The machine, then what it picked, then its figures, in the order `plannedLinesOf` prints a stored step. */
  const linesOf = (step: PlannedStep): readonly string[] => {
    const machines = machinesFor(lists, step.stepType) ?? [];
    const machine = machines.find((one) => one.id === step.equipmentId);
    const picked = pickedCatalogsOf(step.stepType).flatMap((catalog) => {
      const choice = step.materials[catalog];
      return choice === undefined ? [] : [nameChoice(choice)];
    });
    const filled = [
      { boxes: step.filled.recipe, says: "betaFlowFileFilledRecipe" },
      { boxes: step.filled.list, says: "betaFlowFileFilledList" },
    ] as const;
    return [
      ...describeLines(
        [...(machine === undefined ? [] : [machineShown(machine, machines)]), ...picked],
        step.stepType,
        { ...step.params },
        t,
        nameChoice,
        t("betaLoadingLayersAll"),
      ),
      ...filled.flatMap(({ boxes, says }) =>
        boxes.length === 0 ? [] : [say(says, lang, { boxes: boxes.map(t).join(", ") })],
      ),
    ];
  };
  const placed = plan.blocks.flatMap(({ commission, steps }) => steps.map((step) => ({ step, commission })));
  return {
    name: plan.name,
    facts: [
      labelled(t("betaFlowFileKeySubstrate"), nameChoice(plan.substrate)),
      t(EBEAM_MODE_RULES[plan.ebeamMode].labelKey),
      ...plan.tags.map(tagText),
    ],
    layoutId: plan.layoutId,
    steps: placed.map(({ step, commission }, index) => {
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
    layers: placed.flatMap(({ step }, index) => layersOf(step, index + 1, lang)),
  };
}

/** The layers of an e-beam step's doses, or of a photo step's one exposure. */
function layersOf(step: PlannedStep, number: number, lang: Lang): readonly PlacedLayer[] {
  const process = translate(STEP_REGISTRY[step.stepType].label, lang);
  const where = say("betaFlowFileWhereStep", lang, { n: number, process });
  const keys = (at: string, layers: unknown) =>
    Array.isArray(layers) ? (layers as readonly LayerId[]).map((layer) => ({ where: at, key: layerKey(layer) })) : [];
  const doses = step.params[DOSES_KEY];
  return [
    ...keys(where, step.params[EXPOSED_LAYERS_KEY]),
    ...(Array.isArray(doses) ? (doses as readonly { readonly layers?: unknown }[]) : []).flatMap((dose, index) =>
      keys([where, `${translate("betaFlowFieldExposures", lang)} ${index + 1}`].join(FACT_SEPARATOR), dose.layers),
    ),
  ];
}

const EXPOSED_LAYERS_KEY = "exposedLayers";
