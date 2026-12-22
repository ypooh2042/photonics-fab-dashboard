"use client";

import { Fragment, useId, type ReactNode } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { drawnByCaller, widthOf, type RenderField } from "@/lib/beta/flow-fields";

/**
 * A box per field of a field table, which is every typed value on this surface.
 *
 * Three tables feed it. lib/beta/flow-fields.ts says what a step of each kind
 * records, lib/beta/measured-fields.ts what it measures once run, and
 * lib/beta/catalog-details.ts what an entry in each catalog carries. They are different domains and the controls are the same controls,
 * so this is here rather than inside either caller: a second way to type a
 * number is how two screens come to disagree about what a number is.
 *
 * The spin stages of a coat, the metals of a deposition, an etch recipe's gases
 * and its selectivities, and a process recipe's stages are deliberately not
 * here. Each is a list rather than a value and has its own card, so each caller
 * places it where it belongs on its own screen. A recipe's own resist and
 * developer are not here either, for a reason of their own: a `choice` box
 * offers the lab's rows and this component is handed none. They are all skipped
 * by asking the field table who draws a kind rather than by a second list of
 * kinds written here.
 *
 * THE SKIP USED TO BE A NULL WIDTH AND IS NOW ITS OWN QUESTION. The two said
 * the same thing for thirty fields and then a checkbox arrived, which has no
 * width worth naming and is still a box this draws. flow-fields.ts's KIND_SHAPE
 * is a union on that question now, so a kind this table does not draw carries no
 * width at all and neither fact is a second list.
 */

/**
 * An empty box is the absence of the value rather than a zero. A flow is laid
 * out before it is costed and a name goes on the catalog before the lab has
 * measured it, so "nobody has said yet" has to be representable, and a key
 * carrying undefined would be a second spelling of it.
 */
export function withParam<T>(
  params: Readonly<Record<string, T>>,
  key: string,
  value: T | undefined,
): Record<string, T> {
  const next = { ...params };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

/**
 * What a number box's text means, which is a decision and not a helper: an
 * empty box is the absence of the value and anything unreadable is the same
 * answer. Exported because a control that draws its own boxes has to give the
 * same one, which is what the two list controls on the catalog's own form do.
 */
export function numberFrom(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

function textValue(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

/**
 * One field's box, so a caller that draws a single box draws this one.
 *
 * Exported for the row that holds a catalog's box beside the parameter that
 * qualifies it, which is MaterialPicker. A develop time next to the developer
 * is still a number typed the way every other number on this surface is typed,
 * and a second control for it is how two boxes for one kind of value come to
 * disagree about what an empty box means.
 */
export function FieldBox({
  field,
  value,
  indexedAs,
  writable,
  busy,
  measuredAgainst,
  onSet,
}: {
  field: RenderField;
  value: unknown;
  /**
   * A number put after this box's name and its label, for a run of boxes that
   * repeats down a list.
   *
   * One recipe stage is one of those runs and a card holds up to eight, so
   * without it all eight stages would answer to `세정 시간 (분)` and to the form
   * name `durationMin`, which is a form nothing can click or measure by name.
   * ChoiceField's own `indexedAs` is the same parameter for the same reason.
   * Absent everywhere a run appears once, and the field's key is unindexed
   * either way: it is the caller's own bag that is being written.
   */
  indexedAs?: number;
  /** Whether this one box takes typing, which is the caller's `editable` already narrowed by whatever locks the field. */
  writable: boolean;
  busy: boolean;
  /**
   * The planned figure, for a box that records what was measured against it.
   *
   * It goes in as the placeholder and not as the value: an untouched measured
   * box means nobody measured, and copying the plan in would make it read
   * `same as planned`. The box's name and accessible name get the measured
   * word, so it never answers to the planned box's name on the same pane.
   */
  measuredAgainst?: { readonly planned: unknown; readonly word: string };
  onSet: (key: string, value: unknown) => void;
}) {
  const { t } = useLanguage();
  const boxId = useId();
  const indexed = indexedAs === undefined ? field.key : `${field.key}${indexedAs}`;
  const name = measuredAgainst === undefined ? indexed : `${indexed}Measured`;
  const plain = indexedAs === undefined ? t(field.label) : `${t(field.label)} ${indexedAs}`;
  const label = measuredAgainst === undefined ? plain : `${plain} · ${measuredAgainst.word}`;

  /* A hint goes inside the `<label>`, because `.beta-root .field > small` is the
     rule that sizes and mutes it and that rule takes a direct child. Which is
     why a hinted control carries its name explicitly: lib/beta/field-markup.ts
     holds that decision and the measurement behind it, and every label on this
     surface that draws a sentence reaches it.

     ONE CALL FOR ALL FIVE BRANCHES, which is what D310 bought here. The width
     used to be asked for again at each `<label>` below out of a second module,
     so the five arms each spelled a width and only one of them spelled a name.
     Spread rather than written per branch, so a hint added to any kind renders
     and names its control the same way. The `pick` and `flag` branches already
     carry the same `aria-label` for their own reason and this restates it. */
  const width = widthOf(field.kind);
  /* A kind the field table does not draw renders nothing here, and D331 is why
     this line exists rather than why it is a filter. `fieldMarkup` no longer
     takes an absent width, so the compiler asks what this does with the one
     answer `widthOf` still gives that is not a width, and the honest answer is
     the one `FieldBoxes` below already acts on: the caller draws this. What it
     replaces is the last branch of this function, which would have handed such a
     kind a `type="number"` input for a list of cards. Nothing reaches it today:
     `FieldBoxes` filters on the same question, and `flow-field-places.test.ts`
     fails the build if a `drawnByCaller` kind is ever declared outside `pack`,
     which is the only place that filter runs. */
  if (width === null) return null;
  const box = fieldMarkup({
    base: boxId,
    caption: label,
    width,
    drawn: { hint: field.hint !== undefined },
  });
  const hint =
    field.hint === undefined ? null : <small id={box.id.hint}>{t(field.hint)}</small>;

  if (field.kind === "flag") {
    /* The input inside a span, which is what keeps the stylesheet's
       `inline-size: min(100%, …)` off it: that rule takes a direct child, and a
       checkbox stretched to its label's width is the one control a box measure
       says nothing useful about. The catalog's pairing form wears the same pair
       for the same reason.

       IT WRITES TRUE OR NOTHING AND NEVER FALSE. A tick records a thing that
       happened, so absence is the whole of "no" and a stored `false` would be a
       second spelling of it, which is the rule withParam above states for every
       other box on this surface. */
    return (
      <label className={box.className}>
        <span>{label}</span>
        <span>
          <input
            name={name}
            type="checkbox"
            aria-label={label}
            disabled={!writable || busy}
            checked={value === true}
            onChange={(event) => onSet(field.key, event.target.checked ? true : undefined)}
            {...box.control}
          />
        </span>
        {hint}
      </label>
    );
  }
  if (field.kind === "pick") {
    /* A select over code constants, which is why it has no 기타(직접입력):
       the two answers name how the pattern was made and nothing a designer
       could type is a third one. ChoiceField is the other case, for a box
       that picks out of the lab's own vocabulary. */

    /* The answer the box opens at, or undefined for a question silence is a
       real state of. flow-fields.ts's `defaultsTo` is where that decision is
       written down and it decides both halves below: this select offers
       선택 안 함 only where there is a silence to offer, and shows the default
       wherever the bag has none. Without the second half a question with no
       선택 안 함 would render with nothing selected for a bag nobody had
       answered, which is a box the designer cannot read and cannot correct,
       because choosing the answer already showing fires no change.

       THE BAG USUALLY ALREADY CARRIES IT, which is why this is a fallback and
       not the mechanism. `defaultedParams` puts the answer on the wire the pane
       reads its own boxes off, so this line is what answers a caller that hands
       over a raw bag: the manager's commission form is the one. */
    const held = typeof value === "string" ? value : undefined;
    return (
      <label className={box.className}>
        <span>{label}</span>
        <select
          name={name}
          /* Explicit, for the reason ChoiceField's own select records at
             length: not because a browser would otherwise name this box after
             its options, which is measured false, but because the verification
             harness's name walk does and a box it cannot address by name is a
             box no recipe can drive. */
          aria-label={label}
          disabled={!writable || busy}
          {...box.control}
          value={held ?? field.defaultsTo ?? ""}
          onChange={(event) =>
            onSet(field.key, event.target.value === "" ? undefined : event.target.value)
          }
        >
          {/* ONE DECLARATION SUPPRESSES THIS OPTION AND THERE WERE TWO. The
              other was `FieldPick.assumed`, which marked the answer silence
              meant, and `defaultsTo`'s own entry in flow-fields.ts is where the
              collapse is argued: the flag left the answer to be spelled a second
              time in the stored-row parser, in another module, with nothing
              tying the two together. A field declaring a default has no
              unanswered state to draw, so the blank goes. */}
          {field.defaultsTo === undefined ? (
            <option value="">{t("betaFlowMaterialNone")}</option>
          ) : null}
          {field.picks.map((pick) => (
            <option key={pick.value} value={pick.value}>
              {t(pick.label)}
            </option>
          ))}
        </select>
        {hint}
      </label>
    );
  }
  if (field.kind === "longText") {
    return (
      <label className={box.className}>
        <span>{label}</span>
        <textarea
          name={name}
          rows={3}
          maxLength={500}
          disabled={!writable || busy}
          value={textValue(value)}
          {...box.control}
          onChange={(event) =>
            onSet(field.key, event.target.value.trim() === "" ? undefined : event.target.value)
          }
        />
        {hint}
      </label>
    );
  }
  if (field.kind === "text" || field.kind === "phrase") {
    /* One input for both, and the two differ only in how wide the box is.
       `text` is a name and `phrase` is a line somebody wrote that is not one,
       which flow-fields.ts's own comment measures. */
    return (
      <label className={box.className}>
        <span>{measuredAgainst === undefined ? label : plain}</span>
        <input
          name={name}
          type="text"
          maxLength={80}
          disabled={!writable || busy}
          value={textValue(value)}
          {...(measuredAgainst === undefined ? {} : { "aria-label": label })}
          {...box.control}
          onChange={(event) =>
            onSet(field.key, event.target.value.trim() === "" ? undefined : event.target.value)
          }
        />
        {hint}
      </label>
    );
  }
  return (
    <label className={box.className}>
      <span>{measuredAgainst === undefined ? label : plain}</span>
      <input
        name={name}
        type="number"
        step={field.kind === "integer" ? "1" : "any"}
        disabled={!writable || busy}
        value={textValue(value)}
        placeholder={measuredAgainst === undefined ? undefined : textValue(measuredAgainst.planned)}
        {...(measuredAgainst === undefined ? {} : { "aria-label": label })}
        {...box.control}
        onChange={(event) => onSet(field.key, numberFrom(event.target.value))}
      />
      {hint}
    </label>
  );
}

export default function FieldBoxes({
  fields,
  values,
  indexedAs,
  editable,
  busy,
  locked,
  measured,
  after,
  onSet,
}: {
  fields: readonly RenderField[];
  values: Readonly<Record<string, unknown>>;
  /** Passed through to every box in the run. FieldBox's own parameter says what it is for. */
  indexedAs?: number;
  editable: boolean;
  busy: boolean;
  /**
   * Fields something else decides, shown with their value and not typed into.
   *
   * Disabled rather than hidden, because the value is a fact about the step and
   * a box that vanishes tells the reader their thickness is nobody's. The
   * caller is the one that knows what decided it and says so beside the form.
   */
  locked?: readonly string[];
  /** The plan these boxes record measurements against, for a pack of measured boxes. FieldBox's `measuredAgainst` says what each box does with it. */
  measured?: { readonly planned: Readonly<Record<string, unknown>>; readonly word: string };
  /** Something the caller draws right after the box of a key, in the same row of boxes. */
  after?: Readonly<Record<string, ReactNode>>;
  onSet: (key: string, value: unknown) => void;
}) {
  return (
    <div className={FIELD_PACK}>
      {fields
        .filter((field) => !drawnByCaller(field.kind))
        .map((field) => (
          <Fragment key={field.key}>
            <FieldBox
              field={field}
              value={values[field.key]}
              indexedAs={indexedAs}
              writable={editable && !(locked ?? []).includes(field.key)}
              busy={busy}
              measuredAgainst={
                measured === undefined
                  ? undefined
                  : { planned: measured.planned[field.key], word: measured.word }
              }
              onSet={onSet}
            />
            {after?.[field.key]}
          </Fragment>
        ))}
    </div>
  );
}
