import type { Equipment } from "@/lib/beta/equipment";
import { SAMPLE_SIZE_LABELS, SUBSTRATE_KIND_LABELS } from "@/lib/beta/equipment-facts";
import { factRun } from "@/lib/beta/fact-run";
import type { DictKey } from "@/lib/i18n";

/** 대응 가능 사이즈 and 대응 가능 기판 as the card and the machine's page both word them, 지정 안 함 where nobody said. */
export function takesFacts(
  machine: Pick<Equipment, "sampleSizes" | "substrates">,
  t: (key: DictKey) => string,
): readonly { readonly term: string; readonly value: string }[] {
  const said = (names: readonly string[]) => (names.length > 0 ? factRun(names) : t("betaEquipmentMethodUnstated"));
  return [
    { term: t("betaEquipmentSampleSize"), value: said(machine.sampleSizes.map((size) => t(SAMPLE_SIZE_LABELS[size]))) },
    { term: t("betaEquipmentSubstrates"), value: said(machine.substrates.map((kind) => t(SUBSTRATE_KIND_LABELS[kind]))) },
  ];
}
