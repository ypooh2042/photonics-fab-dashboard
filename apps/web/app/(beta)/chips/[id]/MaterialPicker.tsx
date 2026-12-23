"use client";

import { Fragment, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import { optionNoteOf } from "@/lib/beta/catalog-details";
import { readDraftChoice, type Choice } from "@/lib/beta/choice";
import { shownTarget, storedTarget, targetEntries } from "@/lib/beta/etch-target-film";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { fieldsAt, narrowedOutNote, offersCatalog, qualifierOf } from "@/lib/beta/flow-fields";
import { retiredMaterialLabel, type MaterialView } from "@/lib/beta/material-view";
import { unnamedRecipeAnswerOf } from "@/lib/beta/recipe-ownership";
import {
  catalogLabelFor,
  offersBlankChoice,
  offersTypedChoice,
  pickedCatalogsOf,
  recipeChoiceCatalogOf,
  labelFor,
  type CatalogKey,
  type SpinCurve,
  type StepType,
} from "@/lib/beta/step-registry";
import ChoiceField from "../../ChoiceField";
import FieldBoxes, { FieldBox } from "../../FieldBoxes";

/**
 * One box per catalog the step type draws on, which is the whole picker for
 * every step type there is.
 *
 * The registry already says which catalogs a step of this kind names once, so
 * this loops that list instead of being a form per type. The box itself is the
 * shared control, so 기타(직접입력) and its free input arrive here for nothing
 * and arrive identically on the admin's condition form next door. Which boxes
 * offer it is the registry's answer rather than this control's, which is what
 * lets the six recipe boxes leave it off without this file naming a catalog.
 * `offersBlankChoice` is the same split over 선택 안 함, and it is why the
 * substrate box withholds that answer without this file saying 기판 or
 * `chip_prep`.
 *
 * The recipe box is also the one box here whose empty answer has two names.
 * `unnamedRecipeAnswerOf` is what reads which, so this control asks one reader
 * rather than deciding what a written-out step means; lib/beta/recipe-ownership.ts
 * is where 선택 안 함 and 직접입력 are told apart and why neither is stored. The
 * reader it asks is the one that cannot see a name, because the option is picked
 * to take the name off and has to say what that leaves.
 *
 * `pickedCatalogsOf` rather than `catalogsOf`, because a step may also name a
 * catalog once per stage and the card below draws those boxes. The registry
 * holds that line so this control does not have to know which step type names
 * what how often.
 *
 * One width across every box rather than each sized to its own longest option.
 * Sized per catalog they measured 117px to 149px: the spread between `IPA` and
 * `MIBK:IPA 1:3` is a fact about the lab's vocabulary and says nothing about
 * the step being edited.
 *
 * AN OPTION SAYS WHAT THE CATALOG SAYS ABOUT IT, which is one line here and is
 * the reason it is a line here rather than a resist case: 이 레지스트를 … 타입이
 * 무엇인지 공정 설계자가 알 수 있도록 명시해주는게 필요함. A positive and a
 * negative resist take one layout to opposite chips, and this box is the other
 * place a designer picks one. catalog-details.ts's optionNoteOf answers nothing
 * for every catalog that says nothing, and RecipeStagesField reads the same
 * function, so one entry reads the same way in both boxes that offer it.
 *
 * A BOX MAY BRING ITS QUALIFYING PARAMETER WITH IT, which is the one thing here
 * that is not a catalog. 현상액 시간 조건은 현상액 오른쪽에 오게 하는게 맞음, so
 * the develop time is drawn immediately after the developer rather than six
 * boxes down in the parameter pack. Which parameter that is comes off
 * `qualifierOf`, a table in lib/beta/flow-fields.ts keyed on the catalog, so
 * this control names no step type and no parameter. It asks the table what goes
 * beside each box it is already drawing. StepParamFields draws the rest, and
 * `fieldsAt` is what keeps the same field out of both: a box a catalog has
 * claimed is in no pack at all.
 *
 * SOME PARAMETERS COME BEFORE EVERY BOX, which is the second kind of field here
 * that is not a catalog. The field table gives each one the place
 * `aboveCatalogs` and `fieldsAt` reads them off in its order, so this component
 * places them without knowing why any one of them is there.
 *
 * Two reasons exist today. 맨 처음부터 물어봐야 하는 것은 리프트오프 여부.
 * 리프트오프가 아닌 단순증착이면 리프트오프 용액 자체를 선택하지 않음: a
 * deposition's first control is the liftoff question rather than the solvent
 * select, and answering 단순증착 takes the solvent box off the row entirely
 * rather than leaving it empty, which is `offersCatalog` reading GATED_BY. 식각
 * 레시피 위쪽에 위치함. 즉, 식각 레시피에 종속되는 값이 아님: an etch's hard
 * bake is above the recipe box because that is how the form says it is not the
 * recipe's. Its own 여부 question is up here too and that one DOES rule a box
 * out, which is the two figures under it; it is the one leading field that is
 * both a gate's question and a gated box.
 *
 * THEY GET A PACK OF THEIR OWN, AND THAT IS THE 위쪽 IN THE OWNER'S SENTENCE.
 * One pack wraps, so leading fields and catalog boxes sharing a pack sit on one
 * line until the line fills. Driven and measured at 1440, 900 and 500: the
 * etch's two bakes rendered at y=203 beside 식각 레시피 at y=203, which reads
 * before the recipe and is not above it. A requirement about position had been
 * delivered as one about order. Two packs put the leading fields on their own
 * line at every width, which is also what 맨 처음부터 asks of the deposition's
 * liftoff question.
 *
 * AND SOME COME AFTER EVERY BOX AND BEFORE THE STAGE CARD, WHICH IS THE THIRD
 * PACK AND IS WHY IT IS HERE RATHER THAN IN StepDetail. 도포 단계 위쪽, 도포
 * 레시피 아래 is a position between two things this component draws and one the
 * pane draws next, so the honest seam is the end of this component: StepDetail
 * renders the stage card directly after it, and a pack opened there instead
 * would put two of the three places in one file and the third in another.
 *
 * BOTH OF THOSE PACKS ARE `FieldBoxes` AND USED TO BE A `.map` EACH, WHICH IS
 * D296. The two hand-rolled runs drew every field they were given, so a kind
 * `drawnByCaller` answers true for would have reached `FieldBox` and rendered
 * as a number input with nothing in the types refusing it. Nothing declares one
 * in either place today, measured over all eleven step types: every one of the
 * seven caller-drawn declarations sits in `pack`. Sharing the component
 * that already filters leaves one place to get this wrong instead of three, and
 * `flow-field-places.test.ts` fails the declaration rather than waiting for the
 * filter to hide it. The qualifier beside a catalog box is the one `FieldBox`
 * call left here, because it is one box inside the catalog pack rather than a
 * pack of its own.
 *
 * THE COAT IS THE ONE STEP TYPE THAT DECLARES IT, and its eight boxes are the
 * whole of what this third pack draws today: the two 여부 questions about the
 * chip before the first coat and the six figures they open. Every other type
 * leaves it empty and renders nothing here, which flow-field-shape.test.ts holds
 * per step type and per gate answer rather than leaving it assumed.
 */

/** One option a designer may pick. Always resolvable, because it came off the offered list. */
export interface OptionView {
  readonly id: number;
  readonly label: string;
  readonly labelEn: string | null;
  /** The resists a developer develops, and empty for every other catalog. lib/beta/developer-pairing.ts reads it. */
  readonly pairedResistIds: readonly number[];
  /** What the process manager wrote on this entry. A film's fixed thickness is read off it, which is what shapes the CVD form. */
  readonly details: Readonly<Record<string, unknown>>;
  /** A resist's spin curve and photo, null on everything else, which a coat stage's popup draws beside its RPM box. */
  readonly spinCurve: SpinCurve | null;
  readonly imageFileId: number | null;
}

export default function MaterialPicker({
  stepType,
  chosen,
  recorded,
  recordedInParams,
  offered,
  targetMaterials = [],
  limitTo,
  params,
  locked,
  editable,
  busy,
  onPick,
  onSetParam,
}: {
  stepType: StepType;
  /** What the draft answers right now, keyed by catalog key. */
  chosen: Readonly<Record<string, Choice>>;
  /** What the stored step names, resolved. The only source for an option the catalog no longer offers. */
  recorded: Readonly<Record<string, MaterialView>>;
  /** What the stored step names inside its parameters, resolved and keyed by option id, for a withdrawn film an older 식각 대상 막 names. */
  recordedInParams: Readonly<Record<string, MaterialView>>;
  offered: Readonly<Record<string, readonly OptionView[]>>;
  /** What an etch step's 식각 대상 막 offers, by name (`etchTargetMaterials`). Every other step type has no such box. */
  targetMaterials?: readonly string[];
  /**
   * The ids this step may pick, per catalog, for a catalog another choice
   * narrows. Only the developer box has one today, and an absent key is a box
   * nothing narrows.
   *
   * The narrowing is given rather than computed here, because what narrows a
   * developer is the resist in force across the whole flow and this control
   * sees one step.
   */
  limitTo?: Readonly<Record<string, readonly number[]>>;
  /** The step's parameters, read for the one a catalog box qualifies. The same bag the pack below is drawn from. */
  params: Readonly<Record<string, unknown>>;
  /** The parameter keys something else decides, as FieldBoxes takes them, so a qualifier cannot be typed into here when the pack would lock it. */
  locked?: readonly string[];
  editable: boolean;
  busy: boolean;
  onPick: (catalogKey: CatalogKey, choice: Choice | undefined) => void;
  onSetParam: (key: string, value: unknown) => void;
}) {
  const { t, lang } = useLanguage();
  /* The boxes that go above every catalog box, which on a deposition is the
     question the gate asks, because the box it rules out cannot be read before
     it is answered, and on an etch is the hard bake, because 식각 레시피에
     종속되는 값이 아님 and being above the recipe is how the form says so. On an
     etch it is also the question the gate asks, and the two bakes it reveals are
     up here with it: 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데. The bag is
     what decides which of them are drawn, which is why this reader takes it. */
  const leading = fieldsAt(stepType, "aboveCatalogs", params);
  /* The boxes that go under every catalog box and above the stage card, which
     is 도포 레시피 아래 and 도포 단계 위쪽 at once. The coat's eight today and
     empty on the other ten, which the field table decides and this component
     cannot see. The bag is what decides which of the eight are drawn, because
     both of the coat's gates live in this pack. */
  const aboveStages = fieldsAt(stepType, "aboveStages", params);
  const catalogs = pickedCatalogsOf(stepType).filter((catalogKey) =>
    offersCatalog(stepType, catalogKey, params),
  );
  /* Which of the two names this step's recipe box gives its empty answer, read
     off the draft's own two bags so it follows the designer's typing rather than
     the last save. Null on every step type with no recipe box, which is what
     leaves every material box reading 선택 안 함.

     ASKED OF THE OPTION AND NOT OF THE BOX, which is the whole of the defect
     unit 149 measured on a cleaning step. The box answers `named` while it holds
     a recipe, so asking it left the empty option reading 선택 안 함 over a step
     full of written values; picking it
     dropped the name, and the option renamed itself to 직접입력 under the
     pointer, selected. The option's own question is what this step says once
     nothing is named, which is what `unnamedRecipeAnswerOf` answers, and that
     reading is a fixed point of picking it: the name it carries before the pick
     is the name it carries after. */
  const recipeChoiceCatalog =
    unnamedRecipeAnswerOf(stepType, chosen, params) === "own"
      ? recipeChoiceCatalogOf(stepType)
      : null;
  if (catalogs.length === 0 && leading.length === 0 && aboveStages.length === 0) return null;

  return (
    <>
      {leading.length === 0 ? null : (
        <FieldBoxes
          fields={leading}
          values={params}
          editable={editable}
          busy={busy}
          locked={locked}
          onSet={onSetParam}
        />
      )}
      {catalogs.length === 0 ? null : (
      <div className={FIELD_PACK}>
      {catalogs.map((catalogKey) => {
        const value = chosen[catalogKey];
        const onTheList = offered[catalogKey] ?? [];
        const allowed = limitTo?.[catalogKey];
        const choices =
          allowed === undefined ? onTheList : onTheList.filter((option) => allowed.includes(option.id));
        const stored = recorded[catalogKey];
        /* A step keeps naming what it named, so an id this box no longer offers
           is still what it reads. It is the one entry here that is not an
           offer: a select can only show a value it holds, and it is absent from
           every box whose step did not name it. A typed answer needs none of
           this, because nothing could have withdrawn it. */
        const keptId =
          value !== undefined && value.kind === "listed" && !choices.some((option) => option.id === value.optionId)
            ? value.optionId
            : undefined;
        /* Three reasons a kept value is not on offer, and they are different
           facts about the lab. It still exists and this step's other choices
           rule it out; the lab stopped offering it; or it resolves to nothing
           at all. Collapsing the first into either of the others would tell a
           designer their developer was withdrawn when the resist beside it is
           what moved. */
        const narrowedOut = onTheList.find((option) => option.id === keptId);
        const keptLabel =
          narrowedOut !== undefined
            ? `${labelFor(narrowedOut, lang)} · ${t(narrowedOutNote(catalogKey))}`
            : // The extra `stored.id === keptId` guard is this surface's own and
              // stays here: `stored` is the one material this picker was sent and
              // the kept id is the one the box holds, and a picker whose two
              // disagree is reading a row it was not given.
              (stored !== undefined && stored.kind === "listed" && stored.id === keptId
                ? retiredMaterialLabel(stored, lang, t)
                : null) ?? t("betaFlowMaterialMissing");

        const qualifier = qualifierOf(stepType, catalogKey);
        /* Both names, because an English reader reads `labelEn` and ChoiceField
           sorts on whichever one applies: annotating only the primary would
           leave the note off the English page and sort by a string nobody sees. */
        const named = choices.map((option) => {
          const note = optionNoteOf(catalogKey, option.details);
          if (note === null) return option;
          const said = t(note);
          return {
            ...option,
            label: `${option.label} · ${said}`,
            labelEn: option.labelEn === null ? null : `${option.labelEn} · ${said}`,
          };
        });

        return (
          <Fragment key={catalogKey}>
            <ChoiceField
              name={`material_${catalogKey}`}
              label={catalogLabelFor(stepType, catalogKey)}
              value={value}
              options={named}
              kept={keptId === undefined ? undefined : { id: keptId, label: keptLabel }}
              offersTyped={offersTypedChoice(catalogKey)}
              offersBlank={offersBlankChoice(catalogKey)}
              absentReads={catalogKey === recipeChoiceCatalog ? "betaRecipeChoiceOwn" : undefined}
              editable={editable}
              busy={busy}
              onChange={(next) => onPick(catalogKey, next)}
            />
            {qualifier === null ? null : qualifier.kind === "choice" ? (
              <TargetMaterialBox
                name={`param_${qualifier.key}`}
                label={qualifier.label}
                catalogKey={qualifier.catalog}
                value={readDraftChoice(params[qualifier.key])}
                materials={targetMaterials}
                films={offered[qualifier.catalog] ?? []}
                recorded={recordedInParams}
                editable={editable && !(locked ?? []).includes(qualifier.key)}
                busy={busy}
                onChange={(next) => onSetParam(qualifier.key, next)}
              />
            ) : (
              <FieldBox
                field={qualifier}
                value={params[qualifier.key]}
                writable={editable && !(locked ?? []).includes(qualifier.key)}
                busy={busy}
                onSet={onSetParam}
              />
            )}
          </Fragment>
        );
      })}
      </div>
      )}
      {aboveStages.length === 0 ? null : (
        <FieldBoxes
          fields={aboveStages}
          values={params}
          editable={editable}
          busy={busy}
          locked={locked}
          onSet={onSetParam}
        />
      )}
    </>
  );
}

/**
 * 식각 대상 막: the box a materials pick is drawn as, over the materials the etch
 * machines name rather than over a catalog. A film an older step names by its
 * catalog id stays readable, off the offered films or off what the page resolved
 * for a withdrawn one.
 *
 * A name typed under 기타 stays in the free box while it is being typed, even
 * where it passes over a material on the list: SiC is written through Si. The
 * words are what is remembered and not that the box is open, so a value that
 * came from elsewhere, a recipe's or a reload's, reads as the entry it names.
 * Compared trimmed, because a save trims them under the reader's hands.
 */
function TargetMaterialBox({
  name,
  label,
  catalogKey,
  value,
  materials,
  films,
  recorded,
  editable,
  busy,
  onChange,
}: {
  name: string;
  label: DictKey;
  catalogKey: CatalogKey;
  value: Choice | undefined;
  materials: readonly string[];
  films: readonly OptionView[];
  recorded: Readonly<Record<string, MaterialView>>;
  editable: boolean;
  busy: boolean;
  onChange: (next: Choice | undefined) => void;
}) {
  const { t, lang } = useLanguage();
  const [typing, setTyping] = useState<string | null>(null);
  const filmId = value?.kind === "listed" ? value.optionId : undefined;
  const film = films.find((option) => option.id === filmId);
  const filmLabel =
    film !== undefined
      ? labelFor(film, lang)
      : (retiredMaterialLabel(filmId === undefined ? undefined : recorded[String(filmId)], lang, t) ??
        t("betaFlowMaterialMissing"));
  const beingTyped = value?.kind === "typed" && value.text.trim() === typing?.trim();
  return (
    <ChoiceField
      name={name}
      label={label}
      value={beingTyped ? value : shownTarget(value, materials)}
      options={targetEntries(materials)}
      kept={filmId === undefined ? undefined : { id: filmId, label: filmLabel }}
      offersTyped={offersTypedChoice(catalogKey)}
      offersBlank={offersBlankChoice(catalogKey)}
      editable={editable}
      busy={busy}
      onChange={(next) => {
        setTyping(next?.kind === "typed" ? next.text : null);
        onChange(storedTarget(next, materials));
      }}
    />
  );
}
