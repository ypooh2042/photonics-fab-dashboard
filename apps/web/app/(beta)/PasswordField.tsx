"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { PasswordRevealButton, usePasswordReveal } from "./PasswordReveal";
import type { DictKey } from "@/lib/i18n";

/**
 * A password box with an eye that reveals what was typed. There is no mail
 * channel on this surface and no second device, so somebody who mistypes a
 * password they cannot see finds out by being locked out.
 *
 * THE HINT IS BOUND WITH `aria-describedby` AND THAT IS D307. The label here
 * names the box with `htmlFor` instead of wrapping it, so the rule under the
 * box was never in the box's name either. It was in nothing: measured in
 * Chrome's own accessibility tree on `/signup`, both password boxes
 * answered to their caption with `description: ""`, so the one sentence saying
 * what a password has to be was on screen and in no reader's ear.
 * lib/beta/field-markup.ts is the one place that binding is spelled, and the
 * `aria-label` it also returns restates the caption this label already gives
 * from the same `t(label)` call, so the two cannot drift.
 */

interface PasswordFieldProps {
  readonly name: string;
  readonly label: DictKey;
  readonly hint?: DictKey;
  /** Stated per field rather than assumed, so this control can never offer to fill a new password into a login box. */
  readonly autoComplete: "new-password" | "current-password";
  /**
   * Held by the form rather than by this component, because the form is what
   * knows a password was sent, and a sent password stops being readable on
   * screen. Nothing here outlives the render.
   */
  readonly revealed: boolean;
  readonly onToggle: () => void;
}

export default function PasswordField({
  name,
  label,
  hint,
  autoComplete,
  revealed,
  onToggle,
}: PasswordFieldProps) {
  const { t } = useLanguage();
  const inputId = useId();
  /* `prose`, AND IT WAS `null`, WHICH IS D331. A password is read back only
     through the eye beside it, and the one bound anybody has put on it is the 72
     UTF-8 bytes `betaFieldPasswordHint` states, which no token on this surface
     holds. `prose` is the widest there is and field-width.ts's own entry says
     that a value whose ceiling is a column rather than a vocabulary lands there.

     IT MOVES NO PIXEL TODAY AND BOTH REASONS ARE WORTH KNOWING. The eye lives
     inside the box, so the border and the ground are on a `.field-control`
     wrapper and the input is that wrapper's child rather than the field's; the
     stylesheet's sizing rule takes a direct child of `.field`, so nothing here
     consumes `--field-measure`. And every form that draws this control is a
     `.form-stack`, which caps its grid at 420px, so even reached the token would
     resolve to the column. Measured at 1440 before and after: 385px of box for
     160px of a 21-character passphrase, unchanged. The declaration is what the
     box would take if either of those changed, and what stops the next reader
     taking the full column for nobody's decision. */
  const box = fieldMarkup({
    base: inputId,
    caption: t(label),
    width: "prose",
    drawn: { hint: hint !== undefined },
  });
  const { inputRef, toggle } = usePasswordReveal(revealed, onToggle);

  return (
    <div className={box.className}>
      <label htmlFor={inputId}>{t(label)}</label>
      <div className="field-control">
        <input
          id={inputId}
          ref={inputRef}
          name={name}
          type={revealed ? "text" : "password"}
          autoComplete={autoComplete}
          required
          maxLength={512}
          {...box.control}
        />
        <PasswordRevealButton revealed={revealed} onToggle={toggle} />
      </div>
      {hint ? <small id={box.id.hint}>{t(hint)}</small> : null}
    </div>
  );
}
