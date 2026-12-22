import Link from "next/link";
import type { EquipmentGroupListing } from "@/lib/beta/equipment";
import { equipmentTabHref, type EquipmentGroupKey } from "@/lib/beta/equipment-groups";
import type { DictKey } from "@/lib/i18n";
import EquipmentGlyph from "./EquipmentGlyph";

/**
 * The processes a machine is filed under, one link each. Every tab is on screen
 * at every width: they wrap into rows rather than scroll, because a strip that
 * scrolled once hid four of this surface's six destinations. `replace`, so
 * browsing processes leaves one entry behind for the browser's own back.
 */
export default function EquipmentTabs({
  listing,
  current,
  t,
}: {
  readonly listing: readonly EquipmentGroupListing[];
  readonly current: EquipmentGroupKey;
  readonly t: (key: DictKey) => string;
}) {
  return (
    <nav className="equipment-tabs" aria-label={t("betaEquipmentTabs")}>
      {listing.map(({ group, machines }) => (
        <Link
          key={group.key}
          className="equipment-tab"
          data-group={group.key}
          href={equipmentTabHref(group.key)}
          replace
          scroll={false}
          aria-current={group.key === current ? "page" : undefined}
        >
          <EquipmentGlyph group={group.key} />
          <span>
            {t(group.labelKey)} <span className="equipment-tab-count">{machines.length}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
