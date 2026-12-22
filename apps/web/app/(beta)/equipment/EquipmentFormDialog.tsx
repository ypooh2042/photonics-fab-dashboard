"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { patchBeta, postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import type { SpecRow } from "@/lib/beta/equipment";
import { CARD_SPEC_MAX } from "@/lib/beta/equipment-facts";
import { equipmentGroupOf, equipmentTabHref } from "@/lib/beta/equipment-groups";
import AddButton from "../AddButton";
import type { CatalogKey } from "@/lib/beta/step-registry";
import {
  draftOfForm,
  etchMaterialTicks,
  METHOD_OPTIONS,
  SAMPLE_SIZE_OPTIONS,
  SUBSTRATE_OPTIONS,
  type CapabilityCatalog,
  type EquipmentFormValues,
  type GroupOption,
} from "./equipment-form-values";

export type EquipmentFormTarget = { readonly kind: "add" } | { readonly kind: "edit"; readonly id: number };

/**
 * 장비 추가 and 수정, one dialog. Empty spec rows are dropped and a half-filled
 * one is refused by the server, so the refusal names the rule in one place.
 *
 * What the machine can run is one group of ticks per catalog the selected 공정
 * lists, the developer pairing's pattern, and 증착 방식 is a select on a metal
 * deposition machine. Changing the 공정 swaps the groups; the ticks of the old
 * one are kept in the draft and left out of the save.
 *
 * Every machine says 직접사용 가능 and ticks 대응 가능 사이즈 and 대응 가능 기판; an etch
 * machine also ticks 식각 가능 물질 out of the substrate catalog's materials,
 * which `GroupOption.etchCandidates` carries.
 *
 * 카드에 표시 marks a spec row for the list's card, CARD_SPEC_MAX of them at
 * most, so a new row starts marked while there is room and an unmarked row's
 * box is shut once there is none.
 *
 * An added machine opens its own 공정's tab, because the list draws one at a
 * time and the new card may belong to another.
 */
export default function EquipmentFormDialog({
  open,
  target,
  initial,
  groups,
  onClose,
}: {
  readonly open: boolean;
  readonly target: EquipmentFormTarget;
  readonly initial: EquipmentFormValues;
  readonly groups: readonly GroupOption[];
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const boxId = useId();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setValues(initial);
      setFailure(null);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open, initial]);

  function update<K extends keyof EquipmentFormValues>(key: K, value: EquipmentFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function setTick(catalogKey: CatalogKey, id: number, ticked: boolean) {
    const held = values.capabilities[catalogKey] ?? [];
    update("capabilities", {
      ...values.capabilities,
      [catalogKey]: ticked ? [...held, id] : held.filter((kept) => kept !== id),
    });
  }

  function toggled(list: readonly string[], value: string, on: boolean): readonly string[] {
    return on ? [...list.filter((kept) => kept !== value), value] : list.filter((kept) => kept !== value);
  }

  function setRow(index: number, patch: Partial<SpecRow>) {
    update(
      "spec",
      values.spec.map((row, at) => (at === index ? { ...row, ...patch } : row)),
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const body = draftOfForm(values, selectedGroup);
    const result =
      target.kind === "add"
        ? await postBeta<{ equipment: { id: number } }>("/api/beta/equipment", body)
        : await patchBeta<{ equipment: { id: number } }>(`/api/beta/equipment/${target.id}`, body);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    onClose();
    const group = equipmentGroupOf(values.group);
    if (target.kind === "add" && group !== null) router.replace(equipmentTabHref(group.key), { scroll: false });
    router.refresh();
  }

  const box = (key: string, caption: string, width: "code" | "name" | "prose" | "widget") =>
    fieldMarkup({ base: `${boxId}-${key}`, caption, width, drawn: {} });
  const groupBox = box("group", t("betaEquipmentFieldGroup"), "code");
  const nameBox = box("name", t("betaEquipmentFieldName"), "name");
  const institutionBox = box("institution", t("betaEquipmentFieldInstitution"), "name");
  const infoBox = box("info", t("betaEquipmentFieldInfo"), "prose");
  const methodBox = box("method", t("betaFlowFieldDepositionMethod"), "name");
  const directUseBox = box("directUse", t("betaEquipmentDirectUse"), "widget");
  const heading = t(target.kind === "add" ? "betaEquipmentAdd" : "betaEquipmentEdit");
  const selectedGroup = groups.find((group) => group.key === values.group);
  const mainRows = values.spec.filter((row) => row.main).length;
  const etchTicks =
    selectedGroup?.etchesMaterials === true ? etchMaterialTicks(selectedGroup.etchCandidates, values.etchMaterials) : [];

  /** One catalog's ticks, `widget`-wide boxes as the developer pairing draws them. */
  function capabilityTicks(entry: CapabilityCatalog) {
    const ticked = values.capabilities[entry.catalogKey] ?? [];
    return (
      <div className="equipment-spec-rows" key={entry.catalogKey}>
        <span className="caption-strong">{entry.caption}</span>
        <div className={FIELD_PACK}>
          {entry.options.map((option) => {
            const name = `${entry.caption} · ${option.label}`;
            const tick = box(`${entry.catalogKey}-${option.id}`, name, "widget");
            return (
              <label className={tick.className} key={option.id}>
                <span>{option.label}</span>
                <span>
                  <input
                    name={`capability${option.id}`}
                    type="checkbox"
                    disabled={busy}
                    aria-label={name}
                    {...tick.control}
                    checked={ticked.includes(option.id)}
                    onChange={(event) => setTick(entry.catalogKey, option.id, event.target.checked)}
                  />
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  /** A group of ticks over string values, `capabilityTicks`' shape. */
  function stringTicks(
    key: string,
    caption: string,
    options: readonly { readonly value: string; readonly label: string }[],
    held: readonly string[],
    onChange: (next: readonly string[]) => void,
  ) {
    return (
      <div className="equipment-spec-rows">
        <span className="caption-strong">{caption}</span>
        <div className={FIELD_PACK}>
          {options.map((option) => {
            const name = `${caption} · ${option.label}`;
            const tick = box(`${key}-${option.value}`, name, "widget");
            return (
              <label className={tick.className} key={option.value}>
                <span>{option.label}</span>
                <span>
                  <input
                    name={`${key}:${option.value}`}
                    type="checkbox"
                    disabled={busy}
                    aria-label={name}
                    {...tick.control}
                    checked={held.includes(option.value)}
                    onChange={(event) => onChange(toggled(held, option.value, event.target.checked))}
                  />
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={() => {
        if (!busy) onClose();
      }}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      {open ? (
        <form className={FIELD_PACK} onSubmit={(event) => void submit(event)}>
          <h2 className="tagline" id={headingId}>
            {heading}
          </h2>

          <label className={groupBox.className}>
            <span>{t("betaEquipmentFieldGroup")}</span>
            <select
              name="group"
              required
              disabled={busy}
              value={values.group}
              aria-label={t("betaEquipmentFieldGroup")}
              {...groupBox.control}
              onChange={(event) => update("group", event.target.value)}
            >
              <option value="" disabled />
              {groups.map((group) => (
                <option key={group.key} value={group.key}>
                  {group.label}
                </option>
              ))}
            </select>
          </label>

          <label className={nameBox.className}>
            <span>{t("betaEquipmentFieldName")}</span>
            <input
              name="name"
              type="text"
              required
              maxLength={120}
              disabled={busy}
              value={values.name}
              {...nameBox.control}
              onChange={(event) => update("name", event.target.value)}
            />
          </label>

          <label className={institutionBox.className}>
            <span>{t("betaEquipmentFieldInstitution")}</span>
            <input
              name="institution"
              type="text"
              maxLength={80}
              disabled={busy}
              value={values.institution}
              {...institutionBox.control}
              onChange={(event) => update("institution", event.target.value)}
            />
          </label>

          <label className={directUseBox.className}>
            <span>{t("betaEquipmentDirectUse")}</span>
            <span>
              <input
                name="directUse"
                type="checkbox"
                disabled={busy}
                aria-label={t("betaEquipmentDirectUse")}
                {...directUseBox.control}
                checked={values.directUse}
                onChange={(event) => update("directUse", event.target.checked)}
              />
            </span>
          </label>

          {stringTicks(
            "sampleSize",
            t("betaEquipmentSampleSize"),
            SAMPLE_SIZE_OPTIONS.map((size) => ({ value: size.value, label: t(size.labelKey) })),
            values.sampleSizes,
            (next) => update("sampleSizes", next),
          )}

          {stringTicks(
            "substrate",
            t("betaEquipmentSubstrates"),
            SUBSTRATE_OPTIONS.map((kind) => ({ value: kind.value, label: t(kind.labelKey) })),
            values.substrates,
            (next) => update("substrates", next),
          )}

          <label className={infoBox.className}>
            <span>{t("betaEquipmentFieldInfo")}</span>
            <textarea
              name="info"
              rows={4}
              maxLength={2000}
              disabled={busy}
              value={values.info}
              {...infoBox.control}
              onChange={(event) => update("info", event.target.value)}
            />
          </label>

          {selectedGroup?.statesMethod === true ? (
            <label className={methodBox.className}>
              <span>{t("betaFlowFieldDepositionMethod")}</span>
              <select
                name="method"
                disabled={busy}
                value={values.method}
                aria-label={t("betaFlowFieldDepositionMethod")}
                {...methodBox.control}
                onChange={(event) => update("method", event.target.value)}
              >
                <option value="">{t("betaEquipmentMethodUnstated")}</option>
                {METHOD_OPTIONS.map((method) => (
                  <option key={method.value} value={method.value}>
                    {t(method.labelKey)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {selectedGroup?.lists.filter((entry) => entry.options.length > 0).map(capabilityTicks)}

          {etchTicks.length === 0
            ? null
            : stringTicks(
                "etchMaterial",
                t("betaEquipmentEtchMaterials"),
                etchTicks.map((name) => ({ value: name, label: name })),
                values.etchMaterials,
                (next) => update("etchMaterials", next),
              )}

          <div className="equipment-spec-rows">
            <span className="caption-strong">{t("betaEquipmentSpec")}</span>
            <p className="meta">{t("betaEquipmentSpecMainLimit").replace("{max}", String(CARD_SPEC_MAX))}</p>
            {values.spec.map((row, index) => {
              const at = index + 1;
              const itemBox = box(`item${at}`, `${t("betaEquipmentSpecItem")} ${at}`, "code");
              const valueBox = box(`value${at}`, `${t("betaEquipmentSpecValue")} ${at}`, "name");
              const mainBox = box(`main${at}`, `${t("betaEquipmentSpecMain")} ${at}`, "widget");
              return (
                <div className="layer-row gas-row" key={index}>
                  <span className="stage-index">{at}</span>
                  <label className={itemBox.className}>
                    <span>{`${t("betaEquipmentSpecItem")} ${at}`}</span>
                    <input
                      name={`specItem${at}`}
                      type="text"
                      maxLength={80}
                      disabled={busy}
                      value={row.item}
                      {...itemBox.control}
                      onChange={(event) => setRow(index, { item: event.target.value })}
                    />
                  </label>
                  <label className={valueBox.className}>
                    <span>{`${t("betaEquipmentSpecValue")} ${at}`}</span>
                    <input
                      name={`specValue${at}`}
                      type="text"
                      maxLength={200}
                      disabled={busy}
                      value={row.value}
                      {...valueBox.control}
                      onChange={(event) => setRow(index, { value: event.target.value })}
                    />
                  </label>
                  <label className={mainBox.className}>
                    <span>{t("betaEquipmentSpecMain")}</span>
                    <span>
                      <input
                        name={`specMain${at}`}
                        type="checkbox"
                        disabled={busy || (!row.main && mainRows >= CARD_SPEC_MAX)}
                        aria-label={`${t("betaEquipmentSpecMain")} ${at}`}
                        {...mainBox.control}
                        checked={row.main}
                        onChange={(event) => setRow(index, { main: event.target.checked })}
                      />
                    </span>
                  </label>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`${t("betaEquipmentSpec")} ${at} · ${t("delete")}`}
                    disabled={busy}
                    onClick={() =>
                      update(
                        "spec",
                        values.spec.filter((_, kept) => kept !== index),
                      )
                    }
                  >
                    {"×"}
                  </button>
                </div>
              );
            })}
            <div className="record-actions">
              <AddButton
                subject={t("betaEquipmentSpec")}
                disabled={busy || values.spec.length >= 40}
                onPress={() =>
                  update("spec", [...values.spec, { item: "", value: "", main: mainRows < CARD_SPEC_MAX }])
                }
              />
            </div>
          </div>

          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}

          <div className="record-actions">
            <button
              type="submit"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={busy || undefined}
            >
              {t("save")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busy) onClose();
              }}
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
