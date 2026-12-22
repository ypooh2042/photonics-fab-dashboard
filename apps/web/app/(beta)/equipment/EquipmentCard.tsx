import Link from "next/link";
import type { Equipment } from "@/lib/beta/equipment";
import type { DictKey, Lang } from "@/lib/i18n";
import EquipmentPhoto from "./EquipmentPhoto";
import EquipmentStatusBadge from "./EquipmentStatusBadge";
import { takesFacts } from "./takes-facts";
import { worksOnFacts, type LinkedOptions } from "./works-on-facts";

/**
 * One machine on the list. 밖에서는 대응 가능 사이즈랑 기판, 주요 스펙(모두 적지
 * 말고)만: the facts that decide whether it fits, and the rest on its own page.
 * What the machine works on comes first: evaporator는 증착할 수 있는 금속 종류가
 * 카드에 나오도록 해야함, and 식각도 식각가능물질이 카드에 나오도록 해야함.
 *
 * The name is the only link and its hit area covers the card, so a press
 * anywhere opens the machine while the link is still called by the machine's
 * name.
 */
export default function EquipmentCard({
  machine,
  metals,
  lang,
  t,
}: {
  readonly machine: Equipment;
  /** The metals the open tab's machines link, resolved once for the row. */
  readonly metals: LinkedOptions;
  readonly lang: Lang;
  readonly t: (key: DictKey) => string;
}) {
  const main = machine.spec.filter((row) => row.main).map((row) => ({ term: row.item, value: row.value }));
  return (
    <article className="equipment-card">
      <div className="equipment-card-photo">
        <EquipmentPhoto machine={machine} alt="" t={t} />
      </div>
      <div className="equipment-card-body">
        <h2 className="equipment-card-name">
          <Link className="text-link" href={`/equipment/${machine.id}`}>
            {machine.name}
          </Link>
        </h2>
        <p className="equipment-facts">
          {machine.institution === null ? null : <b className="caption-strong">{machine.institution}</b>}
          <EquipmentStatusBadge status={machine.status} directUse={machine.directUse} t={t} />
        </p>
        {machine.status.kind === "unavailable" ? (
          <p className="equipment-card-reason">{machine.status.reason}</p>
        ) : null}
        <dl className="equipment-card-facts">
          {[...worksOnFacts(machine, metals, lang), ...takesFacts(machine, t), ...main].map((fact, index) => (
            <div key={index}>
              <dt>{fact.term}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </article>
  );
}
