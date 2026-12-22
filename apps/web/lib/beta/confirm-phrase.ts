import type { Lang } from "@/lib/i18n";
import type { PersonNames } from "./person-name";

/**
 * What the server accepts before it deletes a row, in the two forms this
 * surface asks for. The phrase an admin types to retire an account, and the
 * name a chip's or a catalog entry's can sends with nobody typing.
 *
 * Both are pure and both are derived from a column on the row being deleted,
 * because a client-only check is theatre: anyone who can reach the route can
 * skip it.
 */

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
/** Hangul syllables cycle through 28 final jamo, the first of which is "no final consonant". */
const FINAL_JAMO_COUNT = 28;

/** 을 after a final consonant, 를 without one, and null when the word does not end in a Hangul syllable. */
export function objectParticle(word: string): "을" | "를" | null {
  const last = word.trim().at(-1);
  const code = last?.codePointAt(0);
  if (code === undefined || code < HANGUL_FIRST || code > HANGUL_LAST) return null;
  return (code - HANGUL_FIRST) % FINAL_JAMO_COUNT === 0 ? "를" : "을";
}

export function deleteConfirmPhrase(displayName: string, lang: Lang): string {
  const name = displayName.trim();
  const particle = lang === "ko" ? objectParticle(name) : null;
  // No Korean particle reads correctly after a Latin name, so the Korean dialog
  // shows the English phrase for one. The server accepts both phrases anyway.
  return particle === null ? `Delete ${name}.` : `${name}${particle} 삭제합니다.`;
}

const LANGS: readonly Lang[] = ["ko", "en"];

/**
 * Whether the typed line is the phrase for this one name, in either language.
 *
 * The server cannot know which language the reader was shown: the toggle is
 * client state and the cookie can disagree with it, and the dialog shows the
 * phrase for whichever one the reader's language resolves to. Both are
 * therefore accepted, and both are derived from the stored name, so neither is
 * guessable without reading the row. The phrase exists to make the deletion
 * deliberate rather than to be a secret.
 *
 * Over a name and not over a person, because a chip flow's delete asks for the
 * same thing and a chip is not somebody. lib/beta/flows.ts calls this with the
 * name its designer gave the chip.
 */
export function matchesDeleteConfirmPhrase(name: string, typed: string): boolean {
  const candidate = typed.trim();
  if (candidate.length === 0) return false;
  return LANGS.some((lang) => deleteConfirmPhrase(name, lang) === candidate);
}

/**
 * The same question about a person, who has up to two stored names.
 *
 * Both names are accepted, which widens the set from two phrases to four and
 * costs nothing: every one of them still has to be derived from a column on
 * this one row, and all four name the same person, so there is no phrase that
 * retires the wrong account.
 */
export function matchesPersonDeleteConfirmPhrase(person: PersonNames, typed: string): boolean {
  const names = [person.displayName, person.displayNameEn].filter((name) => name !== null);
  return names.some((name) => matchesDeleteConfirmPhrase(name, typed));
}

/**
 * Whether the sent line is one of the names this row actually holds, compared
 * after trimming both sides. An empty or whitespace line never matches, and a
 * null stored name is skipped rather than matched by anything.
 *
 * The confirmation a control sends, as against the sentence a person types. A
 * chip's can and a catalog entry's can arm on the first press and run on the
 * second, so what makes the request deliberate is that whoever sent it had read
 * the row. The value it wants is a column on that one row rather than a
 * constant any client could carry, which a boolean would be. Nobody
 * transcribes it: 뭐 계정삭제도 아닌데 굳이 하나하나 다 삭제문구 입력받게
 * 하는건 너무갔다.
 *
 * A person keeps the sentence above. Retiring somebody's account is the one
 * deletion on this surface worth making a human write out, and the owner drew
 * that line himself.
 *
 * Several names rather than one, because a catalog entry carries two the same
 * way a person does and a chip carries one. Every one of them names the same
 * row, so there is no accepted value that deletes a different one.
 */
export function matchesDeleteConfirmName(
  names: readonly (string | null)[],
  sent: string,
): boolean {
  const candidate = sent.trim();
  if (candidate.length === 0) return false;
  return names.some((name) => name !== null && name.trim() === candidate);
}
