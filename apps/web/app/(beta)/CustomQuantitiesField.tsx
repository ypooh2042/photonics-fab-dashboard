"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { ADDED_BY_PLUS, QUANTITY_NOTICES } from "@/lib/beta/list-notice";
import {
  MAX_LIST_ENTRIES,
  labelFor,
  quantityProblemOf,
  type CustomQuantity,
} from "@/lib/beta/step-registry";
import { SI_PREFIXES, type SiPrefix } from "@/lib/beta/units";
import AddButton from "./AddButton";
import ListNoticeLine from "./ListNotice";
import { numberFrom } from "./FieldBoxes";

/**
 * Whatever figures a custom step is, each under a name its designer chose.
 *
 * 기타 공정에 보면 온도/시간 파라미터가 있는데, 기타 공정은 아예 이런거 없애고 …
 * 파라미터 추가/삭제를 넣어서 파라미터를 직접 지정하게 하고, 파라미터 값을 넣을 수
 * 있도록 하기. 단위도 직접 입력. 단위 앞에 붙는 micro/mili/kilo/mega ... 도
 * 선택하게 함.
 *
 * THE FIFTH LIST CONTROL ON THIS SURFACE AND THE FIRST WHOSE ROW NAMES ITSELF.
 * GasFlowsField and ResistSelectivitiesField are the nearest siblings and this
 * shares their card, their row, their cap and the neutral × that takes a draft
 * row away. What differs is that their two boxes are a name this repository knows
 * and a figure it bounded, while here the designer answers both: the step type
 * exists to record what step-registry.ts has no word for, so a field table naming
 * its boxes is the one thing this card cannot have.
 *
 * FOUR CONTROLS AND NOT A LINE WITH A PEN. The clean, the coat and the polish
 * present their stages as a sentence with a pen because a stage draws up to six
 * boxes and a card holds eight of them, which was most of the pane. A row here is
 * a name, a figure and the two halves of its unit, and 추가/삭제 is what the owner
 * asked for rather than a dialog. WHAT THAT COSTS, SAID OUT LOUD AND NOT
 * MEASURED: the four boxes sum past the pane's column, so a row wraps onto a
 * second line. That is the honest state of this card until somebody drives the
 * page at 1440 and 400 and decides whether the pen idiom is owed here too.
 *
 * THE UNIT IS A BOX AND NOT A SELECT, WHICH IS THE OWNER'S OWN WORD: 단위도 직접
 * 입력. The units the admin has published are offered through a `datalist`, so
 * the published spelling is one keystroke away and a unit nobody registered is
 * still writable, which is what `ChoiceField`'s 기타(직접입력) buys everywhere
 * else without a select's refusal. step-registry.ts's `CustomQuantity` says why
 * the stored value is the symbol rather than an option id, and what the softer
 * guard costs.
 *
 * THE PREFIX IS A SELECT, because it is the other case: a closed set of code
 * constants with no third answer a designer could invent, which is exactly what
 * `FieldBox`'s own `pick` arm is for. It is not drawn through that arm because
 * this row has no `RenderField` to hand it.
 *
 * ITS TWO PROBLEMS DO NOT SHARE A GRADE AND THE PAIR NO LONGER LIVES HERE. D217
 * was measured on this card and the fix stayed in this file, so the other four
 * list controls on this surface went on painting every half-finished row in the
 * refusal colour. `lib/beta/list-notice.ts` holds the grade beside the entry
 * each + appends, and `ListNoticeLine` is the only thing that writes the hue.
 */

export default function CustomQuantitiesField({
  quantities,
  units,
  busy,
  onChange,
}: {
  quantities: readonly CustomQuantity[];
  /** The units the lab offers right now, as the spellings the unit box suggests. */
  units: readonly { readonly label: string; readonly labelEn: string | null }[];
  busy: boolean;
  onChange: (quantities: readonly CustomQuantity[]) => void;
}) {
  const { t, lang } = useLanguage();
  const problem = quantityProblemOf(quantities);
  const boxId = useId();

  /**
   * One row's four boxes, each as the one answer its label needs.
   *
   * Per row and not per component, because the index is in every caption: two
   * boxes answering to one accessible name is a form nothing can drive by name,
   * and the base has to be as distinct as the caption is.
   */
  function boxesFor(index: number) {
    const at = index + 1;
    return {
      name: fieldMarkup({
        base: `${boxId}-quantityName${at}`,
        caption: `${t("betaFlowFieldQuantityName")} ${at}`,
        width: "name",
        drawn: {},
      }),
      value: fieldMarkup({
        base: `${boxId}-quantityValue${at}`,
        caption: `${t("betaFlowFieldQuantityValue")} ${at}`,
        width: "digits",
        drawn: {},
      }),
      prefix: fieldMarkup({
        base: `${boxId}-quantityPrefix${at}`,
        caption: `${t("betaFlowFieldQuantityPrefix")} ${at}`,
        width: "code",
        drawn: {},
      }),
      unit: fieldMarkup({
        base: `${boxId}-quantityUnit${at}`,
        caption: `${t("betaFlowFieldQuantityUnit")} ${at}`,
        width: "code",
        drawn: {},
      }),
    };
  }

  function setQuantity(index: number, patch: Partial<CustomQuantity>) {
    onChange(
      quantities.map((entry, at) =>
        at === index ? { ...entry, ...patch } : entry,
      ),
    );
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">
          {t("betaFlowFieldCustomQuantities")}
        </span>
        <span className="step-sum">
          {countPhrase(quantities.length, "betaFlowQuantities", lang)}
        </span>
      </div>

      {/* The published symbols, offered once for every row rather than per row:
          a datalist is addressed by id and eight copies of one list would be
          eight ids to keep apart for no gain. `labelFor` names each in the
          reader's own language, which is the one answer this surface has to
          what an entry is called. */}
      <datalist id="customQuantityUnits">
        {units.map((unit) => (
          <option key={unit.label} value={labelFor(unit, lang)} />
        ))}
      </datalist>

      {quantities.map((entry, index) => {
        const boxes = boxesFor(index);
        return (
        <div className="layer-row quantity-row" key={index}>
          <span className="stage-index">{index + 1}</span>
          {/* The index is in every label as well as in the badge, because two
              boxes answering to one accessible name is a form nothing can drive
              by name. */}
          <label className={boxes.name.className}>
            <span>{`${t("betaFlowFieldQuantityName")} ${index + 1}`}</span>
            <input
              name={`quantityName${index + 1}`}
              type="text"
              maxLength={80}
              disabled={busy}
              value={entry.name}
              onChange={(event) =>
                setQuantity(index, { name: event.target.value })
              }
              {...boxes.name.control}
            />
          </label>
          <label className={boxes.value.className}>
            <span>{`${t("betaFlowFieldQuantityValue")} ${index + 1}`}</span>
            <input
              name={`quantityValue${index + 1}`}
              type="number"
              step="any"
              disabled={busy}
              value={entry.value === undefined ? "" : String(entry.value)}
              onChange={(event) =>
                setQuantity(index, { value: numberFrom(event.target.value) })
              }
              {...boxes.value.control}
            />
          </label>
          {/* Before the unit, because that is where the prefix goes when the two
              are written: `µ` then `m` reads as `µm`. */}
          <label className={boxes.prefix.className}>
            <span>{`${t("betaFlowFieldQuantityPrefix")} ${index + 1}`}</span>
            <select
              name={`quantityPrefix${index + 1}`}
              /* Explicit, for the reason every select on this surface carries
                 one: the verification harness's name walk reads a select's
                 options into its name, and a box it cannot address by name is a
                 box no recipe can drive. */
              aria-label={`${t("betaFlowFieldQuantityPrefix")} ${index + 1}`}
              {...boxes.prefix.control}
              disabled={busy}
              value={entry.prefix ?? ""}
              onChange={(event) =>
                setQuantity(index, {
                  prefix:
                    event.target.value === ""
                      ? undefined
                      : (event.target.value as SiPrefix),
                })
              }
            >
              {/* 없음 and not 선택 안 함, which is what the catalog boxes say.
                  There is no third state here: a figure in seconds has nothing
                  in front of its unit, so no prefix IS the answer rather than a
                  question nobody got to. */}
              <option value="">{t("betaFlowQuantityNoPrefix")}</option>
              {SI_PREFIXES.map((prefix) => (
                <option key={prefix.symbol} value={prefix.symbol}>
                  {prefix.symbol}
                </option>
              ))}
            </select>
          </label>
          {/* `code` and not `catalog`, although the suggestions come out of the
              catalog. The width token answers "how wide is the widest value",
              and the value here is bounded by this row's own 16 characters
              rather than by the 64 the catalog's column takes: `nm/min` and
              `mJ/cm²` are six. `catalog` exists for the box whose value nobody
              bounded, which field-width.ts says is the select over a catalog's
              whole entry names. */}
          <label className={boxes.unit.className}>
            <span>{`${t("betaFlowFieldQuantityUnit")} ${index + 1}`}</span>
            <input
              name={`quantityUnit${index + 1}`}
              type="text"
              list="customQuantityUnits"
              maxLength={16}
              disabled={busy}
              {...boxes.unit.control}
              value={entry.unit ?? ""}
              onChange={(event) =>
                setQuantity(index, {
                  unit:
                    event.target.value.trim() === ""
                      ? undefined
                      : event.target.value,
                })
              }
            />
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t("betaFlowRemoveQuantity")} ${index + 1}`}
            disabled={busy}
            onClick={() => onChange(quantities.filter((_, at) => at !== index))}
          >
            {"×"}
          </button>
        </div>
        );
      })}

      <div className="record-actions">
        {/* Capped at the figure the schema refuses past, the way the gases are:
            a button that offered a ninth would be answered with a refusal that
            could only say the values are wrong.

            A new row opens with an empty name, which is the state the notice
            below names in its quieter grade and the write guard holds rather
            than sends. It is the empty string rather than an absent key so the
            form and the stored reader have one spelling of "nobody has typed
            this", which is `GasFlow.gas`'s own arrangement. */}
        <AddButton
          subject={t("betaFlowFieldCustomQuantities")}
          action="betaFlowAddQuantity"
          disabled={busy || quantities.length >= MAX_LIST_ENTRIES}
          onPress={() => onChange([...quantities, ADDED_BY_PLUS.quantity])}
        />
      </div>

      <ListNoticeLine
        notice={problem === null ? null : QUANTITY_NOTICES[problem]}
      />
      {/* What this card is for, said on the form rather than left to be worked
          out from four captions: the figures are the designer's to name, which is
          not true of any other box on this surface. */}
      <p className="step-sum">{t("betaFlowQuantityHint")}</p>
    </div>
  );
}
