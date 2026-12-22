import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, DownloadIcon } from "../../glyphs";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { formatBytes } from "@/lib/beta/bytes";
import { equipmentIdParamSchema, readEquipment } from "@/lib/beta/equipment";
import { usageOf } from "@/lib/beta/equipment-usage";
import { etchFitGroupsOf } from "@/lib/beta/etch-fit";
import { measuredEtches } from "@/lib/beta/etch-records";
import { DEPOSITION_METHOD_LABELS } from "@/lib/beta/equipment-fit";
import { equipmentTabHref } from "@/lib/beta/equipment-groups";
import { offeredOptions } from "@/lib/beta/step-catalog";
import { CATALOG_ROLES } from "@/lib/beta/step-registry";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { formatLabTime } from "@/lib/beta/lab-time";
import { frameClass } from "@/lib/beta/page-frame";
import { displayNameFor } from "@/lib/beta/person-name";
import { canEditEquipment, requireActive } from "@/lib/beta/session";
import EquipmentPhoto from "../EquipmentPhoto";
import EquipmentStatusBadge from "../EquipmentStatusBadge";
import { takesFacts } from "../takes-facts";
import { linkedNames, linkedOptions, worksOnFacts } from "../works-on-facts";
import { capabilityCaptionKey, formValuesOf, groupOptionsOf } from "../equipment-form-values";
import EquipmentControls from "./EquipmentControls";
import EquipmentFileControls from "./EquipmentFileControls";
import EquipmentStatusButton from "./EquipmentStatusButton";
import EquipmentEtchMeasured from "./EquipmentEtchMeasured";
import EquipmentUsage from "./EquipmentUsage";

/**
 * One machine, leading with what the press on its card was for: its photo beside
 * its facts, then 스펙 and 정보, then the records, and an editor's controls. A
 * machine with no photo leads with the facts alone, except to an editor, who
 * has the upload where the photo would be.
 *
 * What it can run is a fact line per catalog its 공정 lists, the linked names
 * or, with none linked, 없음 on a recipe catalog (`전용 레시피 · 없음`) and
 * 제한 없음 on a film, then the card's own facts, 증착 가능 금속 or 식각 가능 물질
 * where the 공정 has one and 대응 가능 사이즈 and 대응 가능 기판 on every machine,
 * 지정 안 함 where nobody said, and 증착 방식 on a metal deposition machine.
 * The usual access mode rides beside the status badge. 사용법 PDF is the line under the
 * status, high enough to be on the first screen, and is left out for a reader
 * where the machine has none. An etch machine adds its 식각
 * 실측 above the 사용 이력: every measured etch run on it and the lab's fit,
 * where an editor also decides which records that fit uses.
 * The way back is the list with this machine's own tab open.
 * A retired option it still links reads under its own name, which is why the
 * names are resolved blind to retirement.
 */
export default async function BetaEquipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireActive("/equipment");
  const asked = equipmentIdParamSchema.safeParse(await params);
  if (!asked.success) notFound();
  const machine = readEquipment(asked.data.id);
  if (machine === null) notFound();

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const editor = canEditEquipment(me);
  const listHref = equipmentTabHref(machine.group.key);
  const status = machine.status;
  const linked = linkedOptions([machine], machine.group.lists);
  const facts = [
    ...machine.group.lists
      .filter((catalogKey) => catalogKey !== "metal")
      .map((catalogKey) => {
        const names = linkedNames(machine, catalogKey, linked, lang);
        const none = CATALOG_ROLES[catalogKey] === "recipe" ? "betaEquipmentNoRecipe" : "betaEquipmentNoRestriction";
        return { term: t(capabilityCaptionKey(catalogKey)), value: names.length > 0 ? factRun(names) : t(none) };
      }),
    ...worksOnFacts(machine, linked, lang),
    ...takesFacts(machine, t),
  ];
  const method = machine.capabilities.method;
  const etches = machine.group.etchesMaterials ? measuredEtches({ equipmentId: machine.id }) : null;

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <Link className="text-link text-link-back" href={listHref} aria-label={t("betaEquipmentBackAria")}>
        <ChevronLeftIcon />
        {t("betaEquipmentNav")}
      </Link>

      <div className="page-head">
        <h1 className="display-md">{machine.name}</h1>
        {editor ? (
          <EquipmentControls
            id={machine.id}
            subject={machine.name}
            initial={formValuesOf(machine)}
            groups={groupOptionsOf(offeredOptions(me), t, lang)}
            listHref={listHref}
          />
        ) : null}
      </div>

      <div className="equipment-lead">
        {machine.photo === null && !editor ? null : (
          <div className="equipment-lead-photo">
            <EquipmentPhoto machine={machine} alt={machine.name} t={t} />
            {editor ? (
              <EquipmentFileControls id={machine.id} file="photo" subject={machine.name} stored={machine.photo !== null} />
            ) : null}
          </div>
        )}

        <dl className="slot-facts">
          <dt>{t("betaEquipmentFieldGroup")}</dt>
          <dd>{t(machine.group.labelKey)}</dd>
          {machine.institution === null ? null : (
            <>
              <dt>{t("betaEquipmentFieldInstitution")}</dt>
              <dd>{machine.institution}</dd>
            </>
          )}
          <dt>{t("betaEquipmentStatus")}</dt>
          <dd className="equipment-status">
            <EquipmentStatusBadge status={status} directUse={machine.directUse} t={t} />
            {editor ? (
              <EquipmentStatusButton
                id={machine.id}
                subject={machine.name}
                current={status.kind}
                reason={status.kind === "unavailable" ? status.reason : ""}
              />
            ) : null}
            {status.kind === "unavailable" ? (
              <>
                <span className="equipment-card-reason">{status.reason}</span>
                <span className="meta">
                  {displayNameFor(status.changed.by, lang)}
                  {FACT_SEPARATOR}
                  <span className="equipment-when">{formatLabTime(status.changed.at)}</span>
                </span>
              </>
            ) : null}
          </dd>
          {machine.manual === null && !editor ? null : (
            <>
              <dt>{t("betaEquipmentManual")}</dt>
              <dd className="equipment-status">
                {machine.manual === null ? null : (
                  <>
                    <span>{formatBytes(machine.manual.byteSize)}</span>
                    {/* A plain `<a>`, because the address answers with a file and a prefetch would fetch it. */}
                    <a
                      className="icon-btn"
                      href={`/api/beta/equipment/${machine.id}/manual`}
                      aria-label={`${machine.name} · ${t("betaEquipmentManualDownload")}`}
                    >
                      <DownloadIcon />
                    </a>
                  </>
                )}
                {editor ? (
                  <EquipmentFileControls
                    id={machine.id}
                    file="manual"
                    subject={machine.name}
                    stored={machine.manual !== null}
                  />
                ) : null}
              </dd>
            </>
          )}
          {facts.map((fact) => (
            <Fragment key={fact.term}>
              <dt>{fact.term}</dt>
              <dd>{fact.value}</dd>
            </Fragment>
          ))}
          {machine.group.statesMethod ? (
            <>
              <dt>{t("betaFlowFieldDepositionMethod")}</dt>
              <dd>{t(method === null ? "betaEquipmentMethodUnstated" : DEPOSITION_METHOD_LABELS[method])}</dd>
            </>
          ) : null}
        </dl>
      </div>

      {machine.spec.length === 0 ? null : (
        <div className="equipment-section">
          <h2 className="body-strong">{t("betaEquipmentSpec")}</h2>
          <table className="step-desc-table">
            <thead>
              <tr>
                <th scope="col">{t("betaEquipmentSpecItem")}</th>
                <th scope="col">{t("betaEquipmentSpecValue")}</th>
              </tr>
            </thead>
            <tbody>
              {machine.spec.map((row, index) => (
                <tr key={index}>
                  <td>{row.item}</td>
                  <td>{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {machine.info === null ? null : (
        <div className="equipment-section">
          <h2 className="body-strong">{t("betaEquipmentFieldInfo")}</h2>
          <p className="equipment-info">{machine.info}</p>
        </div>
      )}

      {etches === null ? null : (
        <EquipmentEtchMeasured
          groups={etchFitGroupsOf(etches.records)}
          options={etches.options}
          editable={editor}
          lang={lang}
        />
      )}

      <EquipmentUsage records={usageOf(machine.id, lang)} lang={lang} />
    </section>
  );
}
