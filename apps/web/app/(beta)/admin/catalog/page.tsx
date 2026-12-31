import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import {
  maskMaterialsOf,
  unofferedChoiceIds,
  unofferedStageIds,
} from "@/lib/beta/catalog-details";
import { CATALOG_HISTORY_LIMIT, readCatalogHistory } from "@/lib/beta/catalog-history";
import { offeredOptions, resolveOptions } from "@/lib/beta/step-catalog";
import { CATALOG_KEYS, catalogKeysOfRole } from "@/lib/beta/step-registry";
import { CATALOG_TABS, catalogTabHref, catalogTabOf } from "@/lib/beta/admin-menu";
import type { StageOption } from "../../RecipeStagesField";
import { requireCatalogEditor } from "@/lib/beta/session";
import { frameClass } from "@/lib/beta/page-frame";
import { RECORD_LIST } from "@/lib/beta/record-shape";
import AdminMenu from "../../AdminMenu";
import CatalogHistory from "./CatalogHistory";
import CatalogSection from "./CatalogSection";

/**
 * The page this unit exists for. The process manager adds a cleaning chemistry
 * or a resist here and a designer sees it on their next page load, with no
 * deploy.
 *
 * THREE TABS OVER ONE PAGE, which began as the owner's 공정 항목 관리 탭과 공정
 * 레시피 관리 탭을 분리하는게 어떨까 싶음. 그게 관리가 더 편할듯. One section per
 * catalog was eight sections when this page was written and thirteen once four
 * process types had recipes; the units are the third tab and the fourteenth
 * catalog. lib/beta/admin-menu.ts holds which tab is which URL and why it is a
 * parameter rather than a second route; CATALOG_ROLES in the registry holds
 * which of the fourteen catalogs each tab draws.
 *
 * The strip above the sections is the whole admin menu rather than this page's
 * own tabs, which is 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. The
 * accounts page renders the same component, and that module says why the two
 * routes did not need to become one.
 *
 * Every catalog of the asked-for tab is rendered, including the ones nobody has
 * filled in yet, which is why offeredOptions answers with a full record. A
 * catalog that only appeared once it had entries would be a catalog nobody
 * could add the first entry to.
 *
 * The manager reads the same list the designer picks from, which is the whole
 * of what this page shows. An archived entry is on neither, and the way back is
 * registering its name again rather than finding its row here;
 * lib/beta/catalog-lifecycle.ts says why that keeps one id per material.
 *
 * requireCatalogEditor gates the page even though the read needs nobody in
 * particular, because adding, renaming and deleting are the operators' and the
 * site admin's, and a page offering them to a designer would be a page whose
 * every control answers 403.
 *
 * In this Next.js `searchParams` is a promise and awaiting it opts this page
 * into request-time rendering, which it already was by reading a session
 * cookie.
 */
export default async function BetaAdminCatalogPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const editor = await requireCatalogEditor("/admin/catalog");
  const listing = offeredOptions(editor);
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const tab = catalogTabOf((await searchParams).tab);
  /**
   * The same listing flattened for the one control that reaches across
   * catalogs, which is a recipe's stage card: a cleaning recipe's stage picks a
   * cleaning solution, so its section needs the list its own section does not
   * hold. The chip page builds the same view for the same control.
   *
   * Every catalog rather than only the ones a stage names, because which those
   * are is the registry's answer and not this page's. That is also what keeps
   * the cross-reference whole once the tabs render half the sections each: a
   * recipe names materials that are on the other tab, and this is the read that
   * lets its row say their names rather than their ids.
   */
  const offered: Readonly<Record<string, readonly StageOption[]>> = Object.fromEntries(
    CATALOG_KEYS.map((key) => [
      key,
      listing[key].map((option) => ({
        id: option.id,
        label: option.label,
        labelEn: option.labelEn,
        details: option.details,
        spinCurve: option.spinCurve,
        imageFileId: option.imageFileId,
      })),
    ]),
  );

  /**
   * The rows this page's own recipes name that `offered` above cannot carry,
   * which is every entry the lab has withdrawn since a recipe named it.
   *
   * TWO WALKS AND ONE LIST, which is D341 and D347 read as the one question they
   * are. A recipe names a row in two places: inside a stage, whose keys the step
   * registry answers for, and in a top-level box of its own, whose keys the
   * field table answers for. Both collectors are named for the table they
   * consult, and both answers mean the same thing here, so `resolveOptions`
   * takes them together and its Map is where a row both of them name collapses
   * to one option.
   *
   * D341, AND IT IS THE READ `offeredDetails` USED TO STAND IN FOR. A stage
   * card's boxes turn on what that stage is made of, and deleting an entry a
   * recipe's stage names archives it rather than erasing it, so the live lists
   * are a source this page has rather than the source the question has an
   * answer in: measured on the recipe tab before this read, the dialog over a
   * recipe naming a withdrawn 기타 보호제 drew seven controls where the chip
   * page's dialog over the same entry drew six, and 목표 두께 was the seventh.
   *
   * HERE AND NOT IN THE SECTION, which is the chip page's own arrangement one
   * page over: `chips/[id]/page.tsx` resolves what its flow names in its server
   * component and hands the rows down, because only the server can read a row
   * the offered list no longer carries and a client component has no route to
   * ask through. It is also one statement for the whole page rather than one
   * per section, exactly as `offered` is, because which catalogs a stage names
   * is the registry's answer and a recipe names materials that are on the other
   * tab.
   *
   * `offeredOptions` STAYS BLIND TO THE ARCHIVED HALF and that is deliberate.
   * Its own docblock is what says archived rows are excluded there and nowhere
   * else, so widening it would put withdrawn entries back on the list a manager
   * adds from and a designer picks from. `resolveOptions` filters on nothing and
   * is the reader built for exactly this, which is what `namedMaterials` feeds
   * on the chip page.
   *
   * Flattened to the same `StageOption` shape `offered` carries, because these
   * are rows the card reads and no longer rows anybody may pick: the section
   * keeps the two apart and says what each one answers.
   */
  const named: readonly StageOption[] = [
    ...resolveOptions([...unofferedStageIds(listing), ...unofferedChoiceIds(listing)]).values(),
  ].map((option) => ({
    id: option.id,
    label: option.label,
    labelEn: option.labelEn,
    details: option.details,
    spinCurve: option.spinCurve,
    imageFileId: option.imageFileId,
  }));

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <h1 className="display-md">{t(CATALOG_TABS[tab].label)}</h1>

      {/* The whole admin menu and no longer this page's own three tabs, which is
          the owner's: 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. One
          string for the heading and the link, which is the rule NavEntry already
          states for the bar. */}
      <AdminMenu current={catalogTabHref(tab)} isAdmin={editor.office === "admin"} lang={lang} />

      <p className="body">{t(CATALOG_TABS[tab].intro)}</p>

      <div className={RECORD_LIST}>
        {catalogKeysOfRole(tab).map((key) => (
          <CatalogSection
            key={key}
            catalogKey={key}
            options={listing[key]}
            resists={listing.resist}
            masks={maskMaterialsOf(listing.resist, listing.film)}
            offered={offered}
            named={named}
          />
        ))}
      </div>

      {/* Keyed by the tab, so an opened history does not stay open over another tab's lines. */}
      <CatalogHistory key={tab} lines={readCatalogHistory(editor, tab, lang)} limit={CATALOG_HISTORY_LIMIT} />
    </section>
  );
}
