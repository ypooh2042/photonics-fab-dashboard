import type { Lang } from "@/lib/i18n";
import { listedIdOf } from "./choice";
import { flowFileListsFor } from "./flow-file-lists";
import { writeFlowFile, type FlowFileText } from "./flow-file-write";
import { listChipTags, namedMaterials, ownChipSubstrate, readChipFlow, type ChipId } from "./flows";
import type { ActiveCaller } from "./session";
import { resolveOptions } from "./step-catalog";

/** One of this designer's own flows as a flow file. Somebody else's is `not_found`, which is `readChipFlow`'s answer. */
export function flowFileOf(
  caller: ActiveCaller,
  id: ChipId,
  lang: Lang,
): FlowFileText & { readonly name: string } {
  const { chip, steps } = readChipFlow(caller, id);
  const lists = flowFileListsFor(caller, listChipTags(caller));
  const substrate = ownChipSubstrate(caller, id);
  const substrateId = listedIdOf(substrate ?? undefined);
  const named = new Map([
    ...namedMaterials(steps),
    ...(substrateId === undefined ? [] : resolveOptions([substrateId])),
  ]);
  const written = writeFlowFile(
    {
      name: chip.name,
      ebeamMode: chip.ebeamMode,
      substrate,
      layoutName: lists.layouts.find((layout) => layout.id === chip.layoutId)?.name ?? null,
      tags: chip.tags,
      steps: steps.map((step) => ({
        stepType: step.stepType,
        commissionId: step.commissionId,
        note: step.note,
        params: step.plannedParams,
        materials: step.plannedMaterials,
        equipmentId: step.equipmentId,
      })),
    },
    lists,
    named,
    lang,
  );
  return { name: chip.name, ...written };
}
