"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import {
  selectivityProblemOf,
  type ResistSelectivity,
} from "@/lib/beta/catalog-details";
import type { Choice } from "@/lib/beta/choice";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { ADDED_BY_PLUS, SELECTIVITY_NOTICES } from "@/lib/beta/list-notice";
import { MAX_LIST_ENTRIES, type CatalogOption } from "@/lib/beta/step-registry";
import AddButton from "../../AddButton";
import ChoiceField from "../../ChoiceField";
import ListNoticeLine from "../../ListNotice";
import { numberFrom } from "../../FieldBoxes";

/**
 * The resists one etch recipe has a measured selectivity against, each with its
 * own ratio.
 *
 * 선택비가 레지스트별로 다름. 선택비 설정을 레지스트별로 하도록 해야함. 다만 모든
 * 레지스트에 대한 정보를 적도록 하진 말고, +버튼 눌러서 레지스트 추가해서 선택비
 * 정보를 입력하게 하면 좋을 듯.
 *
 * THE SECOND HALF OF THAT SENTENCE IS WHY THIS IS A LIST AND NOT A GRID. A box
 * per resist, open, would ask the manager for every pair the lab has never
 * measured, and a blank box is indistinguishable from a measured 0. The + means
 * the rows that exist are the pairs somebody measured, and a resist with no row
 * is the honest "nobody has measured this", which is exactly the state the etch
 * step puts the owner's own 선택비 정보가 없습니다 sentence on. The developer
 * pairing next door is the grid shape and is the right shape there, because a
 * pairing is a yes or no for every resist on the list.
 *
 * THE FOURTH LIST CONTROL ON THIS SURFACE. GasFlowsField is its nearest
 * sibling, sharing the card, the row, the cap and the neutral × that removes a
 * draft row rather than deleting anything. What differs is the left half: a gas
 * is free text and a mask material is a box out of the lab's own vocabulary, so
 * this row carries the shared ChoiceField and therefore 기타(직접입력), the same
 * way a recipe stage's own material box does.
 *
 * ITS LEFT BOX IS A MASK MATERIAL AND NO LONGER A RESIST. 하드마스크 물질도 따로
 * 공정항목 관리에 넣어주면 좋을듯 … 식각 레시피에서 선택비도 설정할 수 있도록.
 * The list it offers is `maskMaterialsOf`, which is the resists and the films
 * designated as hard masks, and the reason it is one list rather than two is
 * written there. The STORED key of a row is still `resist`, which is the name it
 * was written under before the question widened: rows carrying it are the lab's
 * measured figures, so nothing renames them and `ResistSelectivity` keeps that
 * member for them.
 */

export default function ResistSelectivitiesField({
  entries,
  masks,
  busy,
  onChange,
}: {
  entries: readonly ResistSelectivity[];
  /** The mask materials the lab offers right now, which is the list a selectivity is stated against. */
  masks: readonly CatalogOption[];
  busy: boolean;
  onChange: (entries: readonly ResistSelectivity[]) => void;
}) {
  const { t, lang } = useLanguage();
  const problem = selectivityProblemOf(entries);
  const boxId = useId();

  /** The one box this card draws itself. The mask beside it is a ChoiceField, which carries its own. */
  function ratioBoxFor(index: number) {
    return fieldMarkup({
      base: `${boxId}-selectivityRatio${index + 1}`,
      caption: `${t("betaCatalogFieldSelectivityRatio")} ${index + 1}`,
      width: "digits",
      drawn: {},
    });
  }

  function setEntry(index: number, patch: Partial<ResistSelectivity>) {
    onChange(
      entries.map((entry, at) =>
        at === index ? { ...entry, ...patch } : entry,
      ),
    );
  }

  /**
   * A material a row names that the lab no longer offers, so its box still has
   * a value to show.
   *
   * Without it the select holds an id none of its options carry, which renders
   * as a blank box over a row the save then keeps writing: the manager would be
   * looking at a pairing they cannot see or correct. RecipeStagesField's
   * keptFor is the same guard; it can name the entry because a step page
   * resolves its materials and this page is given the offered list alone, so
   * this one can only say that the name is not on it.
   */
  function keptFor(mask: Choice) {
    if (mask.kind !== "listed") return undefined;
    if (masks.some((option) => option.id === mask.optionId)) return undefined;
    return { id: mask.optionId, label: t("betaFlowMaterialMissing") };
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">
          {t("betaCatalogFieldSelectivities")}
        </span>
        <span className="step-sum">
          {countPhrase(entries.length, "betaCatalogSelectivities", lang)}
        </span>
      </div>

      {entries.map((entry, index) => (
        <div className="layer-row" key={index}>
          <span className="stage-index">{index + 1}</span>
          {/* The index is in each label as well as in the badge, because two
              boxes answering to one accessible name is a form nothing can
              drive by name. */}
          <ChoiceField
            name={`selectivityResist${index + 1}`}
            label="betaCatalogFieldSelectivityMask"
            indexedAs={index + 1}
            value={entry.resist}
            options={masks}
            kept={keptFor(entry.resist)}
            editable
            busy={busy}
            onChange={(mask) =>
              /* An emptied box leaves the row in place holding a blank typed
                 answer, which is the one state the notice below names and the
                 server refuses. Dropping the row on 선택 안 함 would delete a
                 row the manager was in the middle of changing. */
              setEntry(index, { resist: mask ?? { kind: "typed", text: "" } })
            }
          />
          <label className={ratioBoxFor(index).className}>
            <span>{`${t("betaCatalogFieldSelectivityRatio")} ${index + 1}`}</span>
            <input
              name={`selectivityRatio${index + 1}`}
              type="number"
              step="any"
              disabled={busy}
              value={entry.ratio === undefined ? "" : String(entry.ratio)}
              onChange={(event) =>
                setEntry(index, { ratio: numberFrom(event.target.value) })
              }
              {...ratioBoxFor(index).control}
            />
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t("betaCatalogRemoveSelectivity")} ${index + 1}`}
            disabled={busy}
            onClick={() => onChange(entries.filter((_, at) => at !== index))}
          >
            {"×"}
          </button>
        </div>
      ))}

      <div className="record-actions">
        {/* Capped at the figure the schema refuses past, the way the gases are:
            a button that offered a ninth would be answered with a refusal that
            could only say the values are wrong.

            A new row opens on 기타 with nothing typed, because that is the one
            state ChoiceField reads as "the free box is open" and it is the
            state the notice below can explain. An undefined material would make
            the row unrepresentable in the stored shape. */}
        <AddButton
          subject={t("betaCatalogFieldSelectivities")}
          action="betaCatalogAddSelectivity"
          disabled={busy || entries.length >= MAX_LIST_ENTRIES}
          onPress={() => onChange([...entries, ADDED_BY_PLUS.selectivity])}
        />
      </div>

      <ListNoticeLine
        notice={problem === null ? null : SELECTIVITY_NOTICES[problem]}
      />
      {/* Which way round the ratio goes, said on the form rather than left to
          the manager's memory. Below 1 is a mask going faster than the film it
          masks, which is this lab's own measured case and the direction the etch
          step's warning turns on, so getting it backwards here would be a
          warning that lies in the reassuring direction. */}
      <p className="step-sum">{t("betaCatalogSelectivityHint")}</p>
    </div>
  );
}
