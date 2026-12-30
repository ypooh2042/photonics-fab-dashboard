import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { NBSP } from "../fact-run";

/** The reader a document is written for: their language, and its words. */
export interface Voice {
  readonly lang: Lang;
  readonly t: (key: DictKey) => string;
}

export function voiceIn(lang: Lang): Voice {
  return { lang, t: (key) => translate(key, lang) };
}

/** A dictionary sentence with its `{name}` places filled. */
export function filled(sentence: string, values: Readonly<Record<string, string | number>>): string {
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    sentence,
  );
}

/** A point as one unbreakable `(x, y)`, so a coordinate is never read off two lines. Its two figures are already in digits. */
export function point(x: string, y: string): string {
  return `(${x},${NBSP}${y})`;
}
