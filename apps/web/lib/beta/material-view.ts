import type { DictKey, Lang } from "@/lib/i18n";
import { listedIdOf } from "./choice";
import { FACT_SEPARATOR } from "./fact-run";
import type { ChoiceNamer } from "./flow-fields";
import { labelFor, type CatalogKey, type CatalogOption, type CatalogOptionId, type StepMaterials } from "./step-registry";

/**
 * What a step's or a condition's answered boxes look like once the server has
 * resolved them, and what each one reads as to a person.
 *
 * ITS OWN MODULE BECAUSE FOUR PLACES BUILD IT AND THREE PLACES RENDER IT. The
 * chip page and the manager's condition page both flatten a stored materials
 * map for the wire; the rail, the condition panel and the manager's listing all
 * turn one into a line of text. Before the typed answer existed each of those
 * was two or three lines of the same conditional, copied, and adding a second
 * arm to a shape in seven places is how one of them comes to print
 * `[object Object]` where a designer's own words belong.
 *
 * Pure, with no database import, so the client controls can have the type and
 * the server pages can call the resolver.
 */

/**
 * One answered box as the wire carries it.
 *
 * A union rather than an id with a nullable label, because an answer is one of
 * two different things and a reader has to be able to tell them apart. `label`
 * is null inside the listed arm when the recorded id resolves to no option row
 * at all, which a JSON column cannot refuse and the page therefore has to be
 * able to say out loud.
 */
export type MaterialView =
  | {
      readonly kind: "listed";
      readonly id: number;
      readonly label: string | null;
      readonly labelEn: string | null;
    }
  | { readonly kind: "typed"; readonly text: string };

/**
 * Every id a stored materials map names, which is every box answered with
 * something the lab published.
 *
 * A typed answer names no row, so it is absent here rather than present as a
 * null: this list feeds resolveOptions, and asking it to resolve a name
 * somebody typed would be asking the wrong question.
 */
export function listedMaterialIds(materials: StepMaterials): readonly CatalogOptionId[] {
  return Object.values(materials).flatMap((choice) => {
    const id = listedIdOf(choice);
    return id === undefined ? [] : [id];
  });
}

/**
 * A stored materials map flattened for the wire, in the order the form asks for
 * the catalogs.
 *
 * The resolved map is given rather than read here, because resolving ids is one
 * statement per page and this runs per record.
 */
export function materialViewsOf(
  catalogs: readonly CatalogKey[],
  materials: StepMaterials,
  resolved: ReadonlyMap<CatalogOptionId, CatalogOption>,
): readonly MaterialView[] {
  return catalogs.flatMap((catalogKey): MaterialView[] => {
    const choice = materials[catalogKey];
    if (choice === undefined) return [];
    if (choice.kind === "typed") return [{ kind: "typed", text: choice.text }];
    const option = resolved.get(choice.optionId);
    return [
      {
        kind: "listed",
        id: choice.optionId,
        label: option?.label ?? null,
        labelEn: option?.labelEn ?? null,
      },
    ];
  });
}

/** The same map keyed by catalog, which is what a form needs and a line of text does not. */
export function materialViewsByCatalog(
  catalogs: readonly CatalogKey[],
  materials: StepMaterials,
  resolved: ReadonlyMap<CatalogOptionId, CatalogOption>,
): Readonly<Record<string, MaterialView>> {
  const views: Record<string, MaterialView> = {};
  for (const catalogKey of catalogs) {
    const [view] = materialViewsOf([catalogKey], materials, resolved);
    if (view !== undefined) views[catalogKey] = view;
  }
  return views;
}

/**
 * What one answered box reads as, for a page with room for a name and no room
 * for a control.
 *
 * A typed answer carries a mark saying nobody published it, because a designer
 * reading a flow has to be able to tell the lab's vocabulary from their own
 * note to themselves.
 */
export function materialName(material: MaterialView, lang: Lang, t: (key: DictKey) => string): string {
  if (material.kind === "typed") return `${material.text}${FACT_SEPARATOR}${t("betaChoiceTypedMark")}`;
  return material.label === null
    ? t("betaFlowMaterialMissing")
    : labelFor({ label: material.label, labelEn: material.labelEn }, lang);
}

/**
 * What a select calls the one entry it shows that the lab no longer offers.
 *
 * THE ONE COPY OF A SENTENCE TWO SURFACES HAVE TO AGREE ON, which is D349. The
 * stage card and the admin catalog's own choice boxes each built this behind the
 * same `kind === "listed" && label !== null` guard, byte for byte. Spelling it
 * twice is what made them agree and is also how they would come apart: a unit
 * that reworded one would leave the other saying the old thing about the same
 * row, which is the shape D324 and D341 were both about one level down.
 *
 * NOT `materialName` ABOVE AND NOT A WRAPPER ROUND IT. That function answers
 * `betaFlowMaterialMissing` for a null label, so appending the mark to its
 * output prints `이름을 찾을 수 없음 · 지금은 제공 안 함`, which claims the name
 * is both unknown and withdrawn. The two sentences are alternatives rather than
 * a stem and a suffix, so the branch is here and the caller hands over a view.
 *
 * `null` FOR A VIEW THAT CANNOT NAME ITSELF, and the caller says what to put
 * there. Both callers say `betaFlowMaterialMissing`, which is the honest answer
 * for an id naming no row at all, but that is a sentence about THEIR box rather
 * than about this rule: `nameListedChoice` below gives the same state the same
 * words for its own reason, and a default in here would make the two look like
 * one decision.
 */
export function retiredMaterialLabel(
  view: MaterialView | undefined,
  lang: Lang,
  t: (key: DictKey) => string,
): string | null {
  if (view === undefined || view.kind !== "listed" || view.label === null) return null;
  return `${labelFor({ label: view.label, labelEn: view.labelEn }, lang)}${FACT_SEPARATOR}${t("betaFlowMaterialRetired")}`;
}

/**
 * What one answer inside a parameter reads as, given whatever this page can
 * look an id up in.
 *
 * THE ONE COPY OF THE RULE, which is the whole lesson of F12. Four surfaces
 * print an option named inside a parameter and each holds its ids in a
 * different shape: the manager's listing has the offered rows, a server page
 * has the resolved map, the rail has the views it was sent. The shapes differ
 * and the grammar does not, and a module-level default that answered `?` for
 * the surfaces that had not said how to resolve an id is how
 * /steps/<type> came to print `선택비 ? 1.5` against the same row the
 * admin page printed `레지스트별 선택비 <resist> 1.5` off. So the lookup is the
 * parameter and the three sentences are here.
 *
 * A typed answer carries the mark saying nobody published it, for the reason
 * materialName above gives. An id that resolves to nothing says the name could
 * not be found rather than inventing one, which is also what a retired row
 * reads as, and 0005's retire-never-delete rule is why that is a real state.
 */
export function nameListedChoice(
  find: (optionId: number) => { readonly label: string; readonly labelEn: string | null } | undefined,
  lang: Lang,
  t: (key: DictKey) => string,
): ChoiceNamer {
  return (choice) => {
    if (choice.kind === "typed") return `${choice.text}${FACT_SEPARATOR}${t("betaChoiceTypedMark")}`;
    const found = find(choice.optionId);
    return found === undefined ? t("betaFlowMaterialMissing") : labelFor(found, lang);
  };
}

/**
 * The same rule over the views a client was sent, which is the shape a layer's
 * metal and a stage's materials arrive in on the chip page.
 *
 * The rail and the detail pane both print one step's parameters, and until this
 * existed the pane had no namer at all: it called `summarize` without one and
 * the default answered `?` for every stage material. A measured value needs no
 * namer of its own: the one that names an option is a coat's thickness, and
 * the pane reads those through the plan's stages, so the plan's namer already
 * covers every one it draws.
 */
export function nameNestedChoice(
  nested: Readonly<Record<string, MaterialView>>,
  lang: Lang,
  t: (key: DictKey) => string,
): ChoiceNamer {
  return nameListedChoice(
    (optionId) => {
      const view = nested[String(optionId)];
      return view === undefined || view.kind === "typed" || view.label === null
        ? undefined
        : { label: view.label, labelEn: view.labelEn };
    },
    lang,
    t,
  );
}
