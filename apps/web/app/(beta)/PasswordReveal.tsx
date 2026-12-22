"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { EyeIcon } from "./glyphs";

/**
 * The eye that shows what was typed into a password box. It is not inside
 * PasswordField because the admin list puts the same control on an input it
 * renders itself, a controlled box with no label in a row of buttons.
 */

/**
 * Holds the caret across a reveal. Changing an input's type sends the caret to
 * the end and leaves focus on the button, so the selection is read before the
 * flip and put back after the render that applied it.
 */
export function usePasswordReveal(revealed: boolean, onToggle: () => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const selectionRef = useRef<{ readonly start: number; readonly end: number } | null>(null);

  useEffect(() => {
    const input = inputRef.current;
    const selection = selectionRef.current;
    if (!input || !selection) return;
    selectionRef.current = null;
    input.focus();
    input.setSelectionRange(selection.start, selection.end);
  }, [revealed]);

  function toggle() {
    const input = inputRef.current;
    selectionRef.current =
      input && input.selectionStart !== null
        ? { start: input.selectionStart, end: input.selectionEnd ?? input.selectionStart }
        : null;
    onToggle();
  }

  return { inputRef, toggle };
}

export function PasswordRevealButton({
  revealed,
  onToggle,
}: {
  readonly revealed: boolean;
  readonly onToggle: () => void;
}) {
  const { t } = useLanguage();
  return (
    // type="button" because a bare button inside a form submits it, which here
    // would send the form on every reveal.
    <button
      type="button"
      className="field-reveal"
      aria-pressed={revealed}
      aria-label={t(revealed ? "betaFieldPasswordHide" : "betaFieldPasswordShow")}
      onClick={onToggle}
    >
      <EyeIcon slashed={revealed} />
    </button>
  );
}
