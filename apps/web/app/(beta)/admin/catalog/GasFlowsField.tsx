"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { gasFlowsIncomplete, type GasFlow } from "@/lib/beta/catalog-details";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { ADDED_BY_PLUS, GAS_NOTICE } from "@/lib/beta/list-notice";
import { MAX_LIST_ENTRIES } from "@/lib/beta/step-registry";
import AddButton from "../../AddButton";
import ListNoticeLine from "../../ListNotice";
import { numberFrom } from "../../FieldBoxes";

/**
 * The gases of one etch recipe, each with its own flow.
 *
 * 식각레시피는 식각 가스별로 유량을 설정할 수 있도록 하고 식각 가스도
 * 가변적으로 추가/삭제하게 해야지. One gas box and one flow box could only ever
 * say a single-gas etch, and a CHF3/O2 or an SF6/C4F8 is two gases whose ratio
 * is most of what makes the recipe what it is.
 *
 * A LIST CONTROL OF ITS OWN AND NOT A GENERALISATION OF THE RECIPE STAGE CARD.
 * That card is a ChoiceField over the lab's vocabulary beside a run of figures
 * a table decides, with retired entries to keep showable and a flow step's
 * props to carry; this is a free-text name beside a number, on a catalog entry.
 * A control general enough to be both would take a field table and a value bag,
 * which is FieldBoxes, and FieldBoxes is exactly what cannot draw a list. What
 * the list controls do share is the shape of the row and the cap, and those are
 * shared: `.layer-row`, `.stage-index`, the neutral `.icon-btn` and
 * MAX_LIST_ENTRIES are the same ones.
 *
 * The removal is the neutral cell the other lists use rather than the red fill
 * the catalog's own can wears. A can on a row of this list deletes nothing: the
 * row is a draft inside the pen, 취소 brings it back, and eight red cells
 * stacked in one column would be the loudest thing on a form whose actual
 * delete is one glyph further up.
 *
 * No notice is rendered for an over-long list, because the add button stops
 * offering a ninth. A row with no gas named is the one state the server refuses
 * and the page can explain, so that one gets a sentence.
 */

export default function GasFlowsField({
  gases,
  busy,
  onChange,
}: {
  gases: readonly GasFlow[];
  busy: boolean;
  onChange: (gases: readonly GasFlow[]) => void;
}) {
  const { t, lang } = useLanguage();
  const boxId = useId();

  /** One row's two boxes. The index is in the base as well as in the caption, because the caption is what names the box. */
  function boxesFor(index: number) {
    const at = index + 1;
    return {
      gas: fieldMarkup({
        base: `${boxId}-gas${at}`,
        caption: `${t("betaCatalogFieldEtchGas")} ${at}`,
        width: "code",
        drawn: {},
      }),
      flow: fieldMarkup({
        base: `${boxId}-flow${at}`,
        caption: `${t("betaCatalogFieldFlowSccm")} ${at}`,
        width: "digits",
        drawn: {},
      }),
    };
  }

  function setGas(index: number, patch: Partial<GasFlow>) {
    onChange(
      gases.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)),
    );
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaCatalogFieldEtchGases")}</span>
        <span className="step-sum">
          {countPhrase(gases.length, "betaCatalogGases", lang)}
        </span>
      </div>

      {gases.map((entry, index) => {
        const boxes = boxesFor(index);
        return (
        <div className="layer-row gas-row" key={index}>
          <span className="stage-index">{index + 1}</span>
          {/* The index is in the label as well as in the badge, because two
              boxes answering to one accessible name is a form nothing can
              drive by name. */}
          {/* `code` and not `name`, on both counts. A gas is written `C4F8` or
              `CHF3`, which is a token recognised rather than read, and that is
              what the width is for. It is also what makes the row fit: measured
              in the pen at 1440, a 256px `name` box put the index, the two
              boxes and the × at 446px inside a 418px card, so every one of
              eight rows wrapped onto three lines. */}
          <label className={boxes.gas.className}>
            <span>{`${t("betaCatalogFieldEtchGas")} ${index + 1}`}</span>
            <input
              name={`gas${index + 1}`}
              type="text"
              maxLength={80}
              disabled={busy}
              value={entry.gas}
              onChange={(event) => setGas(index, { gas: event.target.value })}
              {...boxes.gas.control}
            />
          </label>
          <label className={boxes.flow.className}>
            <span>{`${t("betaCatalogFieldFlowSccm")} ${index + 1}`}</span>
            <input
              name={`flow${index + 1}`}
              type="number"
              step="any"
              disabled={busy}
              value={entry.flowSccm === undefined ? "" : String(entry.flowSccm)}
              onChange={(event) =>
                setGas(index, { flowSccm: numberFrom(event.target.value) })
              }
              {...boxes.flow.control}
            />
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t("betaCatalogRemoveGas")} ${index + 1}`}
            disabled={busy}
            onClick={() => onChange(gases.filter((_, at) => at !== index))}
          >
            {"×"}
          </button>
        </div>
        );
      })}

      <div className="record-actions">
        {/* Capped at the figure the schema refuses past, the way a coat's
            stages are: a button that offered a ninth would be answered with a
            refusal that could only say the values are wrong. */}
        <AddButton
          subject={t("betaCatalogFieldEtchGases")}
          action="betaCatalogAddGas"
          disabled={busy || gases.length >= MAX_LIST_ENTRIES}
          onPress={() => onChange([...gases, ADDED_BY_PLUS.gas])}
        />
      </div>

      <ListNoticeLine notice={gasFlowsIncomplete(gases) ? GAS_NOTICE : null} />
    </div>
  );
}
