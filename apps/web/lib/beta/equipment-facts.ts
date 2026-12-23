import type { DictKey } from "@/lib/i18n";

/**
 * What a machine takes and who may run it (0069, 0071): the sample sizes, the
 * substrates, whether a lab member operates it themselves, and on an etch
 * machine the materials it etches.
 *
 * Pure and free of the database, so the dialog, the pane and the commands read
 * one table and one fold.
 */

/**
 * 조각시편, 4인치, 6인치, 8인치, 12인치, smallest first. A machine names each one it
 * takes: 체크박스 선택으로 … 한가지로 고정되는게 아니야.
 */
export const SAMPLE_SIZES = ["piece", "4in", "6in", "8in", "12in"] as const;
export type SampleSize = (typeof SAMPLE_SIZES)[number];

export const SAMPLE_SIZE_LABELS: Readonly<Record<SampleSize, DictKey>> = {
  piece: "betaEquipmentSizePiece",
  "4in": "betaEquipmentSize4in",
  "6in": "betaEquipmentSize6in",
  "8in": "betaEquipmentSize8in",
  "12in": "betaEquipmentSize12in",
};

/** 기판 종류는 Glass, Sapphire, Silicon 이정도면 될듯. */
export const SUBSTRATE_KINDS = ["glass", "sapphire", "silicon"] as const;
export type SubstrateKind = (typeof SUBSTRATE_KINDS)[number];

export const SUBSTRATE_KIND_LABELS: Readonly<Record<SubstrateKind, DictKey>> = {
  glass: "betaEquipmentSubstrateGlass",
  sapphire: "betaEquipmentSubstrateSapphire",
  silicon: "betaEquipmentSubstrateSilicon",
};

/** 주요 스펙(모두 적지 말고): how many of a machine's spec rows its card on the list shows. */
export const CARD_SPEC_MAX = 4;

export const ETCH_MATERIAL_MAX = 60;
export const ETCH_MATERIALS_MAX = 60;

/** The oxide under a substrate's device layer, which the substrate's fields give a thickness and no name. */
const LOWER_OXIDE = "SiO2";

/**
 * How a material name is compared: compatibility-normalized, so a subscript
 * digit is a digit, with every space dropped and case folded.
 */
export function foldMaterial(name: string): string {
  return name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

/** This lab writes silicon nitride SiN (films, recipe names) where the substrate catalog writes Si3N4. */
const SAME_MATERIAL: Readonly<Record<string, string>> = { sin: "si3n4" };

function materialKey(name: string): string {
  const folded = foldMaterial(name);
  return SAME_MATERIAL[folded] ?? folded;
}

/**
 * A name's words, cut at anything but letters and digits, SiN read as Si3N4 in
 * each. A capital O or N standing alone after a space, its digits with it, belongs
 * to the word before when that is one element: `Si O2` is SiO2, and `Ti Au`,
 * `SiO2 N2 anneal` and `Si N-type` keep their words.
 *
 * The one reading the step's box, the machine's fit and the measured etch share.
 */
function wordsOf(name: string): readonly string[] {
  return name
    .normalize("NFKC")
    .replace(/(?<![\p{L}\p{N}])([A-Z][a-z]?\d*)\s+(?=\d*[ON]\d*(?![\p{L}\p{N}-]))/gu, "$1")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "")
    .map(materialKey);
}

/** The same name, word for word, process and thickness included. A blank is no name. */
export function sameName(left: string, right: string): boolean {
  const words = wordsOf(left);
  const others = wordsOf(right);
  return words.length > 0 && words.length === others.length && words.every((word, at) => word === others[at]);
}

/** Whether a film's name is this material's, or one of its words is the material: `LP SiO2 500nm` holds SiO2 and not Si. */
export function namesMaterial(label: string, material: string): boolean {
  const words = wordsOf(material);
  return sameName(label, material) || (words.length === 1 && wordsOf(label).includes(words[0]));
}

/** Whether two names are one material, where either may carry the process: `Si3N4 (LPCVD)` and Si3N4. */
export function sameMaterial(left: string, right: string): boolean {
  return namesMaterial(left, right) || namesMaterial(right, left);
}

/** Trimmed, blanks dropped, each name once by the fold with its first spelling kept. */
export function keptMaterials(names: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  return names.flatMap((raw) => {
    const name = raw.trim();
    const key = foldMaterial(name);
    if (key === "" || seen.has(key)) return [];
    seen.add(key);
    return [name];
  });
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 기판마다 설정된 물질 목록을 불러와서 식각 가능 물질을 설정: the materials the
 * substrate catalog's entries name, in name order. A substrate with a lower
 * oxide of any thickness names SiO2 as well. Two spellings of one name keep the
 * one with capitals first, so `Si` wins over `si` whichever entry is older.
 */
export function etchMaterialCandidates(
  substrates: readonly { readonly details: Readonly<Record<string, unknown>> }[],
): readonly string[] {
  const named = substrates.flatMap(({ details }) => {
    const oxide = details.lowerOxideThicknessUm;
    return [
      textOf(details.subMaterial),
      ...(typeof oxide === "number" && oxide > 0 ? [LOWER_OXIDE] : []),
      textOf(details.topMaterial),
    ];
  });
  const capitalsFirst = [...named].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return [...keptMaterials(capitalsFirst)].sort((a, b) => foldMaterial(a).localeCompare(foldMaterial(b)) || a.localeCompare(b));
}

/**
 * The candidates, and after them any material already named that they lack, each
 * once. A machine's dialog draws its 식각 가능 물질 from this over what the machine
 * holds, so an edit never drops one nobody unticked, and an etch step's 식각 대상
 * 막 offers it over what every etch machine holds (etch-target-film.ts).
 */
export function etchMaterialTicks(candidates: readonly string[], held: readonly string[]): readonly string[] {
  const known = new Set(candidates.map(foldMaterial));
  return [...candidates, ...keptMaterials(held).filter((name) => !known.has(foldMaterial(name)))];
}

/**
 * Whether a machine listing these materials etches the named target. With none
 * listed it etches every target. Spaces inside either spelling do not count: a
 * target of `si3 n4` is Si3N4, and a machine's `si3 n4` is held by `PE SiN 300`.
 */
export function etchesTarget(etchable: readonly string[], target: string): boolean {
  const words = wordsOf(target);
  return (
    etchable.length === 0 ||
    etchable.some((material) => {
      const key = materialKey(material);
      return materialKey(target) === key || words.includes(key) || sameMaterial(target, material);
    })
  );
}
