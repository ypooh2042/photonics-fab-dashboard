"use client";

import { Fragment, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import {
  optionNoteOf,
  recipeStagesIncomplete,
} from "@/lib/beta/catalog-details";
import type { Choice } from "@/lib/beta/choice";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { labelled, stageCardOf, stageFacts } from "@/lib/beta/flow-fields";
import { ADDED_BY_PLUS, STAGE_NOTICE } from "@/lib/beta/list-notice";
import { retiredMaterialLabel, type MaterialView } from "@/lib/beta/material-view";
import { readStageMaterials } from "@/lib/beta/step-debt";
import {
  MAX_LIST_ENTRIES,
  catalogLabelFor,
  labelFor,
  offersTypedChoice,
  stageMaterialsOf,
  stageVariantKeyOf,
  stepTypeOfRecipe,
  type CatalogDetails,
  type CatalogKey,
  type CatalogOption,
} from "@/lib/beta/step-registry";
import AddButton from "./AddButton";
import ChoiceField, { type ChoiceOption } from "./ChoiceField";
import FieldBoxes, { withParam } from "./FieldBoxes";
import ListNoticeLine from "./ListNotice";
import DismissDialog from "./DismissDialog";
import RenameButton from "./RenameButton";
import SpinCurveFigures from "./SpinCurveFigures";

/**
 * The stages of one recipe, in order, each naming its own material and
 * carrying its own figures.
 *
 * ONE CONTROL FOR FOUR PROCESS TYPES AND FOR BOTH SCREENS, which is the whole
 * decision. A clean, a coat, a deposition and a polish are each a sequence of
 * stages over the lab's own vocabulary, and the manager publishing a recipe and
 * the designer editing a step are editing the same list. Written per type and
 * per screen that is eight editors, differing only in which catalogs a stage
 * names and which boxes it draws, and both of those are a table.
 *
 * So this knows nothing about cleaning and nothing about coating. It is handed a
 * recipe catalog, asks the registry which catalogs a stage of that recipe's step
 * type names, asks the field table which boxes each stage draws, and renders a
 * row per stage. The two tables are step-registry.ts's `recipe` member and
 * flow-fields.ts's STAGE_CARDS.
 *
 * THE BOXES ARE ASKED PER STAGE AND NOT PER CARD, which is what a coat needs:
 * 기타 보호제가 아닌 레지스트는 목표 두께도 설정이 가능함, so the stage that
 * names an adhesion prime draws one box fewer than the stage beside it that
 * names a resist. The answer is a column on the row the stage names and neither
 * table reads a row, so this layer asks for it; `detailsByOption` is where the
 * rows arrive and D324 is why they arrive rather than being resolved here.
 *
 * ITS MATERIAL BOXES ARE THE SHARED ChoiceField AND ITS FIGURES THE SHARED
 * FieldBoxes, so 기타(직접입력) and its free box arrive here for nothing and a
 * number means what it means everywhere else on the surface. The three list
 * controls written before this each drew their own inputs, which is most of
 * what made them three controls.
 *
 * A STAGE'S KEYS ARE ITS CATALOG KEYS AND ITS FIELD KEYS, with no mapping table
 * anywhere. That is what lets a recipe's published stage be spread onto a
 * step's stage, and a solution's published figures be spread onto the stage that
 * names it.
 *
 * A STAGE IS A LINE OR A ROW OF BOXES, AND THE CARD SAYS WHICH. `이거 수정
 * 페이지에서 보이는 단계는 그냥 줄글로만 써주고 … 수정 버튼(펜 아이콘)을
 * 클릭했을 때 팝업이 뜨면서 파라미터 수정이 되는 형태가 좋아보임.` Said of three
 * of the four process types, so it is a column on STAGE_CARDS rather than a
 * second control or a prop the screen passes, which `StageCard.presents` is
 * where the reasoning is written down. The boxes themselves are the same boxes
 * either way: what moves is whether they are on the card or in the dialog, and
 * both renderings call one function to draw them, so the two cannot come to
 * differ.
 *
 * ON THE LINE FORM A CARD IS NEVER EMPTY. `기본적으로 처음 생성했을 때 스텝 1개는
 * 빈 칸으로 생성되어 있으면 좋겠음.` Handed no stage it shows one holding
 * nothing, which is also what the write schemas say a recipe is: every stage
 * list on this surface is `.min(1)`, so zero was never a state a save could
 * accept. The stage is not written anywhere until somebody types in it, so a
 * step nobody has opened still stores no `stages` key and the pane says nothing
 * about it.
 *
 * NO COMMA IN ANY NAME IT WRITES. The spin stage card is headed
 * `스핀 단계, 한 번 도포`, so its add button is unreachable by every drive verb
 * in the verification harness, which split a run of controls on commas:
 * measured, the press waited out its full thirty seconds. Every name here is
 * separated with ` · ` or a space.
 *
 * THE POPUP DRAWS THE PICTURES ITS STAGE'S MATERIALS CARRY, beside the boxes.
 * `그 스핀 커브를 공정 플로우 편집에서 스텝 편집할 때 볼 수 있도록 해줄 수 없나?
 * 그래야 RPM 정할때 편할 것 같아서.` Asked of the picked options and not of the
 * card, so this still names no process type: a resist is the only entry that
 * carries a picture, which is what puts the figure on the coat card alone. In
 * place rather than behind a link, because a popup over this one would cover the
 * RPM box the curve is being read for.
 */

/** One stage as the form holds it: a bag of named values, half typed as often as not. */
export type RecipeStage = Readonly<Record<string, unknown>>;

/**
 * One option a stage's box may offer, with what the manager wrote on it, which
 * is where a stage's starting figures come from, and the pictures it carries,
 * which the stage's popup draws while that option is picked.
 */
export interface StageOption extends ChoiceOption, Pick<CatalogOption, "spinCurve" | "imageFileId"> {
  readonly details: Readonly<Record<string, unknown>>;
}

/** The one shape this module reads out of a stage, so nothing here casts a stored bag to a union it has not checked. */
function choiceIn(stage: RecipeStage, key: string): Choice | undefined {
  const held = stage[key] as { kind?: unknown } | undefined;
  if (held?.kind === "listed" || held?.kind === "typed") return held as Choice;
  return undefined;
}

export default function RecipeStagesField({
  recipeCatalog,
  variant,
  stages,
  offered,
  detailsByOption,
  recorded,
  editable,
  busy,
  onChange,
}: {
  /** Which recipe these are the stages of, which is the one thing this control is told. */
  readonly recipeCatalog: CatalogKey;
  /**
   * Which set of boxes a stage draws, for a recipe whose own fields decide.
   *
   * Null is "nobody has said yet", and the card then draws whatever the field
   * table answers for that, which has to be something honest rather than a
   * guess at one of the answers. A deposition recipe names a method; the other
   * three ignore this.
   */
  readonly variant: string | null;
  readonly stages: readonly RecipeStage[];
  /** What the lab offers right now, per catalog key, which is what a stage's boxes may be set to. */
  readonly offered: Readonly<Record<string, readonly StageOption[]>>;
  /**
   * What the catalog published about every entry this card may have to read,
   * keyed by the entry's own id.
   *
   * THE SOURCE AND NOT THE ANSWER, which is the whole of this prop. Which boxes
   * a stage draws turns on what that stage is made of, and this card used to
   * resolve the stage's material through `offered` above. An entry the lab has
   * withdrawn is not on that list, so a stage naming a withdrawn 기타 보호제
   * read as an entry with no class, which `resistClassOf` reads as a resist, and
   * the card drew a 목표 두께 that the judge owed nobody. Measured on the chip
   * page before D324: seven controls in the dialog over such a stage against six
   * over a stage naming a LISTED protectant, with the rail owing both nothing.
   *
   * Separate from `offered` because the two answer different questions and every
   * caller can tell them apart. `offered` is what a box may be SET to; this is
   * what the card can READ about what a box already holds, which includes rows
   * nobody may pick any more. Both pages that draw this card now hand over the
   * withdrawn rows their own records name: the chip page resolves every row its
   * flow names and the admin catalog every row its recipes name, which D341 is
   * the second half of. An id in neither source names no catalog row at all.
   *
   * A Map rather than a record, because an option id is a number and because
   * this is the same value `owedBoxesOf` takes, built once per screen and read
   * by the card and the judge together.
   */
  readonly detailsByOption: ReadonlyMap<number, CatalogDetails>;
  /**
   * What each option these stages already name is called, keyed by option id as
   * a string, blind to retirement.
   *
   * A stage keeps naming what it named, so a solution the lab withdrew has to
   * stay showable in its own box. The page resolves it, because only the server
   * can read a row the offered list no longer carries, and both pages that draw
   * this card do: the admin catalog used to pass the empty record and its box
   * then said 이름을 찾을 수 없음 about a row that page itself holds, which is
   * D341's other half.
   */
  readonly recorded: Readonly<Record<string, MaterialView>>;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onChange: (stages: readonly RecipeStage[]) => void;
}) {
  const { t, lang } = useLanguage();
  /**
   * Which stage's boxes are open, by position, or none.
   *
   * A POSITION AND NOT THE STAGE ITSELF, because a stage is a bag of values with
   * nothing to identify it by: two stages of one clean may hold the same
   * solution at the same temperature, and the list is reordered by nothing but
   * an add and a remove. It is also what the pen, the dialog's heading and the
   * boxes' own accessible names already count by.
   */
  const [opened, setOpened] = useState<number | null>(null);
  const stepType = stepTypeOfRecipe(recipeCatalog);
  const card = stepType === null ? null : stageCardOf(stepType);
  /* A catalog that is nobody's recipe draws nothing, which is the honest answer
     for a caller that asked the wrong question rather than a card with no
     boxes in it. The registry and the field table are held against each other
     by flow-fields.test.ts, so this is unreachable through either page. */
  if (stepType === null || card === null) return null;

  const materials = stageMaterialsOf(stepType);
  const writable = editable && !busy;
  /**
   * The stages on the card, which on the line form is never none.
   *
   * THE FLOOR IS HERE AND NOT AT EITHER CREATION SITE, which is the decision.
   * The owner asked for a stage to be there when a step is made, and a step is
   * made in two places on two screens while the card is drawn in one; put at
   * each creation site this would also have to be written into a stored
   * parameter, and an empty stage is exactly what the write schemas refuse, so
   * the step would be created already unsaveable. Rendered instead, it is the
   * one card that can never show zero stages, which is what `.min(1)` says a
   * recipe is, and nothing is stored until somebody types.
   */
  const held: readonly RecipeStage[] =
    card.presents === "lines" && stages.length === 0 ? [{}] : stages;
  /**
   * Which stage the dialog is holding, read back against the list rather than
   * taken from the state.
   *
   * A stage removed, or a recipe picked that seeds a shorter sequence, can leave
   * the remembered position past the end of the list, and this is where that
   * stops being a stage. One value for both the element's open state and its
   * contents, so the dialog cannot be open over nothing.
   */
  const openAt = opened !== null && held[opened] !== undefined ? opened : null;
  /**
   * Whether this card's boxes are decided by an answer nobody has given.
   *
   * ASKED OF THE REGISTRY RATHER THAN OF THE BOX LIST, because "this card draws
   * no figure box" and "nobody has said which machine ran it" are different
   * facts and only the second has a sentence. A card whose step type names no
   * variant key answers false however few boxes it draws, so the three process
   * types that ignore `variant` never render this.
   */
  const variantMissing =
    stageVariantKeyOf(stepType) !== null && variant === null;

  /**
   * What each of one stage's materials carries, keyed by catalog key, for the
   * card to decide that stage's boxes with.
   *
   * THE JUDGE'S OWN READER AND NOT A SECOND ONE, which is D324. This used to
   * walk the offered lists itself, and `owedBoxesOf` resolved the same ids
   * against a map the page had built, so the card and the count could and did
   * disagree about what one stage was made of. One reader over one map is what
   * stops that, and `readStageMaterials` is where the rule lives.
   *
   * A key is absent for every form of "nothing to read": no material picked, a
   * name the designer typed, and an id naming no row this screen can see. The
   * card takes all of them as the unresolved case and draws the full set of
   * boxes, which is the non-destructive direction and is where it parts company
   * with the judge: a box nobody can classify is still a box somebody may want
   * to fill, and it is not a box anyone can be accused of having left empty.
   * resistClassOf says why an entry with no class is read the same way.
   *
   * A const for `boxesIn`'s reason, which is that a function declaration hoists
   * above the guard that proved this card has a step type, so tsc will not
   * narrow it inside one.
   */
  const detailsIn = (
    stage: RecipeStage,
  ): Readonly<Record<string, CatalogDetails>> =>
    readStageMaterials(stepType, stage, detailsByOption).details;

  /**
   * The boxes one stage draws, which is the field table's answer for what that
   * stage is made of.
   *
   * A const rather than a `function`, unlike every other helper in this
   * component, and that is forced: a function declaration hoists above the
   * guard that proved `card` is not null, so tsc will not narrow it inside one.
   */
  const boxesIn = (stage: RecipeStage) =>
    card.stageFields(variant, detailsIn(stage));

  /**
   * One option as its box names it: the entry's name, and what the catalog says
   * about it.
   *
   * 이 레지스트를 레지스트 도포 스텝에서 선택했을 때 타입이 무엇인지 공정 설계자가
   * 알 수 있도록 명시해주는게 필요함. A positive and a negative resist take one
   * layout to opposite chips and the select was a list of bare names.
   * catalog-details.ts's optionNoteOf decides what a catalog says and answers
   * nothing for the ones that say nothing, so this is one line for every box
   * rather than a resist case here.
   *
   * BOTH NAMES, because an English reader reads `labelEn` and sorting is done on
   * whichever one applies; annotating only the primary would leave the note off
   * the English page and sort the list by a string nobody sees.
   */
  function named(catalogKey: CatalogKey, option: StageOption): StageOption {
    const note = optionNoteOf(catalogKey, option.details);
    if (note === null) return option;
    const said = t(note);
    return {
      ...option,
      label: `${option.label} · ${said}`,
      labelEn: option.labelEn === null ? null : `${option.labelEn} · ${said}`,
    };
  }

  /**
   * THE WHOLE STAGE AND NOT A PATCH, which is what lets a box be emptied.
   *
   * `withParam` takes a key off the object when the value goes away, and a
   * merge of its result back over the stage would put the key straight back.
   * Measured against the rule withParam exists for: an empty box is the absence
   * of the value, so a designer who clears a temperature has to be able to
   * clear it and a solution set back to 선택 안 함 has to leave no answer
   * behind.
   *
   * OVER `held` AND NOT OVER `stages`, which the floor forces. The one stage a
   * fresh card shows is not in the stored list, so a map over that list would
   * answer the empty list back and the designer's first keystroke would land
   * nowhere.
   */
  function replaceStage(index: number, next: RecipeStage) {
    onChange(held.map((stage, at) => (at === index ? next : stage)));
  }

  /**
   * One pick, which fills nothing in beside itself.
   *
   * A MATERIAL CARRIES NO FIGURES ANY MORE, which is what took the seed out of
   * here. 세정 약품에 기본 온도, 기본 세정 시간을 지정할 필요는 없어보임. 이거는
   * 완전히 레시피 쪽에 위임하자: a bottle's own time and temperature were the one
   * thing any catalog copied onto a stage, and now how hot and how long is said
   * once, in the recipe's own stage, by whoever writes that stage.
   *
   * ONE onChange CALL AND NOT TWO, because each would compute its next state
   * from the same `stages` this render closed over and the last would land
   * alone. StepDetail's own pick says the same thing one level up.
   */
  function pick(
    index: number,
    catalogKey: CatalogKey,
    choice: Choice | undefined,
  ) {
    const picked: RecipeStage = withParam<unknown>(
      held[index],
      catalogKey,
      choice,
    );
    /**
     * A FIGURE WHOSE BOX THE NEW MATERIAL DOES NOT DRAW GOES WITH IT, which is
     * the half of this that is not a render.
     *
     * A designer who types 300 nm against a resist and then switches that stage
     * to an adhesion prime would otherwise leave the 300 on the row with no box
     * to clear it: an invisible value that still saves, which is the one thing
     * withParam exists to prevent. Written as the difference between what the
     * stage drew and what it draws, so it covers whatever decides a box rather
     * than naming the one field that does today.
     */
    const was = boxesIn(held[index]);
    const now = boxesIn(picked);
    const gone = was.filter((box) => !now.some((kept) => kept.key === box.key));
    replaceStage(
      index,
      gone.reduce<RecipeStage>(
        (stage, box) => withParam<unknown>(stage, box.key, undefined),
        picked,
      ),
    );
  }

  /**
   * What one of a stage's materials is called, for the line that reads rather
   * than the box that picks.
   *
   * Null for every honest form of "nobody has answered this": no pick, and 기타
   * with nothing typed into it yet, which is a state the form may hold and a row
   * may not. The line leaves those out rather than printing a caption with
   * nothing after it, and `betaRecipeStageIncomplete` under the card is what
   * says a stage is still missing a material.
   *
   * A withdrawn entry still has to read, which is why `recorded` is consulted
   * before anything is given up on: a stage keeps naming what it named. Not
   * `keptFor`'s string, which carries 더 이상 제공되지 않음 because a box
   * offering a name it cannot offer has to say so; a line is a reading of what
   * the step records and the retirement is a fact about the catalog.
   */
  function nameOf(
    catalogKey: CatalogKey,
    choice: Choice | undefined,
  ): string | null {
    if (choice === undefined) return null;
    if (choice.kind === "typed")
      return choice.text.trim() === "" ? null : choice.text;
    const option = (offered[catalogKey] ?? []).find(
      (entry) => entry.id === choice.optionId,
    );
    if (option !== undefined) return labelFor(option, lang);
    const stored = recorded[String(choice.optionId)];
    return stored !== undefined &&
      stored.kind === "listed" &&
      stored.label !== null
      ? labelFor({ label: stored.label, labelEn: stored.labelEn }, lang)
      : t("betaFlowMaterialMissing");
  }

  /**
   * One stage as the lines the owner asked for: `Piranha (SPM) · 온도 90 °C ·
   * 세정 시간 15 분` and, under it, `구성비율 H2SO4 (98%) : H2O2 (30%) = 3 : 1`.
   *
   * The materials first and then the figures, which is the order the boxes
   * behind the pen are in and the order the detail pane puts a whole step in:
   * what it is made of, then what the numbers are a recipe for. `labelled`
   * spells both halves, so a material's caption and a figure's are one grammar,
   * and `bareMaterials` is the one card that prints its names without one.
   *
   * A FIGURE WHOSE VALUE IS A SENTENCE TAKES THE BOTTOM LINE, and only once it
   * holds one: `만약 구성비율이 들어올 경우엔 줄바꿈해서 맨 아랫줄에 써주는게
   * 좋을듯.` Read off the box's kind and not off a list of keys, because
   * `phrase` is already this surface's word for a value that is words and takes
   * a line's width, and a clean's mixing ratio is the only one any stage draws.
   * An empty one contributes no fact at all, so a stage without it is one line
   * with nothing standing in for it.
   *
   * The sentence for a stage holding nothing is said here rather than left as an
   * empty line, because a number and a pen with blank space between them reads
   * as the page having failed.
   *
   * A const for `boxesIn`'s reason: a function declaration hoists above the
   * guard that proved this card has a step type, so tsc will not narrow it
   * inside one.
   */
  const linesOf = (stage: RecipeStage): readonly string[] => {
    const boxes = boxesIn(stage);
    const said = [
      ...materials.flatMap((catalogKey) => {
        const name = nameOf(catalogKey, choiceIn(stage, catalogKey));
        if (name === null) return [];
        return [
          card.bareMaterials === true
            ? name
            : labelled(t(catalogLabelFor(stepType, catalogKey)), name),
        ];
      }),
      ...stageFacts(
        boxes.filter((box) => box.kind !== "phrase"),
        stage,
        t,
      ),
    ].join(FACT_SEPARATOR);
    const alone = stageFacts(
      boxes.filter((box) => box.kind === "phrase"),
      stage,
      t,
    );
    if (said === "")
      return alone.length === 0 ? [t("betaRecipeStageBlank")] : alone;
    return [said, ...alone];
  };

  /** What one stage is called wherever it is named rather than drawn: the card's own heading and its number. */
  const stageName = (index: number) => `${t(card.heading)} ${index + 1}`;

  /**
   * One stage's controls, which are the same controls whichever form the card
   * takes.
   *
   * A const for `boxesIn`'s reason, which is that a function declaration hoists
   * above the guard that proved `card` is not null.
   */
  const stageControls = (stage: RecipeStage, index: number) => (
    <>
      {/* What the stage is made of, then what its figures are a recipe for,
          which is the order the detail pane puts a whole step in. */}
      {materials.map((catalogKey) => (
        <ChoiceField
          key={catalogKey}
          /* The catalog key and the stage number, because a polish stage
             names two materials and eight stages name the same catalog
             eight times, and two controls answering to one accessible name
             is a form nothing can drive by name. */
          name={`${catalogKey}${index + 1}`}
          label={catalogLabelFor(stepType, catalogKey)}
          indexedAs={index + 1}
          value={choiceIn(stage, catalogKey)}
          options={(offered[catalogKey] ?? []).map((option) =>
            named(catalogKey, option),
          )}
          kept={keptFor(catalogKey, choiceIn(stage, catalogKey))}
          /* Asked per catalog rather than assumed, so the one rule about which
             boxes offer 기타(직접입력) holds wherever a catalog box is drawn.
             Every catalog a stage names answers yes today. */
          offersTyped={offersTypedChoice(catalogKey)}
          editable={editable}
          busy={busy}
          onChange={(choice) => pick(index, catalogKey, choice)}
        />
      ))}
      <FieldBoxes
        fields={boxesIn(stage)}
        values={stage}
        indexedAs={index + 1}
        editable={editable}
        busy={busy}
        onSet={(key, value) =>
          replaceStage(index, withParam<unknown>(stage, key, value))
        }
      />
    </>
  );

  /**
   * The offered entries one stage names that carry a picture, in the order the
   * stage names its materials.
   *
   * Off `offered` alone, so a stage naming an entry the lab has withdrawn draws
   * no picture: `recorded` and `detailsByOption` carry its name and its fields
   * and neither carries its pictures. A const for `boxesIn`'s reason.
   */
  const picturedIn = (stage: RecipeStage): readonly StageOption[] =>
    materials.flatMap((catalogKey) => {
      const choice = choiceIn(stage, catalogKey);
      if (choice?.kind !== "listed") return [];
      const option = (offered[catalogKey] ?? []).find((entry) => entry.id === choice.optionId);
      return option !== undefined && (option.imageFileId !== null || option.spinCurve !== null) ? [option] : [];
    });

  /** The popup's body: the stage's boxes, and beside them, only when there is one, what its materials look like. */
  const stageDialogBody = (stage: RecipeStage, index: number) => {
    const pictured = picturedIn(stage);
    return (
      <div className="recipe-stage-dialog">
        <div className="recipe-stage">{stageControls(stage, index)}</div>
        {pictured.length === 0 ? null : (
          <div className="recipe-stage-figures">
            {pictured.map((option) => (
              <SpinCurveFigures
                key={option.id}
                name={labelFor(option, lang)}
                imageFileId={option.imageFileId}
                spinCurve={option.spinCurve}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  /** The one control that is on the card in both forms, because a stage is removed from the list and not from inside itself. */
  const removeStage = (index: number) => (
    <button
      type="button"
      className="icon-btn"
      aria-label={`${t("betaRecipeRemoveStage")} ${index + 1}`}
      aria-disabled={!writable}
      onClick={() => {
        if (!writable) return;
        onChange(held.filter((_, at) => at !== index));
      }}
    >
      {"×"}
    </button>
  );

  /** The one entry a stage's box shows that the lab does not offer, with the reason already in its label. */
  function keptFor(catalogKey: CatalogKey, choice: Choice | undefined) {
    if (choice === undefined || choice.kind !== "listed") return undefined;
    if (
      (offered[catalogKey] ?? []).some(
        (option) => option.id === choice.optionId,
      )
    )
      return undefined;
    const label =
      retiredMaterialLabel(recorded[String(choice.optionId)], lang, t) ?? t("betaFlowMaterialMissing");
    return { id: choice.optionId, label };
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t(card.heading)}</span>
        <span className="step-sum">
          {countPhrase(held.length, "betaRecipeStageWord", lang)}
        </span>
      </div>

      {held.map((stage, index) =>
        card.presents === "lines" ? (
          <div className="recipe-stage-line" key={index}>
            <span className="stage-index">{index + 1}</span>
            <p className="recipe-stage-said">
              {linesOf(stage).map((line, at) => (
                <Fragment key={at}>
                  {at === 0 ? null : <br />}
                  {line}
                </Fragment>
              ))}
            </p>
            {/* The pen's name is the card's heading, the stage's number and the
                action, which is RenameButton's own `subject · action`. The glyph
                carries no text, so without the number three pens on one card
                would be three controls answering to 단계 수정 and the harness's
                drive verbs could press none of them by name. */}
            {editable ? (
              <RenameButton
                subject={stageName(index)}
                action="betaRecipeEditStage"
                opensDialog
                onPress={() => setOpened(index)}
              />
            ) : null}
            {removeStage(index)}
          </div>
        ) : (
          <div className="recipe-stage" key={index}>
            <span className="stage-index">{index + 1}</span>
            {stageControls(stage, index)}
            {removeStage(index)}
          </div>
        ),
      )}

      {/* ONE ELEMENT FOR THE CARD AND NOT ONE PER STAGE. Eight shut dialogs are
          eight elements the reader cannot see and the card does not need: the
          top layer holds one thing at a time, and which stage is in it is
          already a single piece of state. The index is read back against the
          list, so a stage removed while nothing is open cannot leave this
          pointing past the end. */}
      {card.presents === "lines" ? (
        <DismissDialog
          open={openAt !== null}
          heading={openAt === null ? t(card.heading) : stageName(openAt)}
          onClose={() => setOpened(null)}
        >
          {openAt === null ? null : stageDialogBody(held[openAt], openAt)}
        </DismissDialog>
      ) : null}

      {editable ? (
        <div className="record-actions">
          {/* Capped at the figure the schema refuses past, which every list on
              this surface does: a button offering a ninth would be answered
              with a refusal that could only say the values are wrong. */}
          <AddButton
            subject={t(card.heading)}
            action="betaRecipeAddStage"
            disabled={busy || held.length >= MAX_LIST_ENTRIES}
            onPress={() => onChange([...held, ADDED_BY_PLUS.stage])}
          />
        </div>
      ) : null}

      {/* ASKED OF `stages` AND NOT OF `held`, which is the floor's one visible
          consequence and has to be this way round. The stage a fresh card shows
          holds no material by construction, so asking the shown list would open
          every new step with a refusal against work nobody has started. The
          line itself says the stage is empty, in the reader's own language. */}
      <ListNoticeLine
        notice={recipeStagesIncomplete(stages, materials) ? STAGE_NOTICE : null}
      />
      {/* A reading rather than a refusal, which is why it is a `step-sum` beside
          the card's own note and not the error above it. Every figure a stage
          holds is optional and the method itself is optional, so nothing here
          is unsaveable; what is missing is the fact that decides which boxes
          exist, and a card drawing a metal box and nothing else otherwise reads
          as the feature being broken. Said whatever the stage count is,
          including on an empty card, because the manager opening a fresh recipe
          is owed the order to work in. */}
      {variantMissing ? (
        <p className="step-sum">{t("betaRecipeVariantUnset")}</p>
      ) : null}
      {card.note === null ? null : <p className="step-sum">{t(card.note)}</p>}
    </div>
  );
}
