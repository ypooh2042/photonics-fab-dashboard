import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { Condition, FlowFileShape } from "./flow-file-format";
import { MAX_TYPED_CHOICE } from "./choice";
import { UnreadNumber } from "./flow-file-json";
import type { FieldPick } from "./flow-fields";

/**
 * What the flow file says to a reader, in one place, because two readers get the
 * same words: the designer looking at the dialog, and the assistant the dialog's
 * 오류 복사 is pasted to. So a sentence names the place and the rule, and the
 * rule is spelled from the shape the value was read against rather than typed
 * beside it (flow-file-format.ts).
 */
export interface Remark {
  /** `3번째 스텝(전자빔리소그래피) · 노광 도즈 1 · 도즈 (µC/cm²)` */
  readonly where: string;
  /** The same place as a program writes it, `steps[2].params.exposures[0].doseUcCm2`. Null where there is no such place, as in a text that is not JSON. */
  readonly path: string | null;
  readonly says: string;
  /** What the file wrote there, cut short. Null when the point is that nothing is there. */
  readonly value: string | null;
  /** The boxes `says` names, by their keys, where it names any but its own place. No language's, for the fingerprint. */
  readonly about?: readonly string[];
}

export function say(key: DictKey, lang: Lang, values: Readonly<Record<string, string | number>> = {}): string {
  return Object.entries(values).reduce(
    // A replacer and not a string, because a name may hold `$&`.
    (sentence, [name, value]) => sentence.replace(`{${name}}`, () => String(value)),
    translate(key, lang),
  );
}

/** A letter of Korean is three. */
export function flowFileBytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

const MAX_SHOWN = 80;

/** A value of the file's own, cut so a pasted megabyte does not come back as one line of an answer. */
export function shown(value: unknown): string {
  // As it was written: what it would be read as is the thing being refused.
  if (value instanceof UnreadNumber) return cut(value.source);
  const text = typeof value === "object" && value !== null ? shallow(value) : JSON.stringify(value);
  return cut(text);
}

/** A list or a group is said by its kind: its insides have lines of their own. */
function shallow(value: object): string {
  const empty = Object.keys(value).length === 0;
  if (Array.isArray(value)) return empty ? "[]" : "[…]";
  return empty ? "{}" : "{…}";
}

export function cut(text: string): string {
  const letters = [...text.slice(0, MAX_SHOWN * 2 + 1)];
  return letters.length > MAX_SHOWN ? `${letters.slice(0, MAX_SHOWN).join("")}…` : text;
}

export function quoted(names: readonly string[]): string {
  return names.map((name) => JSON.stringify(name)).join(", ");
}

/** One of the things a name could mean. `name` is null for one that no spelling singles out. */
export interface Candidate {
  readonly name: string | null;
  readonly shown: string;
  /** What else it is called, so that the reader can tell which of the two they meant. */
  readonly also?: string | null;
}

/** A name that means more than one thing, with what to write for each, and what to do about one that has no name of its own. */
export function candidatesSaid(candidates: readonly Candidate[], lang: Lang): string {
  const named = candidates.flatMap(({ name, also }) =>
    name === null ? [] : [`${quoted([name])}${also == null || also === name ? "" : ` (${also})`}`],
  );
  const unnamed = candidates.flatMap(({ name, shown: called }) => (name === null ? [called] : []));
  return [
    translate("betaFlowFileSeveral", lang),
    ...(named.length === 0 ? [] : [say("betaFlowFileSeveralNames", lang, { names: named.join(", ") })]),
    ...(unnamed.length === 0 ? [] : [say("betaFlowFileSeveralUnnamed", lang, { names: quoted([...new Set(unnamed)]) })]),
  ].join(". ");
}

/** `"yes"(예), "no"(아니오)`: what is typed, with what it means after it. */
export function pickList(values: readonly string[], picks: readonly FieldPick[] | undefined, lang: Lang): string {
  return values
    .map((value) => {
      const pick = picks?.find((one) => one.value === value);
      const label = pick === undefined ? null : translate(pick.label, lang);
      return label === null || label === value ? `"${value}"` : `"${value}"${lang === "en" ? " " : ""}(${label})`;
    })
    .join(", ");
}

/** The least and the most a shape takes, or null for one that has neither. */
export function boundsSaid(shape: FlowFileShape, lang: Lang): string | null {
  if (shape.kind === "text") {
    return shape.max === null ? null : say("betaFlowFileBoundLetters", lang, { max: shape.max });
  }
  if (shape.kind === "list") return say("betaFlowFileBoundItems", lang, { min: shape.min, max: shape.max });
  if (shape.kind === "layer") return say("betaFlowFileBoundLayer", lang, { max: shape.max });
  if (shape.kind === "name" && !shape.onList) return say("betaFlowFileBoundLetters", lang, { max: MAX_TYPED_CHOICE });
  if (shape.kind !== "figure") return null;
  const said = [
    shape.low === null
      ? null
      : say(shape.low.open ? "betaFlowFileBoundOver" : "betaFlowFileBoundFrom", lang, { at: shape.low.at }),
    shape.high === null ? null : say("betaFlowFileBoundTo", lang, { at: shape.high }),
  ].filter((part) => part !== null);
  return said.length === 0 ? null : said.join(", ");
}

const RULES = {
  text: "betaFlowFileRuleText",
  flag: "betaFlowFileRuleFlag",
  name: "betaFlowFileRuleName",
  layer: "betaFlowFileRuleLayer",
  list: "betaFlowFileRuleList",
  group: "betaFlowFileRuleGroup",
} as const satisfies Partial<Record<FlowFileShape["kind"], DictKey>>;

/** What kind of value a shape takes, `정수`. A pick is its own list of values and has no such word. */
export function ruleSaid(shape: Exclude<FlowFileShape, { readonly kind: "pick" }>, lang: Lang): string {
  if (shape.kind === "figure") return translate(shape.whole ? "betaFlowFileRuleWhole" : "betaFlowFileRuleFigure", lang);
  return translate(RULES[shape.kind], lang);
}

/** 숫자여야, 이름을 적은 글이어야: the ending is the one thing about the noun Korean asks. */
function ruled(rule: string, bounds: string | null, lang: Lang): string {
  const closed = endsClosed(rule);
  return bounds === null
    ? say(closed ? "betaFlowFileMustBeClosed" : "betaFlowFileMustBe", lang, { rule })
    : say(closed ? "betaFlowFileMustBeInClosed" : "betaFlowFileMustBeIn", lang, { rule, bounds });
}

export function mustBe(shape: FlowFileShape, picks: readonly FieldPick[] | undefined, lang: Lang): string {
  return shape.kind === "pick"
    ? say("betaFlowFileMustPick", lang, { values: pickList(shape.values, picks, lang) })
    : ruled(ruleSaid(shape, lang), boundsSaid(shape, lang), lang);
}

export function mustBeText(max: number | null, lang: Lang): string {
  return ruled(
    translate("betaFlowFileRuleText", lang),
    max === null ? null : say("betaFlowFileBoundLetters", lang, { max }),
    lang,
  );
}

export function mustBeA(kind: "list" | "group", lang: Lang): string {
  return ruled(translate(RULES[kind], lang), null, lang);
}

/** Whether the last Korean syllable closes on a consonant. */
function endsClosed(word: string): boolean {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0;
}

/** `"maskType"이 "resist"이고 …`, spelled as the keys and values a file writes. */
export function conditionsSaid(conditions: readonly Condition[], lang: Lang): string {
  return conditions
    .map(({ key, values }) => `"${key}": ${values.map((value) => `"${value}"`).join(translate("betaFlowFileOr", lang))}`)
    .join(translate("betaFlowFileAnd", lang));
}
