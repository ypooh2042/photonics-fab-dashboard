import type { Lang } from "@/lib/i18n";

/**
 * What a person is called, which depends on the language the reader chose.
 *
 * One function owns that question. A call site that reads the two columns and
 * picks between them itself is a second answer, and the two drift the first
 * time the rule changes: the nav would name somebody the admin list does not.
 *
 * Pure, and no import beyond the Lang type, so a client component and a server
 * component can both ask.
 */

export interface PersonNames {
  readonly displayName: string;
  /** null when the person gave no English name, which is every account older than the column. */
  readonly displayNameEn: string | null;
}

export function displayNameFor(person: PersonNames, lang: Lang): string {
  return lang === "en" && person.displayNameEn ? person.displayNameEn : person.displayName;
}
