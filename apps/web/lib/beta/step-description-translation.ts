import {
  CATALOG_HEADING,
  CATALOG_PLACEHOLDER_QUOTE,
  HEADER_QUOTE,
  REVIEW_MARK,
  UNWRITTEN,
  documentBodyOf,
  hrefOf,
  unresolvedAnchors,
  type NumberedLine,
  type StepDescription,
} from "./step-description-markup";

/**
 * The three checks an English document gets on top of the ones every document
 * gets, which scripts/check-step-descriptions.ts runs. Each catches a way a
 * translation can go wrong that still parses: a section dropped, a paragraph
 * left in Korean, and an anchor naming a heading the target's English document
 * does not have. Every message names the file and the line.
 */

/** A document as the author edits it, named the way a message should name it. */
export interface SourceDocument {
  readonly file: string;
  readonly markdown: string;
}

export interface TranslatedDocument extends SourceDocument {
  readonly description: StepDescription;
}

const HEADING = /^(#{2,3}) /;
const HANGUL = /[가-힣ᄀ-ᇿ㄰-㆏]/;
const REF = /\[[^\]\n]+\]\(ref:([^)\n]+)\)/g;

function headingsOf(document: SourceDocument): readonly (NumberedLine & { readonly level: number })[] {
  return documentBodyOf(document.markdown, document.file).body.flatMap((line) => {
    const heading = HEADING.exec(line.raw);
    return heading === null ? [] : [{ ...line, level: heading[1].length }];
  });
}

/**
 * The first place the English outline leaves the Korean one, compared by level
 * in order over the headings a reader can get. Only the first is named, because
 * every heading after a dropped one is off by one and naming them all would bury
 * the one line to fix.
 */
export function outlineMismatches(english: SourceDocument, korean: SourceDocument): readonly string[] {
  const en = headingsOf(english);
  const ko = headingsOf(korean);
  for (let at = 0; at < Math.max(en.length, ko.length); at += 1) {
    const ours = en[at];
    const theirs = ko[at];
    if (ours !== undefined && theirs !== undefined && ours.level === theirs.level) continue;
    const where = ours?.line ?? en.at(-1)?.line ?? 1;
    const said =
      theirs === undefined
        ? `a ${"#".repeat(ours!.level)} heading past the end of the Korean outline`
        : `the Korean has ${"#".repeat(theirs.level)} ${theirs.raw.replace(HEADING, "")} at ${korean.file}:${theirs.line} here`;
    return [`${english.file}:${where}: the outline leaves the Korean: ${said}.`];
  }
  return [];
}

/**
 * Whether the parser drops this line before a reader sees it. A translation
 * keeps these marks in Korean as written, which is what makes them strippable,
 * so their Hangul is not a paragraph somebody forgot.
 */
function isAuthoringLine(raw: string): boolean {
  const quote = raw.replace(/^>\s?/, "");
  if (raw.startsWith(">")) return quote.startsWith(HEADER_QUOTE) || quote.startsWith(CATALOG_PLACEHOLDER_QUOTE);
  const heading = HEADING.exec(raw);
  if (heading !== null) return raw.slice(heading[0].length).startsWith(CATALOG_HEADING);
  return raw.startsWith(UNWRITTEN);
}

/**
 * What of a line a reader sees as words, with the literals taken out: an
 * embed's name and a download's name are the files' own, only a download's label
 * is translated, and inline code quotes a string from another system as it is
 * spelled there, such as an option on a supplier's Korean form. A formula is not
 * taken out, because Hangul in one is the words of a `\text{}`, which a reader
 * sees.
 */
function wordsOf(raw: string): string {
  return raw
    .replaceAll(`**${REVIEW_MARK}**`, "")
    .replace(/`[^`\n]+`/g, "")
    .replace(/!\[\[[^\]\n]*\]\]/g, "")
    .replace(/\[\[[^\]|\n]+\|([^\]\n]+)\]\]/g, "$1")
    .replace(/\[\[[^\]\n]+\]\]/g, "");
}

/** Every line a reader gets that still holds Hangul, which is a paragraph left untranslated. */
export function strayHangul(english: SourceDocument): readonly string[] {
  const { title, body } = documentBodyOf(english.markdown, english.file);
  return [title, ...body]
    .filter((line) => !isAuthoringLine(line.raw) && HANGUL.test(wordsOf(line.raw)))
    .map((line) => `${english.file}:${line.line}: Hangul a reader would see: ${line.raw.trim().slice(0, 60)}`);
}

/**
 * Every anchor an English document writes that lands on no heading. A target
 * with no translation is read in Korean, so the anchor is resolved against the
 * document an English reader of that page actually gets.
 */
export function danglingEnglishAnchors(
  english: ReadonlyMap<string, TranslatedDocument>,
  korean: ReadonlyMap<string, StepDescription>,
): readonly string[] {
  const read = new Map<string, StepDescription>(korean);
  for (const [name, document] of english) read.set(name, document.description);
  return unresolvedAnchors(read).flatMap((anchor) => {
    const from = english.get(anchor.from);
    if (from === undefined) return [];
    const line = from.markdown
      .split("\n")
      .findIndex((raw) => [...raw.matchAll(REF)].some((hit) => hrefOf(hit[1]) === anchor.href));
    return [`${from.file}:${line + 1}: \`${anchor.href}\` lands on no heading.`];
  });
}
