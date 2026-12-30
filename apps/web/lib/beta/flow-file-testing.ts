import type { FlowFileLists } from "./flow-file-names";
import { CATALOG_KEYS, type CatalogKey, type CatalogOption, type CatalogOptionId } from "./step-registry";

/** Lists for the flow file's own tests, with nothing in them but what a case puts there. Every name is made up. */

export function entry(
  catalogKey: CatalogKey,
  id: number,
  label: string,
  more: Partial<Pick<CatalogOption, "labelEn" | "details" | "pairedResistIds">> = {},
): CatalogOption {
  return {
    id: id as CatalogOptionId,
    catalogKey,
    label,
    labelEn: null,
    details: {},
    pairedResistIds: [],
    spinCurve: null,
    imageFileId: null,
    retiredAt: null,
    createdAt: "2026-01-01 00:00:00",
    ...more,
  };
}

export function listsOf(
  entries: readonly CatalogOption[] = [],
  more: Partial<Omit<FlowFileLists, "offered">> = {},
): FlowFileLists {
  return {
    offered: Object.fromEntries(
      CATALOG_KEYS.map((key) => [key, entries.filter((one) => one.catalogKey === key)]),
    ) as unknown as FlowFileLists["offered"],
    machines: {},
    targetMaterials: [],
    layouts: [],
    tags: [],
    ...more,
  };
}
