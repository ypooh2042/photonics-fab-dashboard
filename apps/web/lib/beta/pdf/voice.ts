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

const UM_PER_MM = 1000;

/**
 * A stored figure as it is, for somebody about to type it into a machine.
 *
 * NOT ROUNDED TO THE THIRD DECIMAL AS THE SCREEN'S `figureOf` IS. Six decimals
 * of a micrometre is a picometre, so what this drops is what binary fractions
 * leave behind (`0.1 + 0.2`) and never something a person entered. Every value
 * the screen can hold without rounding prints the same in both places.
 */
export function exactFigure(value: number): string {
  const kept = Number(value.toFixed(6));
  return String(kept === 0 ? 0 : kept);
}

export function exactMm(um: number): string {
  return exactFigure(um / UM_PER_MM);
}

/** A point as one unbreakable `(x, y)`, so a coordinate is never read off two lines. */
export function point(x: number, y: number): string {
  return `(${exactFigure(x)},${NBSP}${exactFigure(y)})`;
}
