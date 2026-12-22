import type { Equipment } from "@/lib/beta/equipment";
import { factRun } from "@/lib/beta/fact-run";
import { resolveOptions } from "@/lib/beta/step-catalog";
import { labelFor, type CatalogKey, type CatalogOption, type CatalogOptionId } from "@/lib/beta/step-registry";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { capabilityCaptionKey } from "./equipment-form-values";

export type LinkedOptions = ReadonlyMap<CatalogOptionId, CatalogOption>;

/** Every option these machines link in these catalogs, in one read. Retired ones too, because a machine still linking one names it. */
export function linkedOptions(
  machines: readonly Pick<Equipment, "capabilities">[],
  catalogKeys: readonly CatalogKey[],
): LinkedOptions {
  const ids = machines.flatMap(({ capabilities }) => catalogKeys.flatMap((key) => capabilities.links[key] ?? []));
  return resolveOptions([...new Set(ids)].map((id) => id as CatalogOptionId));
}

/** What a machine links in one catalog, by name. */
export function linkedNames(
  machine: Pick<Equipment, "capabilities">,
  catalogKey: CatalogKey,
  linked: LinkedOptions,
  lang: Lang,
): readonly string[] {
  return (machine.capabilities.links[catalogKey] ?? []).flatMap((id) => {
    const option = linked.get(id as CatalogOptionId);
    return option === undefined ? [] : [labelFor(option, lang)];
  });
}

/**
 * What the machine works on, as the card and the machine's page both word it:
 * 식각 가능 물질 on an etch machine, 증착 가능 금속 where the group lists metals,
 * nothing on any other. 지정 안 함 where nobody said, because 제한 없음 would
 * tell a reader the machine takes anything.
 */
export function worksOnFacts(
  machine: Pick<Equipment, "group" | "capabilities">,
  linked: LinkedOptions,
  lang: Lang,
): readonly { readonly term: string; readonly value: string }[] {
  const fact = (termKey: DictKey, names: readonly string[]) => ({
    term: translate(termKey, lang),
    value: names.length > 0 ? factRun(names) : translate("betaEquipmentMethodUnstated", lang),
  });
  return [
    ...(machine.group.lists.includes("metal")
      ? [fact(capabilityCaptionKey("metal"), linkedNames(machine, "metal", linked, lang))]
      : []),
    ...(machine.group.etchesMaterials ? [fact("betaEquipmentEtchMaterials", machine.capabilities.etchable)] : []),
  ];
}
