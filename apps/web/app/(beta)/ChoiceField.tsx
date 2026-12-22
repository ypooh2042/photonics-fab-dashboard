"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  listedChoice,
  listedLikeTyped,
  typedChoice,
  MAX_TYPED_CHOICE,
  type Choice,
} from "@/lib/beta/choice";
import { factRun } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { labelFor } from "@/lib/beta/step-registry";
import type { DictKey } from "@/lib/i18n";

/**
 * One box that picks out of a published list, with 기타(직접입력) at the bottom
 * of it and a free box that appears when somebody chooses that.
 *
 * THE SIX RECIPE BOXES DO NOT OFFER IT, which `offersTyped` below is for and
 * which step-registry.ts's `offersTypedChoice` names. A material box asks which
 * bottle, and a free name is how a designer answers it for something the lab has
 * not published; a recipe box asks whose procedure this is, and 직접입력 answers
 * that with no name at all. `absentReads` below is how such a box says so, and
 * that predicate's own comment holds the argument and what it replaced.
 *
 * ONE CONTROL FOR EVERY SUCH BOX ON THE SURFACE, which is what the owner asked
 * for: 스텝 폼 전체를 가로지르므로 선택 컨트롤 한 종류를 만들어 공유하는 편이
 * 낫다. Eight catalogs across ten step types reach it through MaterialPicker,
 * and the metals of one deposition reach it per layer. A copy per form would
 * drift on the thing that is easiest to get wrong, which is what the two states
 * of the free box do to the stored value.
 *
 * IT HOLDS NO STATE OF ITS OWN, deliberately. Which of the three states the
 * reader is in is read off the value: absent is nobody has answered, a listed
 * choice is an entry, and a typed choice is the free box, open, holding
 * whatever has been typed so far including nothing. A local "the free box is
 * open" flag would be a fourth state living outside the value, and it would
 * survive a change of step, because this control is mounted once per catalog
 * and not once per step.
 *
 * A typed choice holding an empty string is therefore a legal form state and
 * not a legal stored one. lib/beta/choice.ts refuses it at the write boundary
 * and the form says so beside the box, the way an incomplete spin stage does.
 * What stays impossible, in the form state and in the row, is holding an id and
 * a typed name at once.
 *
 * NOT EVERY SELECT ON THIS SURFACE USES IT, and that is a judgement rather than
 * an omission. A box that picks a slot, a published condition, a layout or a
 * commissioning answer names a row or a code constant, so a typed string there
 * would be a value nothing exists for. The boxes here are the ones that pick
 * out of the lab's own vocabulary, which is the list the owner's complaint is
 * about.
 */

/** One entry a box may offer. The ids are plain numbers because this draws the view a page hands a client component. */
export interface ChoiceOption {
  readonly id: number;
  readonly label: string;
  readonly labelEn: string | null;
}

/** An entry a box still has to show although it is not on offer, with the reason already written into its label. */
export interface KeptChoice {
  readonly id: number;
  readonly label: string;
}

/** The select's value for the free box. A string, so it cannot collide with an id. */
const OTHER = "other";

export default function ChoiceField({
  name,
  label,
  indexedAs,
  value,
  options,
  kept,
  offersTyped = true,
  offersBlank = true,
  absentReads,
  editable,
  busy,
  onChange,
}: {
  /** The control's form name. The free box takes `<name>_typed`, so a driver can address both. */
  readonly name: string;
  readonly label: DictKey;
  /**
   * A number printed after the label, for a control that repeats down a list.
   *
   * The metals of one deposition are one box per layer, and two controls
   * answering to one accessible name is a form nothing can click or measure by
   * name. Absent everywhere a box appears once.
   */
  readonly indexedAs?: number;
  readonly value: Choice | undefined;
  readonly options: readonly ChoiceOption[];
  /**
   * The one entry this box shows that it does not offer, or undefined.
   *
   * A select can only show a value it holds, and a step keeps naming what it
   * named, so a choice the lab withdrew or another choice narrowed out has to
   * be an option here. The caller builds the label, because only it knows which
   * of the three reasons applies.
   */
  readonly kept?: KeptChoice;
  /**
   * Whether the list ends in 기타(직접입력). True unless the caller says
   * otherwise, because the owner's rule is that a box picking out of the lab's
   * vocabulary has it and the six recipe boxes are not that question.
   *
   * THE OFFER AND NOT THE VALUE. A box told not to offer it still draws the
   * free input for a value it is handed, because a stored answer has to read
   * wherever it came from; what it will not do is let somebody reach that state
   * from the select. step-registry.ts's `offersTypedChoice` is the one place
   * that says which catalog this is false for and why.
   */
  readonly offersTyped?: boolean;
  /**
   * Whether 선택 안 함 is an answer a reader may pick. True unless the caller
   * says otherwise, because an unanswered box is the ordinary state of a flow
   * being written.
   *
   * THE OFFER AND NOT THE VALUE, exactly as `offersTyped` above. A box told not
   * to offer the blank still shows it while that is what it holds, because a
   * step stored with nothing in this box has to read as nothing rather than as
   * somebody's choice; what it will not do is let the blank be reached from an
   * answer. So the option is drawn disabled while it is the value and is not
   * drawn at all once anything else is. step-registry.ts's `offersBlankChoice`
   * is the one place that says which catalog this is false for and why.
   */
  readonly offersBlank?: boolean;
  /**
   * What this box's empty answer is called, or undefined for 선택 안 함.
   *
   * ONE OPTION WITH TWO NAMES, AND NOT A SECOND OPTION. A recipe box holding no
   * recipe is one stored state, and what it means depends on whether the
   * designer has written the values that recipe would have filled: nobody has
   * answered, or they answered it themselves. 레시피가 있는 공정의 경우 ->
   * "선택 안 함" 이면 안됨 is the rule that needed those told apart, and
   * `unnamedRecipeAnswerOf` in lib/beta/recipe-ownership.ts is what tells them
   * apart.
   *
   * A settable 직접입력 beside 선택 안 함 was the other shape and is wrong here.
   * Both would store the same absence, so picking one while the box read the
   * other would leave the select showing an answer nobody chose. The owner's own
   * sentences reach this state by writing a value rather than by picking
   * anything: 단계를 입력하기 시작하면 자동으로 "직접입력"으로 바뀜.
   *
   * THAT PARAGRAPH IS NOW DRIVEN RATHER THAN ARGUED, because the rename this
   * name once produced looked like the second option's case. Built and driven on
   * a cleaning step holding a published recipe, both of its picks miss: clicking
   * 선택 안 함 over a named recipe leaves the box on 직접입력, which is a
   * different option from the one clicked, and clicking 직접입력 on a step with
   * nothing written leaves it on 선택 안 함, which is a pick that does not take.
   * Disabling whichever of the two the step cannot reach removes both, and what
   * is left pickable is then exactly this one option under both names, plus an
   * option a reader may not use and a dictionary key for it. The rename was
   * never this name having two readings. It was the reading being taken off the
   * box, which answers `named`, rather than off the option, which cannot.
   *
   * SO WHAT THIS KEY HAS TO BE IS WHAT THE PICK PRODUCES. Named off the state
   * the pick leads to, the name is a fixed point of picking it, and that is the
   * property the regression test pins.
   */
  readonly absentReads?: DictKey;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onChange: (next: Choice | undefined) => void;
}) {
  const { t, lang } = useLanguage();
  const boxId = useId();
  // Sorted by the name this reader sees, which the server's query cannot do: it
  // orders on the primary label, so an English reader would otherwise get their
  // options in Korean collation order and read them as unsorted.
  const sorted = [...options].sort((left, right) =>
    labelFor(left, lang).localeCompare(labelFor(right, lang), lang),
  );
  const typed = value !== undefined && value.kind === "typed" ? value.text : null;
  const selected = value === undefined ? "" : value.kind === "typed" ? OTHER : String(value.optionId);
  // The entry the lab published under the name somebody typed, if there is one.
  // lib/beta/choice.ts says why finding it changes nothing on its own.
  const nowListed = typed === null ? null : listedLikeTyped(typed, sorted);

  /* THE FREE BOX IS THE ONE LABEL ON THIS SURFACE THAT DRAWS TWO SENTENCES,
     and it also holds a button, so its label's text is the least like a name
     of any here. lib/beta/field-markup.ts says why neither sentence may be in it.

     THE BUTTON STAYS INSIDE THE LABEL AND THAT IS NOW A MEASURED DECISION.
     D308 read this shape and reported that pressing a button inside a label
     also activates the label, so focus would jump to the input. It does not.
     Measured 11-27 on a bare page with this exact structure: clicking the
     button fires the button's own click and nothing else, and
     `document.activeElement` is the button. Clicking the `<small>` beside it
     does move focus to the input, which is the label doing its job on
     non-interactive content. The HTML spec is why: a label's activation
     behaviour is not run for events targeted at an interactive content
     descendant.

     WHAT IS REAL IS THE NAME, AND IT IS WHY `offer` IS NOT OPTIONAL BELOW. A
     wrapping label names its control from its whole subtree, so on that same
     bare page Chrome's own accessibility tree gave the text box the name
     `직접 입력 목록에 올라왔습니다 목록의 것을 쓰기 · ZEP520A`: the sentence and
     the button's label, read out as the name of a text field. Here it cannot
     happen, because `offer` is drawn under exactly the condition the button is,
     so `fieldMarkup` always returns an `aria-label` whenever the button exists
     and the subtree stops being the name. The two conditions are one reading of
     `nowListed`, and they have to stay one. A render that draws this button
     without that sentence puts the button's text back into the box's name. */
  const typedCaption =
    indexedAs === undefined ? t("betaChoiceTypedLabel") : `${t("betaChoiceTypedLabel")} ${indexedAs}`;
  const typedBox = fieldMarkup({
    base: `${boxId}-typed`,
    caption: typedCaption,
    width: "name",
    drawn: {
      problem: typed !== null && typed.trim() === "",
      offer: nowListed !== null,
    },
  });

  /* Spelled once and read three times: the text the eye gets, the name the
     harness addresses this box by, and the name `fieldMarkup` would write if
     this box ever drew a sentence. */
  const caption = indexedAs === undefined ? t(label) : `${t(label)} ${indexedAs}`;
  const catalogBox = fieldMarkup({ base: boxId, caption, width: "catalog", drawn: {} });

  return (
    <>
      {/* `catalog` and not `code`, which is D22. Every option in this box comes
          out of `step_catalog_options`, so its text is whatever an admin typed
          and no pixel figure holds it; field-width.ts carries the measurement
          and what the member costs. It is the one box on the surface fed by
          that table: the gas beside this one is a free-text input the catalog
          form bounds at 80 characters, and every other `code` box offers a
          vocabulary this repository ships. */}
      <label className={catalogBox.className}>
        <span>{caption}</span>
        <select
          name={name}
          /* THE REASON THIS LINE USED TO GIVE WAS WRONG, AND THE LINE STAYS.
             It said a browser computes this box's name from the wrapping
             label's whole text content, options included, so a screen reader
             reads the option list as the box's name. Measured against Chrome's
             own accessibility tree, which is the tree assistive technology
             reads: the name is `레지스트`, sourced `relatedElement`, with or
             without this attribute. A label naming a control skips that
             control's own subtree, so the options were never in the name, and
             a box on this surface carrying no `aria-label` reads `레이어 1`
             in the same tree, correctly.

             Two bounds on that, both from a second reader. It is the control
             being named that is skipped and not embedded controls in general:
             a label holding two controls does fold the other one's value into
             the name, so this says nothing about such a label. And it is
             Chromium, which is the one engine this repository can measure.

             What does read the option list is the verification harness.
             `drive.mjs`'s `__fabName` joins an element's childNodes, so it
             reports this box as its caption followed by every option, and
             `drive press` and `drive reach` then cannot address it by what it
             is called: measured, `레이어 1/0` for a box whose caption is
             `레이어 1`, which is a name that looks right and reaches the wrong
             thing. An explicit name short-circuits that walk, which is why
             removing these would cost something, and A6's own claim about a
             screen reader is the half that was never true. The fix for every
             label-wrapped select without one belongs in `__fabName` and not
             here, where it would reach two of them and leave the rest. */
          aria-label={caption}
          {...catalogBox.control}
          disabled={!editable || busy}
          value={selected}
          onChange={(event) => {
            const picked = event.target.value;
            if (picked === "") return onChange(undefined);
            if (picked === OTHER) return onChange(typedChoice(""));
            return onChange(listedChoice(Number(picked)));
          }}
        >
          {/* Still the first option on a box that does not offer it, and not
              merely absent, because a select can only show a value it holds and
              a box holding nothing has to say so. Dropping it on sight would
              leave `value=""` matching no option, which renders as whatever the
              lab happens to list first and reads as a substrate somebody
              chose. */}
          {offersBlank || value === undefined ? (
            <option value="" disabled={!offersBlank}>
              {t(absentReads ?? "betaFlowMaterialNone")}
            </option>
          ) : null}
          {kept === undefined ? null : <option value={String(kept.id)}>{kept.label}</option>}
          {sorted.map((option) => (
            <option key={option.id} value={String(option.id)}>
              {labelFor(option, lang)}
            </option>
          ))}
          {/* Last, under everything the lab offers, because it is the answer for
              a reader who has already looked and not found theirs. Absent on a
              recipe box, which answers 직접입력 through the empty option above
              rather than by asking for a name. */}
          {offersTyped ? <option value={OTHER}>{t("betaChoiceOther")}</option> : null}
        </select>
      </label>

      {typed === null ? null : (
        <label className={typedBox.className}>
          <span>{typedCaption}</span>
          <input
            name={`${name}_typed`}
            type="text"
            maxLength={MAX_TYPED_CHOICE}
            placeholder={t("betaChoiceTypedPlaceholder")}
            disabled={!editable || busy}
            value={typed}
            onChange={(event) => onChange(typedChoice(event.target.value))}
            {...typedBox.control}
          />
          {typed.trim() === "" ? (
            <small id={typedBox.id.problem}>{t("betaChoiceTypedBlank")}</small>
          ) : null}
          {nowListed === null ? null : (
            <>
              <small id={typedBox.id.offer}>{t("betaChoiceNowListed")}</small>
              <button
                className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
                type="button"
                disabled={!editable || busy}
                onClick={() => onChange(listedChoice(nowListed.id))}
              >
                {/* THE NAME FOLLOWS THE TEXT HERE RATHER THAN BEING SPELLED
                    BESIDE IT, which is what makes this the one control on this
                    unit's list whose visible run is converted. The button
                    carries no `aria-label`, so its accessible name is this
                    subtree, and FACT_SEPARATOR's own docblock argues that a name
                    holding the visible text character for character is the
                    guarantee (WCAG 2.5.3) rather than a second decision. Spelling
                    the mark two ways would be the two drifting apart. Measured:
                    the harness reaches the control either way, because
                    `playwright-core`'s `normalizeWhiteSpace` folds `\s+` and
                    JavaScript's `\s` includes U+00A0. */}
                {factRun([t("betaChoiceUseListed"), labelFor(nowListed, lang)])}
              </button>
            </>
          )}
        </label>
      )}
    </>
  );
}
