import type { Equipment, SpecRow } from "@/lib/beta/equipment";
import {
  etchMaterialCandidates,
  foldMaterial,
  SAMPLE_SIZE_LABELS,
  SAMPLE_SIZES,
  SUBSTRATE_KINDS,
  SUBSTRATE_KIND_LABELS,
} from "@/lib/beta/equipment-facts";
import { DEPOSITION_METHOD_LABELS, type MachineCapabilities } from "@/lib/beta/equipment-fit";
import { EQUIPMENT_GROUPS } from "@/lib/beta/equipment-groups";
import {
  CATALOG_LABELS,
  CATALOG_ROLES,
  DEPOSITION_METHODS,
  labelFor,
  type CatalogKey,
  type CatalogOption,
} from "@/lib/beta/step-registry";
import type { DictKey, Lang } from "@/lib/i18n";

/** What the add and edit dialog holds: every box as the string it shows, and the ticks by catalog. */
export interface EquipmentFormValues {
  readonly group: string;
  readonly name: string;
  readonly institution: string;
  readonly info: string;
  readonly spec: readonly SpecRow[];
  /**
   * The ticked options by catalog, every catalog the machine has ever listed
   * included. A save sends only the selected group's catalogs, which is how a
   * move to another 공정 drops links the new one does not list. A retired option
   * the machine links has no box and rides along, which is how it stays linked.
   */
  readonly capabilities: MachineCapabilities["links"];
  /** A DEPOSITION_METHODS token, or "" for 지정 안 함. */
  readonly method: string;
  readonly directUse: boolean;
  readonly sampleSizes: readonly string[];
  readonly substrates: readonly string[];
  /** 식각 가능 물질 by name. Sent only for an etch machine, as the capability ticks are sent only for the group's catalogs. */
  readonly etchMaterials: readonly string[];
}

/** One catalog's ticks in the dialog: its caption and the options it offers. */
export interface CapabilityCatalog {
  readonly catalogKey: CatalogKey;
  readonly caption: string;
  readonly options: readonly { readonly id: number; readonly label: string }[];
}

export interface GroupOption {
  readonly key: string;
  readonly label: string;
  readonly lists: readonly CapabilityCatalog[];
  readonly statesMethod: boolean;
  readonly etchesMaterials: boolean;
  /** 식각 가능 물질's candidates, read off the active substrates when the page is drawn; empty on any other group. */
  readonly etchCandidates: readonly string[];
}

export const EMPTY_EQUIPMENT_FORM: EquipmentFormValues = {
  group: "",
  name: "",
  institution: "",
  info: "",
  spec: [],
  capabilities: {},
  method: "",
  directUse: true,
  sampleSizes: [],
  substrates: [],
  etchMaterials: [],
};

export function formValuesOf(machine: Equipment): EquipmentFormValues {
  return {
    group: machine.group.key,
    name: machine.name,
    institution: machine.institution ?? "",
    info: machine.info ?? "",
    spec: machine.spec,
    capabilities: machine.capabilities.links,
    method: machine.capabilities.method ?? "",
    directUse: machine.directUse,
    sampleSizes: machine.sampleSizes,
    substrates: machine.substrates,
    etchMaterials: machine.capabilities.etchable,
  };
}

/** A capability catalog's name: `증착 가능 금속` for the metals, `전용 레시피` for the group's recipe catalog, the catalog's own label otherwise. */
export function capabilityCaptionKey(catalogKey: CatalogKey): DictKey {
  if (catalogKey === "metal") return "betaEquipmentMetals";
  return CATALOG_ROLES[catalogKey] === "recipe" ? "betaEquipmentCapabilityRecipe" : CATALOG_LABELS[catalogKey];
}

/** Every group as the dialog offers it, each with its catalogs' active options and an etch machine's candidate materials. */
export function groupOptionsOf(
  offered: Readonly<Record<CatalogKey, readonly CatalogOption[]>>,
  t: (key: DictKey) => string,
  lang: Lang,
): readonly GroupOption[] {
  return EQUIPMENT_GROUPS.map((group) => ({
    key: group.key,
    label: t(group.labelKey),
    lists: group.lists.map((catalogKey) => ({
      catalogKey,
      caption: t(capabilityCaptionKey(catalogKey)),
      options: offered[catalogKey].map((option) => ({ id: option.id, label: labelFor(option, lang) })),
    })),
    statesMethod: group.statesMethod,
    etchesMaterials: group.etchesMaterials,
    etchCandidates: group.etchesMaterials ? etchMaterialCandidates(offered.substrate) : [],
  }));
}

export const SAMPLE_SIZE_OPTIONS: readonly { readonly value: string; readonly labelKey: DictKey }[] = SAMPLE_SIZES.map(
  (size) => ({ value: size, labelKey: SAMPLE_SIZE_LABELS[size] }),
);

export const SUBSTRATE_OPTIONS: readonly { readonly value: string; readonly labelKey: DictKey }[] = SUBSTRATE_KINDS.map(
  (kind) => ({ value: kind, labelKey: SUBSTRATE_KIND_LABELS[kind] }),
);

/**
 * The 식각 가능 물질 ticks: the substrate catalog's materials, and after them any
 * the machine already names that the catalog no longer does, so an edit never
 * drops one nobody unticked.
 */
export function etchMaterialTicks(candidates: readonly string[], held: readonly string[]): readonly string[] {
  const known = new Set(candidates.map(foldMaterial));
  return [...candidates, ...held.filter((name) => !known.has(foldMaterial(name)))];
}

/** The 증착 방식 select's answers after 지정 안 함. */
export const METHOD_OPTIONS: readonly { readonly value: string; readonly labelKey: DictKey }[] = DEPOSITION_METHODS.map(
  (method) => ({ value: method, labelKey: DEPOSITION_METHOD_LABELS[method] }),
);

/** What a save sends: the ticks of the selected group's catalogs only, and the method only where the group states one. */
export function draftOfForm(values: EquipmentFormValues, group: GroupOption | undefined) {
  const lists = group?.lists.map((entry) => entry.catalogKey) ?? [];
  return {
    group: values.group,
    name: values.name,
    institution: values.institution,
    info: values.info,
    spec: values.spec,
    capabilities: lists.flatMap((catalogKey) => values.capabilities[catalogKey] ?? []),
    method: group?.statesMethod === true && values.method !== "" ? values.method : null,
    directUse: values.directUse,
    sampleSizes: values.sampleSizes,
    substrates: values.substrates,
    etchMaterials: group?.etchesMaterials === true ? values.etchMaterials : [],
  };
}
