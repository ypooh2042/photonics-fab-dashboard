"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { dosesByLayer, layerKey, nextDoseLayers } from "@/lib/beta/exposure-layer-pick";
import { factRun } from "@/lib/beta/fact-run";
import { EXPOSURE_GROUP_FIELDS } from "@/lib/beta/flow-fields";
import { EXPOSURE_NOTICE } from "@/lib/beta/list-notice";
import { EXPOSURE_DOSE_KEY, MAX_LIST_ENTRIES } from "@/lib/beta/step-registry";
import AddButton from "../../AddButton";
import ListNoticeLine from "../../ListNotice";
import RenameButton from "../../RenameButton";
import { FieldBox, withParam } from "../../FieldBoxes";
import ExposureLayerPickDialog from "./ExposureLayerPickDialog";
import {
  exposureLayersOf,
  layerIdsOf,
  type ExposureLayer,
  type MeasuredLayerView,
} from "./ExposureLayersField";

/**
 * The doses an e-beam step writes, each with the layers that dose writes.
 *
 * 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어
 * 지정해주는 식으로, which is the owner's sentence this card is. The relation
 * runs dose-to-layers and not layer-to-dose: 1개 dose에 여러 개 레이어를 지정하는
 * 식으로 가야 함. One e-beam loading writes fine gratings at one dose and coarse
 * pads at another, so a card that could hold one dose made that two steps and
 * two reservations out of one session.
 *
 * ONE LAYER MAY BE IN SEVERAL OF THEM: 똑같은 레이어 여러 번 다른 도즈로 노광할
 * 수 있도록. The beam writes it once per dose and the minutes carry each write,
 * so the card names such layers in a line under the doses. That line is what
 * tells a dose test from a dose somebody added and forgot to narrow.
 *
 * NOT ExposureLayersField WITH A DOSE BOX ADDED. That card is the photolitho
 * step's and stays exactly as it is, because one flood of light through one mask
 * is one dose: 포토리소그래피의 경우 단일 dose만 선택되므로. What the two share
 * is the layer rows, which they import from there rather than each drawing their
 * own select over what the GDS measures.
 *
 * THE LAYERS ARE A LINE AND A PEN AND NO LONGER A RUN OF SELECTS. `도즈를
 * 추가하는 거랑 레이어를 추가하는 것이 같은 페이지에 있어서 보기 불편하거든?`
 * Two doses with three layers each was eight boxes and four add controls on a
 * form that also holds the resist, the current and the develop, and the dose a
 * designer came to type was somewhere in the middle of them. So the card says
 * which layers each dose writes, in one line beside the dose box, and the
 * choosing happens in ExposureLayerPickDialog.
 *
 * ONE DIALOG FOR UP TO EIGHT DOSES, with `editing` naming the one being looked
 * at. A `<dialog>` per group would be eight elements of which seven are shut,
 * and eight copies of one piece of state to keep in step.
 *
 * THE PHOTOLITHO CARD HAS TAKEN THE SAME DIALOG AND `ExposureLayerRows` IS
 * GONE. The selects were shared between the two cards and nothing draws them
 * now, so the component went with them. What the two cards share is `layerIdsOf`
 * and the dialog.
 *
 * THE DOSE BOX IS THE SHARED FieldBox, so a dose is typed the way every other
 * number on this surface is typed and an empty box means the absence of the
 * value here as everywhere else. `EXPOSURE_GROUP_FIELDS` is the one-entry field
 * table it draws from, held against the schema's own group shape by tsc.
 *
 * A DOSE SAYS WHETHER IT IS STILL THE RECIPE'S, PER DOSE. 노광 도즈값이 레시피의
 * 기본 도즈 값과 일치할 경우 ... "레시피 표준 도즈"(볼드체)로 표준 도즈임을
 * 사용자가 알 수 있도록. The figure alone could not say it, so a designer
 * following a published condition had only their memory to go on. A card holds
 * up to eight doses of which any subset is standard, so the mark is on the group
 * and never on the card. `doseDefault` below carries the rest of the argument.
 *
 * AN EMPTY DOSE BOX MAKES THIS CARD UNSTORABLE AND IT SAYS SO. The server parses
 * with the same schema and can only answer that the values are wrong, so a
 * designer who cleared a dose box would otherwise watch the save go quiet with
 * nothing on screen saying why.
 */

/**
 * One dose and the layers it writes, as the boxes hold it.
 *
 * A bag rather than a typed pair, which is `RecipeStage`'s own shape and for its
 * reason: a draft is half-filled for most of its life, the boxes are the shared
 * FieldBox and the shared layer rows, and `withParam` is what takes a key off
 * when its box is emptied. The two readers below are the whole of what this
 * module reads out of one, so nothing here casts a stored bag to a shape it has
 * not checked.
 */
export type ExposureGroup = Readonly<Record<string, unknown>>;

/** A stored value read as exposure groups, the way `recipeStagesOf` reads a stage list. */
export function exposureGroupsOf(value: unknown): readonly ExposureGroup[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) =>
    typeof entry === "object" && entry !== null ? (entry as ExposureGroup) : {},
  );
}

/** The dose one group names, or undefined for the box nobody has filled in. */
export function groupDoseOf(group: ExposureGroup): number | undefined {
  return typeof group.doseUcCm2 === "number" ? group.doseUcCm2 : undefined;
}

/**
 * The layers one group names, or undefined for the group that named none.
 *
 * Undefined and not an empty list, because the two mean different things here:
 * no list is every pattern layer, and an empty list is a save the server
 * refuses. `withLayers` keeps them apart on the way back.
 */
export function groupLayersOf(
  group: ExposureGroup,
): readonly ExposureLayer[] | undefined {
  return Array.isArray(group.layers)
    ? exposureLayersOf(group.layers)
    : undefined;
}

/** Whether a group names no dose, which no save can store because a group with no dose cannot be priced. */
export function exposureDoseMissing(groups: readonly ExposureGroup[]): boolean {
  return groups.some((group) => groupDoseOf(group) === undefined);
}

/** The layers, written on or taken off a group. An emptied run is the key's absence, which is how a designer gets back to every pattern layer. */
function withLayers(
  group: ExposureGroup,
  layers: readonly ExposureLayer[],
): ExposureGroup {
  return withParam<unknown>(
    group,
    "layers",
    layers.length === 0 ? undefined : layers,
  );
}

export default function ExposuresField({
  groups,
  measured,
  patternFileId,
  doseDefault,
  editable,
  busy,
  onChange,
}: {
  groups: readonly ExposureGroup[];
  /** Every layer the chip's layout draws, as its analysis measured them. Empty for a chip naming no layout. */
  measured: readonly MeasuredLayerView[];
  /** The layout's per-layer polygon document, as a file id, which the dialog's figure fetches when it opens. Null leaves it on the rectangles. */
  patternFileId: number | null;
  /**
   * The dose a newly added exposure opens at, out of the recipe this step
   * names, or null for a step naming none.
   *
   * 새로 레이어를 추가할 때 디폴트로 설정되는 도즈값이 이 레시피에 속한 값으로
   * 설정됨, which is the owner's own sentence and is why this is a default on the
   * ADD rather than a value the pick writes onto the step. A step holds several
   * doses and the recipe holds one, so there is no single box for it to land in,
   * and writing it into the first group would type over a figure somebody
   * measured. `lithoDoseDefaultOf` in catalog-details.ts is the one reader of
   * the recipe and says the rest.
   *
   * IT REACHES NO GROUP THAT ALREADY EXISTS. Every dose on the card is the
   * designer's, including an empty box they cleared, which is the line
   * `seededHardBake` draws between a default and a forced value: a figure
   * recomputed per render would refill a box somebody had just emptied.
   *
   * IT IS ALSO WHAT THE 레시피 표준 도즈 MARK COMPARES AGAINST, which is the same
   * number read for a second question: 노광 도즈값이 레시피의 기본 도즈 값과
   * 일치할 경우 ... 표준 도즈임을 사용자가 알 수 있도록. The designer could not
   * otherwise tell the recipe's condition from one they typed over, so following
   * a recipe rested on remembering it.
   *
   * ONE READER FOR BOTH AND NO SECOND RESOLVER, because the set of keys the mark
   * applies to is the set this value already comes from:
   * `recipeOwnershipOf(stepType).seedsOnly` is what a recipe publishes that the
   * step holds several of, and `lithoDoseDefaultOf`'s own first guard is that
   * set read off the recipe's field table. Asking `seedsOnly` again here would
   * be a second statement of one fact and a place for the two to disagree. It is
   * also what keeps the mark off the photolitho card, which is the asymmetry the
   * owner's own sentence has: one flood of light is one dose, so `exposureMjCm2`
   * is a box the photo recipe OWNS, and typing over it drops the recipe's name
   * altogether. A step that has just said it follows nobody's procedure has no
   * standard to be measured against, which is why 표준 would be self-
   * contradictory there and why null here is also the whole of the 직접입력 and
   * withdrawn-recipe cases: neither resolves a recipe id, so neither resolves a
   * dose.
   */
  doseDefault: number | null;
  editable: boolean;
  busy: boolean;
  onChange: (groups: readonly ExposureGroup[]) => void;
}) {
  const { t, lang } = useLanguage();
  const writable = editable && !busy;
  /**
   * Which dose's layer list is open, or null.
   *
   * The index and not the group, because a group is a bag with no identity of
   * its own and the list it stands in is what names it. Closing is what sets it
   * back to null, whichever way the dialog was closed, so Escape and 취소 and a
   * 확인 all leave this in the same state.
   */
  const [editing, setEditing] = useState<number | null>(null);
  /** The group that index names, or null for no index and for an index with no group behind it. */
  const editingGroup = editing === null ? null : (groups[editing] ?? null);

  function replace(index: number, next: ExposureGroup) {
    onChange(groups.map((group, at) => (at === index ? next : group)));
  }

  const doses = groups.map((group) => layerIdsOf(groupLayersOf(group) ?? []));
  const writers = dosesByLayer(measured, doses);
  const doseNames = (numbers: readonly number[]) =>
    numbers.map((number) => `${t("betaFlowExposureWord")} ${number}`).join(", ");
  const repeated = [...writers].filter(([, numbers]) => numbers.length > 1);

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaFlowFieldExposures")}</span>
        <span className="step-sum">
          {countPhrase(groups.length, "betaFlowExposures", lang)}
        </span>
      </div>

      {/* The no-layout half of the photolitho card's MeasuredLayersLine and
          not the layer areas: `노광 도즈 아래에 측정 면적 보여주던데, 이 문구
          삭제해 주고`. The minutes beside the beam current are what this step's
          areas were for. */}
      {measured.length === 0 ? (
        <p className="step-sum">{t("betaFlowExposedLayersNoLayout")}</p>
      ) : null}

      {groups.map((group, index) => {
        const doseName = `${t("betaFlowExposureWord")} ${index + 1}`;
        const named = layerIdsOf(groupLayersOf(group) ?? []);
        return (
          <div className="exposure-group" key={index}>
            {/* Above the dose and the 노광 레이어 line rather than beside the
                figure, which is where the owner put it: "노광 레이어: ~" 이 문구
                위쪽에. It is the group's own first row, so eight doses carry
                eight independent marks and a card with one standard dose and
                one measured one says exactly that. A single mark for the card
                would be a lie in that case.

                EXACT EQUALITY AND NOT A TOLERANCE, which is the opposite of
                slot-fit.ts's CENTRE_TOLERANCE_MM and for the opposite reason.
                That compares a centre a GDS measured against the origin a slot
                states, which are two measurements of one place. This asks
                whether the figure in the box is still the one the recipe
                published, which is an identity and not a measurement: both
                sides are `Number()` of a decimal somebody typed, stored and
                read back through JSON with no arithmetic between, so the two
                doubles are bit-identical whenever the two decimals are. A
                tolerance would answer the wrong question as well, calling a
                deliberate 240.01 standard. */}
            {doseDefault !== null && groupDoseOf(group) === doseDefault ? (
              <p className="caption-strong">
                {t("betaFlowExposureStandardDose")}
              </p>
            ) : null}
            <div className="exposure-group-head">
              <span className="stage-index">{index + 1}</span>
              <FieldBox
                field={EXPOSURE_GROUP_FIELDS[0]}
                value={groupDoseOf(group)}
                indexedAs={index + 1}
                writable={editable}
                busy={busy}
                onSet={(key, value) =>
                  replace(index, withParam<unknown>(group, key, value))
                }
              />
              {/* The label and the layers as one element, so the row wraps
                  between facts and never between `노광 레이어` and the first
                  key: a label with nothing after it is a line that reads as a
                  dose writing nothing, which is the one reading this card has
                  to keep out. */}
              <span className="exposure-group-layers">
                <span className="step-sum">{`${t("betaFlowExposureLayersLabel")}:`}</span>
                {/* 패턴 레이어 전부 and never 없음, which is what
                    `betaFlowExposuresNote` under the list spells out. */}
                {named.length === 0 ? (
                  <span className="step-sum">
                    {t("betaFlowExposedLayersEvery")}
                  </span>
                ) : (
                  named.map((entry) => (
                    <span className="layer-chip" key={layerKey(entry)}>
                      {layerKey(entry)}
                    </span>
                  ))
                )}
              </span>
              <RenameButton
                subject={doseName}
                action="betaFlowExposureLayersEdit"
                opensDialog
                disabled={!writable}
                onPress={() => setEditing(index)}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`${doseName} · ${t("betaFlowRemoveExposure")}`}
                aria-disabled={!writable}
                onClick={() => {
                  if (!writable) return;
                  onChange(groups.filter((_, at) => at !== index));
                }}
              >
                {"×"}
              </button>
            </div>
          </div>
        );
      })}

      {editable ? (
        <div className="record-actions">
          <AddButton
            subject={t("betaFlowFieldExposures")}
            action="betaFlowAddExposure"
            disabled={busy || groups.length >= MAX_LIST_ENTRIES}
            onPress={() =>
              onChange([
                ...groups,
                withLayers(
                  // The recipe's dose, which is the whole of the owner's
                  // sentence about it, and nothing when no recipe answers:
                  // `withParam`'s rule is that an absent key is the empty box,
                  // so a group with no dose is one the designer types.
                  doseDefault === null ? {} : { [EXPOSURE_DOSE_KEY]: doseDefault },
                  nextDoseLayers(measured, doses),
                ),
              ])
            }
          />
        </div>
      ) : null}

      <ListNoticeLine
        notice={exposureDoseMissing(groups) ? EXPOSURE_NOTICE : null}
      />

      {repeated.length === 0 ? null : (
        <p className="step-sum">
          {t("betaFlowExposureRepeated").replace(
            "{layers}",
            factRun(repeated.map(([key, numbers]) => `${key} (${doseNames(numbers)})`)),
          )}
        </p>
      )}
      <p className="step-sum">{t("betaFlowExposuresNote")}</p>

      {/* One element for up to eight doses, opened on whichever pen was
          pressed. The write goes out through the same `replace` a keystroke in
          the dose box goes through, so the layers a designer ticks reach the
          row by autosave, and closing the element saves nothing.

          Last in the card and not beside the pen that opens it. A shut
          `<dialog>` is taken out of the flow entirely by the user agent's
          `display: none`, so where it is written decides nothing about where it
          draws; what it does decide is whether the card's own run of rows is
          readable, and a dialog between a dose and the next dose is not.

          THE GROUP IS LOOKED UP AND NOT ASSUMED, which is what `editingGroup`
          above is for. `editing` is an index into a list this component does
          not own: `router.refresh` after a save re-renders the pane with the
          server's own groups, so a second tab that deleted the last dose can
          leave this holding an index past the end while the element is open,
          and reading `.layers` off the missing group is a blank page rather
          than a dialog. An index with no group behind it closes the element,
          which is also what the designer wants to happen. */}
      <ExposureLayerPickDialog
        open={editingGroup !== null}
        subject={
          editing === null ? "" : `${t("betaFlowExposureWord")} ${editing + 1}`
        }
        measured={measured}
        patternFileId={patternFileId}
        chosen={
          editingGroup === null
            ? []
            : layerIdsOf(groupLayersOf(editingGroup) ?? [])
        }
        alsoWrittenBy={(key) =>
          doseNames((writers.get(key) ?? []).filter((number) => number - 1 !== editing))
        }
        intro="betaFlowExposureLayersPickIntro"
        noneChosenNote="betaFlowExposureLayersPickEvery"
        busy={busy}
        onConfirm={(layers) => {
          if (editing === null || editingGroup === null) return;
          replace(editing, withLayers(editingGroup, layers));
        }}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
