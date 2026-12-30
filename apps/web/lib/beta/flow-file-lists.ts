import { listEquipmentByGroup } from "./equipment";
import { etchTargetMaterials } from "./etch-target-film";
import { layerKey } from "./exposure-layer-pick";
import type { FlowFileLists } from "./flow-file-names";
import { listLayouts } from "./layouts";
import type { ActiveCaller } from "./session";
import { offeredOptions } from "./step-catalog";

/**
 * The lists a flow file is read against, as this designer's boxes offer them now.
 * `tags` are the ones their flows carry (`listChipTags`), passed in because
 * flows.ts reads this.
 */
export function flowFileListsFor(caller: ActiveCaller, tags: readonly string[]): FlowFileLists {
  const offered = offeredOptions(caller);
  const machines = Object.fromEntries(listEquipmentByGroup().map(({ group, machines: held }) => [group.key, held]));
  return {
    offered,
    machines,
    targetMaterials: etchTargetMaterials(offered.substrate, machines.etch ?? []),
    layouts: listLayouts(caller).map((layout) => ({
      id: layout.id,
      name: layout.originalFilename,
      analysis: layout.analysis,
      layers: layout.analysis === "ready" ? layout.layers.map(layerKey) : [],
    })),
    tags,
  };
}
