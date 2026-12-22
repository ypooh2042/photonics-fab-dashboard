/**
 * Which theme the reader is looking at, and where that answer lives.
 *
 * Three states and not two. A reader who has picked light gets light, a reader
 * who has picked dark gets dark, and a reader who has never picked anything
 * keeps following `prefers-color-scheme`, which is what this surface did for
 * everybody before there was a control. The third state is the absence of the
 * cookie rather than a value in it, so nothing has to be written to say "no
 * answer yet" and a reader who clears their cookies is back to following
 * their system.
 *
 * ONE FILE FOR BOTH SIDES, because the server renders the choice and the
 * client writes it. `lib/i18n-server.ts` and `components/LanguageContext.tsx`
 * each hold their own copy of `"lang"` for the same pair of jobs, and two
 * spellings of one cookie name is a bug that compiles.
 */

/** The two a reader can pick, and the two the stylesheet draws. */
export type Theme = "light" | "dark";

export const THEME_COOKIE = "theme";

/** A year, which is the lifetime the language cookie already takes. */
const REMEMBER_FOR = 31536000;

/**
 * A guard at the boundary, because a cookie is whatever the reader's browser
 * sends. Anything that is not one of the two is no answer at all, which is the
 * state that follows the system.
 */
export function themeChoice(cookie: string | undefined): Theme | null {
  return cookie === "light" || cookie === "dark" ? cookie : null;
}

export function rememberTheme(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${REMEMBER_FOR}`;
}
