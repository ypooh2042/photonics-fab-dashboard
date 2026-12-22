"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { rememberTheme } from "@/lib/beta/theme";
import { MoonIcon, SunIcon } from "./glyphs";

/**
 * Light or dark, on the reader's say rather than their operating system's.
 *
 * ONE BUTTON WITH TWO FACES, not two buttons. A press changes which face is
 * showing, and a face that is `display: none` cannot hold focus. With a button
 * per face, a keyboard reader who pressed Enter here would have had their focus
 * dropped to the top of the document by the thing they had just done.
 *
 * THE NAME CHANGES AND THERE IS NO `aria-pressed`, which is the one decision in
 * this file worth arguing with. A toggle normally carries its state in
 * `aria-pressed` and keeps one name. That needs somebody to know, at render
 * time, which theme is on screen, and in the third state nobody does: the
 * reader has chosen nothing, the server has no header that says what their
 * system prefers, and only the browser's own media query can answer. No
 * attribute can be set from a media query, so the state has to ride on
 * something the stylesheet can swap, and that is the markup. The two faces
 * below each carry the state as words, the hidden one contributes nothing to
 * the accessible name, and the button is called 밝은 화면 · 어둡게 or
 * 어두운 화면 · 밝게 depending on what the reader is looking at. Driven in
 * Chromium across all six combinations of system preference and stored choice,
 * the computed name is the showing face's and only its.
 *
 * `router.refresh()` and not local state, which is the pattern
 * BetaLanguageToggle.tsx already uses on this bar. The theme is a cookie the
 * server reads, so the server is what re-renders with it. That is also why
 * there is no flash of the wrong theme on a reload, which a `localStorage`
 * read in an effect cannot avoid.
 */
export default function BetaThemeToggle() {
  const { t } = useLanguage();
  const router = useRouter();
  const faceOnDark = useRef<HTMLSpanElement>(null);

  function toggle() {
    // Asking the screen rather than keeping a second copy of the rule that
    // decided it. design-system.css owns which theme is showing, across all
    // three states, and the face it chose is the whole of that answer.
    const onDark = faceOnDark.current !== null && getComputedStyle(faceOnDark.current).display !== "none";
    rememberTheme(onDark ? "light" : "dark");
    router.refresh();
  }

  return (
    <button type="button" className="button-dark-utility theme-toggle" onClick={toggle}>
      <span className="theme-when-light">
        <MoonIcon />
        <span className="said-aloud">{t("betaThemeOnLight")}</span>
      </span>
      <span className="theme-when-dark" ref={faceOnDark}>
        <SunIcon />
        <span className="said-aloud">{t("betaThemeOnDark")}</span>
      </span>
    </button>
  );
}
