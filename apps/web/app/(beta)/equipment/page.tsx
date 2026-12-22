import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { listEquipment, listEquipmentByGroup } from "@/lib/beta/equipment";
import { offeredOptions } from "@/lib/beta/step-catalog";
import { frameClass } from "@/lib/beta/page-frame";
import { canEditEquipment, requireActive } from "@/lib/beta/session";
import EquipmentAdd from "./EquipmentAdd";
import EquipmentCard from "./EquipmentCard";
import EquipmentGuide from "./EquipmentGuide";
import EquipmentStrip from "./EquipmentStrip";
import EquipmentTabs from "./EquipmentTabs";
import { groupOptionsOf } from "./equipment-form-values";
import { linkedOptions } from "./works-on-facts";

/**
 * 공정 장비: a tab per process group in registry order, and the open one's
 * machines as a row of cards. A group with no machine has no tab, and an
 * address naming no tab opens the first. The + is offered only to a reader the
 * route would accept it from. 공정 장비 알아보는 법 ends the heading's line for
 * every reader.
 */
export default async function BetaEquipmentPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const me = await requireActive("/equipment");
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const { tab } = await searchParams;
  const listing = listEquipmentByGroup();
  const open = (listing.find(({ group }) => group.key === tab) ?? listing.at(0))?.group.key;
  const machines = open === undefined ? [] : listEquipment(open);
  const metals = linkedOptions(machines, ["metal"]);

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <div className="list-head">
        <h1 className="display-md">{t("betaEquipmentNav")}</h1>
        {canEditEquipment(me) ? (
          <EquipmentAdd groups={groupOptionsOf(offeredOptions(me), t, lang)} />
        ) : null}
        <EquipmentGuide />
      </div>

      {open === undefined ? (
        <p className="notice">
          {t(canEditEquipment(me) ? "betaEquipmentEmptyEdit" : "betaEquipmentEmpty")}
        </p>
      ) : (
        <>
          <EquipmentTabs listing={listing} current={open} t={t} />
          {/* Keyed on the tab, so another process's row opens at its first card. */}
          <EquipmentStrip key={open} total={machines.length}>
            {machines.map((machine) => (
              <EquipmentCard key={machine.id} machine={machine} metals={metals} lang={lang} t={t} />
            ))}
          </EquipmentStrip>
        </>
      )}
    </section>
  );
}
