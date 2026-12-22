import type { Lang } from "../i18n";
import type { StepType } from "./step-registry";

/**
 * The owner's long descriptions of a process type, as the shape a page can draw.
 *
 * WHY THIS IS NOT IN i18n.ts. That file's own docblock scopes itself to static
 * UI chrome, and `dictionary` demands a ko/en pair per key. These documents stay
 * in `docs/<type>/step-descriptions.md`, where the owner edits them in Obsidian,
 * with an English translation beside each as `step-descriptions.en.md`, and this
 * module turns one of those files into blocks. The words around the document, a
 * heading or a link label, are still dictionary keys in both languages.
 *
 * WHY A RUNTIME READ AND NOT A GENERATED MODULE. The parsed blocks used to ship
 * as committed code, which published every line of this prose in a public
 * repository. The documents are gitignored now and placed on the box by hand, so
 * lib/beta/step-descriptions.ts reads and parses one of them per request behind
 * an mtime-keyed cache. THAT MAKES THIS FILE A BOUNDARY RATHER THAN A BUILD
 * STEP: what it is handed is no longer a file that went through code review, so
 * every refusal below is now a runtime guard as well as a message to the author,
 * and `npm run docs:check-step-descriptions` is where the owner meets them
 * before a reader does.
 *
 * SPANS AND BLOCKS, NEVER HTML, WITH MATH AS THE ONE EXCEPTION. For every other
 * shape the renderer emits a React element per span, so each character of the
 * document is escaped by React. A formula is the one thing a React element
 * cannot express: `\frac` is a stack of boxes with a rule between them, and the
 * only honest way to draw it is the markup KaTeX produces. So a math span
 * carries that markup beside its source, this module is handed a `Typeset` to
 * produce it rather than importing one, and StepDescription.tsx says what it
 * means that those two spans reach `dangerouslySetInnerHTML`.
 *
 * WHAT IT READS IS WHAT THESE EIGHT FILES USE AND NOTHING ELSE. Measured over
 * all eight: two heading levels, paragraphs, bold, italic, inline code, inline
 * and display math, tables, tab-nested bullet and numbered lists, Obsidian
 * embeds with an optional caption line, Obsidian links to a file beside the
 * document, section rules and quotes. Anything else is a refusal naming the
 * file and the line rather than a silent drop, because the person who meets it
 * is editing one of these documents.
 */

/**
 * The documents a reader can reach. This is a written list rather than a
 * directory scan, which is the property that matters and not the count. The
 * owner authors in Obsidian straight into `docs/`, so a scan would publish a
 * half-written document the moment the folder appeared. Joining this list is
 * the review, and it is what 포토리소그래피 and 금속 증착 both joined on 12-13.
 *
 * MEASURED, THE BOX HOLDS MORE FOLDERS THAN THIS LIST HAS MEMBERS, and the
 * sentence here used to say otherwise. `docs/dicing/` is the one draft left, so
 * the inversion below is load-bearing today rather than only in principle.
 *
 * `npm run docs:check-step-descriptions` reads the directory instead, so a draft
 * is checked while it is being written and still cannot be read by anyone.
 *
 * `satisfies` so a name here has to be a step type the registry knows, while the
 * tuple stays literal for `z.enum` at the two file routes' boundary.
 */
export const DESCRIBED_STEP_TYPES = [
  "chip_prep",
  "cleaning",
  "resist_coating",
  "photolitho",
  "ebeam_litho",
  "etch",
  "cvd",
  "metal_deposition",
  "dicing",
  "cmp",
  "custom",
] as const satisfies readonly StepType[];

export type DescribedStepType = (typeof DESCRIBED_STEP_TYPES)[number];

export function isDescribedStepType(stepType: StepType): stepType is DescribedStepType {
  return (DESCRIBED_STEP_TYPES as readonly StepType[]).includes(stepType);
}

/**
 * How a run of TeX becomes the markup that draws it.
 *
 * DECLARED HERE AND SUPPLIED FROM OUTSIDE, so the module the renderer's own
 * components reach carries no typesetter. app/(beta)/StepDescription.tsx imports
 * `documentRuns` from this file and draws the blocks; a `katex` import here would
 * follow it into whatever bundle that component lands in.
 * step-description-math.ts holds the only implementation and names the options it
 * passes. lib/beta/step-descriptions.ts hands it over on the serving path and
 * scripts/check-step-descriptions.ts on the owner's own box, and those two plus
 * the tests are every caller there is.
 */
export type Typeset = (tex: string, display: boolean) => string;

/**
 * A run inside one line of prose.
 *
 * `admin` is the whole of why these documents can sit in a public repository. The
 * NNFC procedure tells a reader to ask the site admin, by name and by address,
 * and the markdown writes `{{adminName}}` and `{{adminEmail}}` there. The
 * placeholder is parsed into a span of its own rather than left inside a string,
 * so filling it is a `switch` against what the database answers and no render
 * scans text for templates. Git carries the span; the name and the address stay
 * in `users`.
 *
 * `math` carries both halves of one formula. `tex` is what the owner wrote and
 * stays the source of truth: `textOf` reads it, and it is the half the owner can
 * search their own document for when a refusal quotes it. `html` is what KaTeX
 * made of it, and it is a field rather than something the renderer could compute
 * because a math span that has not been typeset must not be expressible at all.
 * The e-beam document carries thirteen of these and four `formula` blocks, and a
 * run that dropped one would otherwise leave a blank in the middle of a sentence.
 *
 * `attachment` is a file beside the document that a reader downloads, which the
 * owner asked for so 포토마스크 발주신청서 양식 could be reached from the
 * sentence that explains how to fill it in. It carries the name and not an
 * href, because the address depends on the step type and a span does not know
 * which document it is in; lib/beta/step-attachments.ts builds the one URL both
 * the page and the route spell.
 *
 * IT IS A SPAN AND NOT A BLOCK BECAUSE THAT IS HOW THE AUTHOR WRITES IT. A
 * `figure` is a block because an embed occupies its own line and carries a
 * caption under it; a download is written with the same brackets a cross
 * reference is. So the two Obsidian forms split exactly as Obsidian splits
 * them: `![[x]]` embeds and is a block, `[[x]]` links and is a span.
 *
 * WHAT A PARAGRAPH HOLDING NOTHING BUT ONE MEANS IS A SEPARATE QUESTION, and
 * `soleAttachmentOf` below is where it is decided rather than here. Both
 * documents that carry a download today write it on a line of its own, and the
 * page draws that line as a control instead of as a sentence, so the span stays
 * a run and the shape the reader gets is the renderer's reading of its position.
 */
/**
 * A piece of a `**bold**` run, which is the one place this language nests.
 *
 * It nests because the owner writes these documents in Obsidian and reads them
 * back there, and Obsidian draws a backtick inside bold as code. Flat spans drew
 * the backticks themselves, on three published pages: 의뢰서 PDF와 `이 스텝 메모`가
 * 그 자리입니다 reached a reader with two backticks in it.
 *
 * ONLY CODE NESTS, and the reason is reachability rather than taste. A `[[file]]`
 * inside a bold run would be an attachment the checker's byte test never walks
 * to, so a download could ship pointing at nothing; a `(ref:…)` inside one would
 * be a link whose target nothing validates. Code has no file and no href, so
 * letting it in adds no such question. The bold body excludes `*`, so this nests
 * exactly one level deep and cannot recurse.
 */
export type BoldPart = { readonly kind: "plain" | "code"; readonly text: string };

export type Span =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "strong"; readonly parts: readonly BoldPart[] }
  | { readonly kind: "emphasis"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "math"; readonly tex: string; readonly html: string }
  | { readonly kind: "admin"; readonly field: "name" | "email" }
  | { readonly kind: "link"; readonly href: string; readonly text: string }
  | { readonly kind: "attachment"; readonly file: string; readonly text: string };

/**
 * One line of a list, and whatever hangs under it.
 *
 * `children` is the whole block union rather than a narrower one because the chip
 * prep document needs two kinds under one numbered step: the NNFC screenshots of
 * that step, and the bullets that qualify it. A heading cannot appear there,
 * because a heading is only read at the start of an unindented line.
 */
export interface ListItem {
  readonly spans: readonly Span[];
  readonly children: readonly Block[];
}

export type ListMarker = "disc" | "decimal";

/** A cell is a run of spans and a row is cells. The header row is kept apart because it is drawn as one. */
export type TableRow = readonly (readonly Span[])[];

/**
 * What the page can draw. The parser produces two more kinds and `stripped`
 * below is what narrows them away, so the renderer has no answer to give for a
 * quote block or a section rule.
 */
export type Block =
  | { readonly kind: "heading"; readonly level: 2 | 3; readonly spans: readonly Span[] }
  | { readonly kind: "paragraph"; readonly spans: readonly Span[] }
  | { readonly kind: "list"; readonly marker: ListMarker; readonly items: readonly ListItem[] }
  | { readonly kind: "table"; readonly header: TableRow; readonly rows: readonly TableRow[] }
  | {
      readonly kind: "figure";
      /** The file's name inside `docs/<stepType>/`, which is also the segment the photo route takes. */
      readonly file: string;
      readonly caption: readonly Span[] | null;
      /** Obsidian's `![[file|342]]` width, in CSS pixels. `null` takes the document's own measure. */
      readonly widthPx: number | null;
    }
  | { readonly kind: "formula"; readonly tex: string; readonly html: string };

export type FigureBlock = Extract<Block, { kind: "figure" }>;

/** The two the parser reads and the renderer never sees. `STRIP` says why each goes. */
type AuthoringBlock =
  | { readonly kind: "quote"; readonly spans: readonly Span[] }
  | { readonly kind: "rule" };

type SourceBlock = Block | AuthoringBlock;

export interface StepDescription {
  readonly stepType: DescribedStepType;
  /** Which of the two files beside each other this was parsed from, which decides its folds and the Korean-only notice. */
  readonly lang: Lang;
  /** The document's own H1 with 초안 taken off it, which the page draws as the heading over the description. */
  readonly title: string;
  readonly blocks: readonly Block[];
}

/**
 * The file each language's document is in, beside each other in `docs/<type>/`.
 * The English one is a translation the owner places the same way as the Korean.
 */
export const STEP_DESCRIPTION_FILE: Readonly<Record<Lang, string>> = {
  ko: "step-descriptions.md",
  en: "step-descriptions.en.md",
};

/* ------------------------------------------------------------- inline runs */

const ADMIN_FIELDS: Readonly<Record<string, "name" | "email">> = {
  "{{adminName}}": "name",
  "{{adminEmail}}": "email",
};

/**
 * Every inline form as one alternation, so a line is scanned once and no marker
 * can be matched inside another marker's run.
 *
 * THE BOLD ARM IS FIRST BECAUSE THE ITALIC ARM WOULD EAT IT. `*([^*\n]+)*` can
 * start on the first asterisk of `**소수성**`, and the engine takes the first
 * alternative that matches at a position, so the order here is the whole of what
 * keeps a bold run from rendering as an italic one with stray asterisks.
 *
 * THE LINK ARM OPENS ON `[`, WHICH NO OTHER ARM CAN OPEN, so its place in the
 * alternation decides nothing beside the attachment arm either: a `(ref:…)`
 * link needs `](ref:` after its text and an attachment needs a second `[`, so
 * at any position at most one of the two can match at all.
 *
 * THE ATTACHMENT ARM REFUSES THE `[[` OF AN `![[`, AND THE LOOKBEHIND IS THE
 * WHOLE OF HOW. An embed is a line of its own and `tokenBodyOf` reads it before
 * anything reaches here, but a table cell is scanned as prose, so
 * `| ![[form-1.png]] |` is a run this function does see. Without `(?<!!)` the
 * arm would open on that cell's second bracket and the picture would come out as
 * a download link with a stray `!` in front of it. Measured on four shapes in
 * step-descriptions.test.ts.
 *
 * A PIPE IS THE TABLE'S SEPARATOR BEFORE IT IS OBSIDIAN'S. `tokenBodyOf` splits
 * a `|` line on every `|`, so the labelled form in a cell arrives here as two
 * half-brackets and is no link. That is markdown's own limit rather than this
 * arm's, and the bare `[[file]]` form is what a cell can carry.
 *
 * `$$` is not here. A display formula is a line of its own and the block parser
 * reads it; `$…$` inside a sentence is this arm, which the e-beam document's
 * `$t_{\text{dwell}}$ 은 dwell time` is why it has to exist.
 */
const INLINE =
  /\{\{admin(?:Name|Email)\}\}|\*\*([^*]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\$([^$\n]+)\$|\[([^\]\n]+)\]\(ref:([^)\n]+)\)|(?<!!)\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g;

/**
 * One line of prose as the runs a reader sees.
 *
 * An empty text run is dropped rather than rendered, for `noticeSpans`' reason: a
 * marker at either end of the line would otherwise leave an empty element behind
 * it.
 */
/**
 * Where a `(ref:…)` link is allowed to go.
 *
 * A CLOSED TABLE AND NOT A URL. The author writes `(ref:resist_coating)`, not a
 * path, so a route that moves is fixed here once instead of in every document
 * that pointed at it. A key nobody put in this table stops the generator, which
 * is the difference between a typo caught at build time and a dead link that
 * ships and that only a reader ever finds.
 *
 * NOTHING OFF THIS SITE IS REACHABLE THROUGH IT. The documents do carry outside
 * addresses, `https://ems.nnfc.re.kr/` among them, and those stay plain text.
 * Making them live would hand the author a way to put any destination on a page
 * readers trust, and no one has asked for it.
 */
const LINK_TARGETS: Readonly<Record<string, string>> = {
  chip_prep: "/steps/chip_prep",
  cleaning: "/steps/cleaning",
  resist_coating: "/steps/resist_coating",
  photolitho: "/steps/photolitho",
  ebeam_litho: "/steps/ebeam_litho",
  etch: "/steps/etch",
  cvd: "/steps/cvd",
  metal_deposition: "/steps/metal_deposition",
  dicing: "/steps/dicing",
  cmp: "/steps/cmp",
  custom: "/steps/custom",
  "layout-rules": "/slots/notices",
};

/**
 * A heading's id, and the one place it is decided.
 *
 * The anchor a link writes and the `id` the page draws have to agree exactly,
 * and they agree because both call this. A second spelling of the rule is a
 * link that scrolls nowhere and that every check short of clicking it passes.
 */
export function headingSlug(text: string): string {
  return text.trim().replace(/\s+/g, "-");
}

/** Resolves `<key>` or `<key>#<heading text>` against the table, or stops the generator. */
export function hrefOf(target: string): string {
  const hash = target.indexOf("#");
  const key = hash === -1 ? target : target.slice(0, hash);
  const href = LINK_TARGETS[key];
  if (href === undefined) {
    throw new Error(
      `(ref:${target})는 갈 곳이 없습니다. LINK_TARGETS에 있는 키: ${Object.keys(LINK_TARGETS).join(", ")}`,
    );
  }
  return hash === -1 ? href : `${href}#${headingSlug(target.slice(hash + 1))}`;
}

/**
 * The name an `[[…]]` download may carry, checked here rather than at the route.
 *
 * It is the same property `isOnePathComponent` holds for an embed and it is
 * held for the same reason: lib/beta/step-attachments.ts serves a name only
 * because the name is a literal out of this document, and that argument rests
 * on every literal in the registry being one path component.
 *
 * It throws the way `hrefOf` above throws rather than through `refuse`, which
 * names the line. `spansOf` is handed a line's text and not its number, and
 * threading one through four call sites to improve a message the owner meets
 * through `npm run docs:check-step-descriptions` is not a trade worth making:
 * the message quotes the name, which is a thing the owner can search the file
 * for, exactly as KaTeX's own refusal quotes the formula.
 */
function attachmentFileOf(written: string): string {
  // Trimmed exactly as `tokenBodyOf` trims an embed's name, so `[[ a.xlsx ]]`
  // and `![[ a.xlsx ]]` mean the same file. Without it a stray space reaches
  // the registry and the link 404s on a name that looks right in the document.
  const file = written.trim();
  if (!isOnePathComponent(file)) {
    throw new Error(`[[${written}]]는 파일 하나가 아닙니다. 폴더나 \`..\`는 들어갈 수 없습니다.`);
  }
  return file;
}

/**
 * Splits a bold run's text on its backticks.
 *
 * `INLINE` is not reused here. Its code arm is one alternative among eight, and
 * running the whole thing over this text would also match a `$…$` or a `[[…]]`
 * that the rule above says must not nest.
 */
function boldPartsOf(text: string): readonly BoldPart[] {
  const parts: BoldPart[] = [];
  let at = 0;
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    if (match.index > at) parts.push({ kind: "plain", text: text.slice(at, match.index) });
    parts.push({ kind: "code", text: match[1] });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ kind: "plain", text: text.slice(at) });
  return parts;
}

export function spansOf(line: string, typeset: Typeset): readonly Span[] {
  const spans: Span[] = [];
  let at = 0;
  const push = (span: Span) => {
    if (span.kind === "text" && span.text === "") return;
    spans.push(span);
  };
  for (const match of line.matchAll(INLINE)) {
    push({ kind: "text", text: line.slice(at, match.index) });
    const [whole, strong, emphasis, code, tex, linkText, linkTarget, file, label] = match;
    const adminField = ADMIN_FIELDS[whole];
    if (adminField !== undefined) push({ kind: "admin", field: adminField });
    else if (strong !== undefined) push({ kind: "strong", parts: boldPartsOf(strong) });
    else if (emphasis !== undefined) push({ kind: "emphasis", text: emphasis });
    else if (code !== undefined) push({ kind: "code", text: code });
    else if (tex !== undefined) push({ kind: "math", tex, html: typeset(tex, false) });
    else if (linkText !== undefined && linkTarget !== undefined)
      push({ kind: "link", href: hrefOf(linkTarget), text: linkText });
    // Obsidian draws a bare `[[file]]` as the file's own name, and so does this:
    // the label is what the owner wrote after the pipe when they wrote one.
    else if (file !== undefined) {
      const name = attachmentFileOf(file);
      push({ kind: "attachment", file: name, text: label ?? name });
    }
    at = match.index + whole.length;
  }
  push({ kind: "text", text: line.slice(at) });
  return spans;
}

/**
 * The part of a run that does not depend on the database, which is what the
 * strip rules match on and what the test greps for authoring marks.
 *
 * An `admin` span contributes nothing, because what it contributes is a row in
 * `users` and this function has none. No authoring mark has ever lived inside
 * one, so nothing the callers ask about is lost.
 */
export function textOf(spans: readonly Span[]): string {
  return spans
    .map((span) => {
      switch (span.kind) {
        case "admin":
          return "";
        case "math":
          return span.tex;
        case "strong":
          return span.parts.map((part) => part.text).join("");
        default:
          return span.text;
      }
    })
    .join("");
}

/* ------------------------------------------------------------------ tokens */

type TokenBody =
  | { readonly kind: "heading"; readonly level: 2 | 3; readonly text: string }
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "item"; readonly depth: number; readonly marker: ListMarker; readonly text: string }
  | { readonly kind: "embed"; readonly depth: number; readonly file: string; readonly widthPx: number | null }
  | { readonly kind: "caption"; readonly depth: number; readonly text: string }
  | { readonly kind: "formula"; readonly tex: string }
  | { readonly kind: "row"; readonly cells: readonly string[] }
  | { readonly kind: "quote"; readonly text: string }
  | { readonly kind: "rule" }
  | { readonly kind: "blank" };

/** The line each token came from, so every refusal names a place the editor can open. */
type Token = TokenBody & { readonly line: number };

/** A `|---|---|` line, which says nothing a reader sees and only marks where the header ends. */
const ALIGNMENT_CELL = /^[-:]+$/;

/** Every refusal in this file names the document and the line, because whoever meets it is editing one. */
function refuse(file: string, line: number, said: string): never {
  throw new Error(`${file}:${line}: ${said}`);
}

/** `docs/<type>/<file>`, the name every refusal and every check message gives the author. */
export function documentFileOf(stepType: string, lang: Lang): string {
  return `docs/${stepType}/${STEP_DESCRIPTION_FILE[lang]}`;
}

/**
 * A figure's name as one path component, which is what the photo route can open.
 *
 * THE REGISTRY IS DERIVED FROM THESE EMBEDS AND THE DOCUMENTS ARE NO LONGER IN
 * GIT. lib/beta/step-photos.ts argues that a dynamic segment holding a file name
 * is safe because nothing a caller typed is joined to a path, only a literal out
 * of the registry. That argument rests on every literal in it being one
 * component, and until this read happened at request time the names arrived
 * through code review. This is where the property is held now.
 *
 * `attachmentFileOf` above holds the same property for the `[[…]]` downloads,
 * because lib/beta/step-attachments.ts makes the same argument about the same
 * kind of segment.
 */
function isOnePathComponent(file: string): boolean {
  return file !== "" && file !== "." && file !== ".." && !/[\\/]/.test(file);
}

function tokenBodyOf(raw: string, document: string, line: number): TokenBody {
  if (raw.trim() === "") return { kind: "blank" };
  if (/^---+\s*$/.test(raw)) return { kind: "rule" };
  if (raw.startsWith(">")) return { kind: "quote", text: raw.replace(/^>\s?/, "") };
  if (raw.startsWith("|")) {
    return {
      kind: "row",
      cells: raw
        .replace(/^\|/, "")
        .replace(/\|\s*$/, "")
        .split("|")
        .map((cell) => cell.trim()),
    };
  }
  const heading = /^(#{1,6}) (.*)$/.exec(raw);
  if (heading !== null) {
    const level = heading[1].length;
    if (level === 2 || level === 3) return { kind: "heading", level, text: heading[2].trim() };
    refuse(document, line, `a level-${level} heading. The page draws ## and ### and nothing else.`);
  }
  const display = /^\$\$(.+)\$\$$/.exec(raw.trim());
  if (display !== null) return { kind: "formula", tex: display[1].trim() };

  let depth = 0;
  while (raw[depth] === "\t") depth += 1;
  const rest = raw.slice(depth);
  if (rest.startsWith(" ")) {
    refuse(document, line, "a space-indented line. This reads tabs, which is what Obsidian writes here.");
  }
  const bullet = /^- (.*)$/.exec(rest);
  if (bullet !== null) return { kind: "item", depth, marker: "disc", text: bullet[1].trim() };
  const numbered = /^\d+\. (.*)$/.exec(rest);
  if (numbered !== null) return { kind: "item", depth, marker: "decimal", text: numbered[1].trim() };
  const embed = /^!\[\[([^|\]]+?)(?:\|(\d+))?\]\]$/.exec(rest.trim());
  if (embed !== null) {
    const file = embed[1].trim();
    if (!isOnePathComponent(file)) {
      refuse(document, line, `an embed naming more than a file: ${file}. A folder or a \`..\` cannot be in it.`);
    }
    return { kind: "embed", depth, file, widthPx: embed[2] === undefined ? null : Number(embed[2]) };
  }
  if (rest.includes("![[")) {
    refuse(document, line, "an embed this does not understand. One `![[file]]` or `![[file|width]]` per line.");
  }
  const caption = /^\((.*)\)$/.exec(rest.trim());
  if (caption !== null) return { kind: "caption", depth, text: caption[1] };
  if (depth > 0) refuse(document, line, "an indented line that is not a bullet, an embed or a caption.");
  return { kind: "paragraph", text: rest };
}

/* ------------------------------------------------------------------ blocks */

/**
 * A figure and, when the next line at the same depth is one, its caption.
 *
 * A caption is recognised only directly after an embed, which keeps a paragraph
 * that happens to be wrapped in parentheses from becoming one. The resist
 * document has such a paragraph and the e-beam document has a caption with
 * parentheses inside it, `(Raster scan(좌)와 Vector scan(우))`, so the position is
 * the rule and the brackets are not.
 */
function figureAt(
  tokens: readonly Token[],
  index: number,
  typeset: Typeset,
): { readonly block: Block; readonly next: number } {
  const embed = tokens[index];
  if (embed.kind !== "embed") throw new Error("figureAt was not given an embed");
  const after = tokens[index + 1];
  const caption = after !== undefined && after.kind === "caption" && after.depth === embed.depth ? after : null;
  return {
    block: {
      kind: "figure",
      file: embed.file,
      caption: caption === null ? null : spansOf(caption.text, typeset),
      widthPx: embed.widthPx,
    },
    next: caption === null ? index + 1 : index + 2,
  };
}

/**
 * The items of one list at `depth`, with whatever hangs under each of them.
 *
 * A token deeper than `depth` belongs to the item above it, a token at `depth`
 * with a different marker starts a different list, and anything shallower ends
 * this one. That rule is the whole of what lets a numbered NNFC step carry two
 * screenshots and a run of bullets without this caller knowing it does.
 */
function listAt(
  tokens: readonly Token[],
  index: number,
  depth: number,
  typeset: Typeset,
): { readonly block: Block; readonly next: number } {
  const first = tokens[index];
  if (first.kind !== "item") throw new Error("listAt was not given an item");
  const marker = first.marker;
  const items: ListItem[] = [];
  let at = index;
  while (at < tokens.length) {
    const token = tokens[at];
    if (token.kind !== "item" || token.depth !== depth || token.marker !== marker) break;
    const nested = childrenAt(tokens, at + 1, depth + 1, typeset);
    items.push({ spans: spansOf(token.text, typeset), children: nested.blocks });
    at = nested.next;
  }
  return { block: { kind: "list", marker, items }, next: at };
}

/** Everything indented under one list item: its own screenshots, and its sub-list. */
function childrenAt(
  tokens: readonly Token[],
  index: number,
  depth: number,
  typeset: Typeset,
): { readonly blocks: readonly Block[]; readonly next: number } {
  const blocks: Block[] = [];
  let at = index;
  while (at < tokens.length) {
    const token = tokens[at];
    if (token.kind === "embed" && token.depth >= depth) {
      const figure = figureAt(tokens, at, typeset);
      blocks.push(figure.block);
      at = figure.next;
      continue;
    }
    if (token.kind === "item" && token.depth >= depth) {
      const nested = listAt(tokens, at, token.depth, typeset);
      blocks.push(nested.block);
      at = nested.next;
      continue;
    }
    break;
  }
  return { blocks, next: at };
}

/** Every `|` line in a contiguous run, with the alignment line dropped and the first row kept apart. */
function tableAt(
  tokens: readonly Token[],
  index: number,
  document: string,
  typeset: Typeset,
): { readonly block: Block; readonly next: number } {
  const rows: TableRow[] = [];
  let at = index;
  while (at < tokens.length) {
    const token = tokens[at];
    if (token.kind !== "row") break;
    at += 1;
    if (token.cells.every((cell) => ALIGNMENT_CELL.test(cell))) continue;
    rows.push(token.cells.map((cell) => spansOf(cell, typeset)));
  }
  const [header, ...body] = rows;
  if (header === undefined) refuse(document, tokens[index].line, "a table with no rows a reader can see.");
  return { block: { kind: "table", header, rows: body }, next: at };
}

function sourceBlocksOf(
  tokens: readonly Token[],
  document: string,
  typeset: Typeset,
): readonly SourceBlock[] {
  const blocks: SourceBlock[] = [];
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at];
    switch (token.kind) {
      case "blank":
        at += 1;
        break;
      case "rule":
        blocks.push({ kind: "rule" });
        at += 1;
        break;
      case "heading":
        blocks.push({ kind: "heading", level: token.level, spans: spansOf(token.text, typeset) });
        at += 1;
        break;
      case "paragraph":
        blocks.push({ kind: "paragraph", spans: spansOf(token.text, typeset) });
        at += 1;
        break;
      case "formula":
        blocks.push({ kind: "formula", tex: token.tex, html: typeset(token.tex, true) });
        at += 1;
        break;
      case "quote": {
        const lines: string[] = [];
        while (at < tokens.length) {
          const line = tokens[at];
          if (line.kind !== "quote") break;
          lines.push(line.text);
          at += 1;
        }
        blocks.push({ kind: "quote", spans: spansOf(lines.join(" "), typeset) });
        break;
      }
      case "row": {
        const table = tableAt(tokens, at, document, typeset);
        blocks.push(table.block);
        at = table.next;
        break;
      }
      case "embed": {
        const figure = figureAt(tokens, at, typeset);
        blocks.push(figure.block);
        at = figure.next;
        break;
      }
      case "item": {
        const list = listAt(tokens, at, token.depth, typeset);
        blocks.push(list.block);
        at = list.next;
        break;
      }
      case "caption":
        refuse(document, token.line, "a caption line with no embed in front of it.");
    }
  }
  return blocks;
}

/* --------------------------------------------------------------- stripping */

/**
 * The marks the owner and I leave for each other, which must not reach a reader.
 *
 * `공통 머리말` opens the header quote on every document, naming the
 * conventions file. `관리자가 등록한` opens the placeholder under a
 * `사용 가능한 …` heading, and both halves of that pair go: `/steps/<type>`
 * already draws the real catalog under its own 고를 수 있는 항목 heading, so
 * keeping the placeholder would print one list twice on one page. The chip prep
 * document's `## 사용 가능한 기판 목록` carries a paragraph after that quote which
 * is real content, so the rule drops the heading and the quote and never a
 * section, which is why it is two rules rather than a span of lines.
 *
 * `⬜` opens a paragraph standing in for lab content nobody has written yet.
 * `[검수]` marks a sentence written from general knowledge for the owner to
 * check, and only the mark goes; the sentence beside it is the document.
 *
 * `구현 메모` opens the section where the owner and I argue about how to build
 * this, and it runs to the end of the file, so it is cut before parsing rather
 * than filtered after. The chip prep document's `## 옮긴 내용` sits inside that
 * tail and goes with it.
 *
 * A SECTION RULE GOES UNDRAWN AND THAT IS THE ONE SILENT DROP HERE. Every
 * document carries a `---` under the title, the ones with an implementation-notes
 * tail carry one above it, and resist coating carries a third inside that tail,
 * which is cut before parsing. They are the author's own margins; every heading
 * on the page already separates what follows it, so none of them leaves a
 * rule a reader would miss and the renderer has no kind for one. A `---` added
 * mid-document later would also go undrawn.
 */
/**
 * Exported for the translation check, which skips the same lines this strips:
 * a translation keeps every one of these marks in Korean, as written, so one set
 * of marks reads both languages' documents.
 */
export const HEADER_QUOTE = "공통 머리말과 표시 규약은";
export const CATALOG_PLACEHOLDER_QUOTE = "관리자가 등록한";
export const CATALOG_HEADING = "사용 가능한";
export const REVIEW_MARK = "[검수]";
const IMPLEMENTATION_NOTES = /^#{2,3} 구현 메모/;
const DRAFT_SUFFIX = /\s*초안$/;
export const UNWRITTEN = "⬜";

/**
 * Drops the review mark and the space it leaves behind, keeping the sentence it
 * marked. The mark is written `**[검수]**`, so it arrives here as a `strong` span
 * of its own.
 */
export function withoutReviewMark(spans: readonly Span[]): readonly Span[] {
  const marked = spans.findIndex((span) => span.kind === "strong" && textOf([span]).trim() === REVIEW_MARK);
  if (marked === -1) return spans;
  const after = spans[marked + 1];
  const trimmed =
    after !== undefined && after.kind === "text"
      ? [...spans.slice(0, marked), { kind: "text" as const, text: after.text.trimStart() }, ...spans.slice(marked + 2)]
      : [...spans.slice(0, marked), ...spans.slice(marked + 1)];
  return withoutReviewMark(trimmed.filter((span) => !(span.kind === "text" && span.text === "")));
}

/**
 * A list item's own sentence with the review mark off it.
 *
 * A BULLET CARRIES THAT MARK AS READILY AS A PARAGRAPH AND ONLY THE PARAGRAPH
 * USED TO BE SWEPT. Measured on `docs/etch/step-descriptions.md`, which holds two
 * of them under 측정, so the mark reached `allTextOf` and would have reached the
 * page the day that document shipped, which is this commit. The old sweep ran
 * over the four documents shipped then and could not see it. `children` is
 * figures and nested lists, which is all `childrenAt` builds, so the recursion
 * is only over the lists.
 */
function itemWithoutReviewMark(item: ListItem): ListItem {
  return {
    spans: withoutReviewMark(item.spans),
    children: item.children.map((child) =>
      child.kind === "list" ? { ...child, items: child.items.map(itemWithoutReviewMark) } : child,
    ),
  };
}

/**
 * The parser's blocks as the renderer's, with the authoring marks gone.
 *
 * A quote that is neither of the two known ones is a refusal and not a silent
 * drop. The renderer has no quote to draw, so a document that grew one has to
 * refuse rather than lose a paragraph on the page.
 */
function stripped(blocks: readonly SourceBlock[], document: string): readonly Block[] {
  const kept: Block[] = [];
  for (const block of blocks) {
    switch (block.kind) {
      case "rule":
        break;
      case "quote": {
        const text = textOf(block.spans);
        if (!text.startsWith(HEADER_QUOTE) && !text.startsWith(CATALOG_PLACEHOLDER_QUOTE)) {
          throw new Error(`${document}: a quote the page cannot draw: ${text.slice(0, 40)}`);
        }
        break;
      }
      case "heading":
        if (!textOf(block.spans).startsWith(CATALOG_HEADING)) {
          kept.push({ kind: "heading", level: block.level, spans: withoutReviewMark(block.spans) });
        }
        break;
      case "paragraph":
        if (!textOf(block.spans).startsWith(UNWRITTEN)) {
          kept.push({ kind: "paragraph", spans: withoutReviewMark(block.spans) });
        }
        break;
      case "list":
        kept.push({ kind: "list", marker: block.marker, items: block.items.map(itemWithoutReviewMark) });
        break;
      default:
        kept.push(block);
    }
  }
  return kept;
}

/* -------------------------------------------------------------------- parse */

/**
 * A FORMULA KaTeX REFUSES STOPS THIS, AND THAT IS THE POINT OF THE WRAPPER.
 * `typesetTex` passes `throwOnError`, so a `\fraq` typo throws out of the middle
 * of the walk with KaTeX's own message, which quotes the offending source and
 * marks the character it gave up on. What that message cannot say is which of
 * document it came from, so this adds it and re-throws. The throw comes
 * out of the request that read the file, so the page refuses rather than drawing
 * a formula as a blank, and `npm run docs:check-step-descriptions` is where the
 * owner meets it first. There is no generator left to stop, because 3625045
 * deleted it when the prose left git.
 *
 * It names the document and not the line, which the refusals above all do. The
 * line would have to be threaded to every `spansOf` call to be available here,
 * and KaTeX's own message already quotes the formula, which is a thing the owner
 * can search the file for.
 */
export function parseStepDescription(
  markdown: string,
  stepType: DescribedStepType,
  typeset: Typeset,
  lang: Lang = "ko",
): StepDescription {
  const document = documentFileOf(stepType, lang);
  const { title, body } = documentBodyOf(markdown, document);
  const tokens: Token[] = body.map(({ line, raw }) => ({ ...tokenBodyOf(raw, document, line), line }));
  const guarded = (tex: string, display: boolean) => {
    try {
      return typeset(tex, display);
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error);
      throw new Error(`${document}: ${said}`);
    }
  };
  return {
    stepType,
    lang,
    title: title.raw.slice(2).trim().replace(DRAFT_SUFFIX, ""),
    blocks: stripped(sourceBlocksOf(tokens, document, guarded), document),
  };
}

/** One line of a document beside its 1-based number in the file. */
export interface NumberedLine {
  readonly line: number;
  readonly raw: string;
}

/**
 * The title line and the lines a reader can get, which run from the title to the
 * implementation notes. Exported so the translation checks read exactly the
 * lines the parser does.
 */
export function documentBodyOf(
  markdown: string,
  document: string,
): { readonly title: NumberedLine; readonly body: readonly NumberedLine[] } {
  const lines = markdown.split("\n");
  const titleIndex = lines.findIndex((line) => line.startsWith("# "));
  if (titleIndex === -1) refuse(document, 1, "no `# ` title line.");
  const afterTitle = lines
    .slice(titleIndex + 1)
    .map((raw, index) => ({ line: titleIndex + index + 2, raw }));
  const notesIndex = afterTitle.findIndex(({ raw }) => IMPLEMENTATION_NOTES.test(raw));
  return {
    title: { line: titleIndex + 1, raw: lines[titleIndex] },
    body: notesIndex === -1 ? afterTitle : afterTitle.slice(0, notesIndex),
  };
}

/* ------------------------------------------------------ what the page needs */

function figuresIn(blocks: readonly Block[]): readonly FigureBlock[] {
  return blocks.flatMap((block) => {
    if (block.kind === "figure") return [block];
    if (block.kind === "list") return block.items.flatMap((item) => figuresIn(item.children));
    return [];
  });
}

/**
 * Every file one document embeds, in the order it embeds them and without
 * repeats.
 *
 * A NAME IS ONLY MEANINGFUL BESIDE ITS STEP TYPE. The owner files these by
 * dropping a picture into `docs/<type>/`, which is also how an Obsidian embed
 * resolves, so the folder is the unit and two folders may hold one spelling.
 * Measured today: `emc_14.jpg` is in `docs/resist_coating/` and
 * `docs/ebeam_litho/` and the two are byte-identical, which is a copy the owner
 * made rather than a fact anything holds. Either one can be replaced on its own.
 *
 * Derived rather than stored, so the photo route's closed registry and the page's
 * own `<img>` tags cannot name different files.
 */
export function photoNamesOf(description: StepDescription): readonly string[] {
  return [...new Set(figuresIn(description.blocks).map((figure) => figure.file))];
}

/**
 * Every file one document offers for download, in reading order and without
 * repeats.
 *
 * THE REGISTRY IS THE DOCUMENT AND IS NOT WRITTEN DOWN, which is
 * `photoNamesOf`'s own argument and lib/beta/step-photos.ts spells it out. A
 * hand-kept list would be a second answer to what the document links, and it
 * would be wrong the first time the owner wrote another `[[…]]`.
 *
 * It walks `allSpansOf` rather than the blocks, which is the half a photo
 * registry does not need: a figure is a block and a download is a run, so one
 * can sit in a paragraph, a list item, a table cell, a heading or a caption,
 * and a sweep that only read paragraphs would serve a 404 from whichever of
 * those the owner used next.
 */
export function attachmentNamesOf(description: StepDescription): readonly string[] {
  return [
    ...new Set(
      allSpansOf(description).flatMap((span) => (span.kind === "attachment" ? [span.file] : [])),
    ),
  ];
}

/** One `[[…]]` download, which the two questions below hand back rather than describe. */
export type AttachmentSpan = Extract<Span, { kind: "attachment" }>;

/**
 * The download a run consists of, which is what the page draws as a control
 * rather than as a word in a sentence.
 *
 * THE ONE SPELLING OF THE RULE, for `headingSlug`'s reason. The renderer asks it
 * to decide what to draw and scripts/check-step-descriptions.ts asks it, through
 * `inlineAttachmentsOf` below, to refuse what the renderer has no control for. A
 * second reading of "alone in its paragraph" would be a document the gate passes
 * and the page draws as the other shape.
 *
 * WHITESPACE AROUND IT COUNTS AS ALONE, AND NOTHING ELSE DOES. `spansOf` drops
 * an empty text run but keeps a run of spaces, and the trailing end of the line
 * is the one place such a run can come from here. A leading space is refused as
 * an indent by `tokenBodyOf`, and a paragraph is one line. So a stray space
 * after the brackets, which is a thing no author sees in Obsidian, cannot change
 * what the page draws.
 */
export function soleAttachmentOf(spans: readonly Span[]): AttachmentSpan | null {
  let found: AttachmentSpan | null = null;
  for (const span of spans) {
    if (span.kind === "attachment") {
      if (found !== null) return null;
      found = span;
      continue;
    }
    if (!(span.kind === "text" && span.text.trim() === "")) return null;
  }
  return found;
}

/**
 * Every download a document writes inside a run of something else, which is the
 * one shape the page has no control for.
 *
 * A DOWNLOAD IS A CONTROL NOW AND A CONTROL IS A BLOCK, which is what makes this
 * sweep worth running. The row the page draws for a download is a `<div>`, and a
 * `<div>` inside a `<p>` is markup a browser re-parses, so the renderer draws
 * one only for a paragraph this question answers for. An attachment written
 * mid-sentence, in a heading, in a list item, in a table cell or in a caption
 * therefore stays an inline link, and the page splits into the two shapes the
 * owner asked be made one. The gate is the authoring side of that. The author's
 * fix is to put the download on a line of its own, and the renderer keeps the
 * inline arm so that a document on the box in front of the gate still draws.
 *
 * It walks the blocks rather than `allSpansOf`, because the position is the
 * whole question and a flat run of spans has thrown it away.
 */
export function inlineAttachmentsOf(description: StepDescription): readonly AttachmentSpan[] {
  return inlineAttachmentsIn(description.blocks);
}

function inlineAttachmentsIn(blocks: readonly Block[]): readonly AttachmentSpan[] {
  return blocks.flatMap((block) => {
    switch (block.kind) {
      case "paragraph":
        return soleAttachmentOf(block.spans) === null ? attachmentsIn(block.spans) : [];
      case "heading":
        return attachmentsIn(block.spans);
      case "list":
        return block.items.flatMap((item) => [
          ...attachmentsIn(item.spans),
          ...inlineAttachmentsIn(item.children),
        ]);
      case "table":
        return [block.header, ...block.rows].flatMap((row) => row.flatMap(attachmentsIn));
      case "figure":
        return attachmentsIn(block.caption ?? []);
      case "formula":
        return [];
    }
  });
}

function attachmentsIn(spans: readonly Span[]): readonly AttachmentSpan[] {
  return spans.flatMap((span) => (span.kind === "attachment" ? [span] : []));
}

/** Every inline run in one document, in reading order, which is what the sweeps over a document read. */
export function allSpansOf(description: StepDescription): readonly Span[] {
  return spansIn(description.blocks);
}

function spansIn(blocks: readonly Block[]): readonly Span[] {
  return blocks.flatMap((block) => {
    switch (block.kind) {
      case "heading":
      case "paragraph":
        return block.spans;
      case "list":
        return block.items.flatMap((item) => [...item.spans, ...spansIn(item.children)]);
      case "table":
        return [block.header, ...block.rows].flatMap((row) => row.flatMap((cell) => cell));
      case "figure":
        return block.caption ?? [];
      case "formula":
        return [];
    }
  });
}

/** Every run of text in one document, which is what the check script greps for authoring marks. */
export function allTextOf(description: StepDescription): string {
  const headings = description.blocks.flatMap((block) =>
    block.kind === "formula" ? [block.tex] : [],
  );
  return [description.title, textOf(spansIn(description.blocks)), ...headings].join("\n");
}

/* -------------------------------------------- the check across documents */

/** One `(ref:…#…)` that resolves to no heading, and the document that wrote it. */
export interface UnresolvedAnchor {
  /** The folder name, so a message can name `docs/<name>/step-descriptions.md`. */
  readonly from: string;
  readonly href: string;
}

/**
 * Every anchor in a set of documents that lands on no heading any of them
 * publishes.
 *
 * AN ANCHOR THAT LANDS NOWHERE IS SILENT. A `(ref:<type>#<제목>)` link whose
 * heading the author later renamed still renders, still looks right and still
 * navigates. It just stops scrolling, and nothing short of clicking it says so.
 * The off-site addresses the documents carry stay plain text by design, so a
 * link here is always one of ours and always checkable.
 *
 * TAKES THE SET RATHER THAN READING THE DISK, so one implementation answers for
 * the owner's six documents in scripts/check-step-descriptions.ts and for a pair
 * of fixtures in the suite. The map is keyed on the folder name because that is
 * the key `LINK_TARGETS` resolves to a route, which is also how 식각 and CVD are
 * checked while they are being written rather than on the day they ship.
 */
export function unresolvedAnchors(
  documents: ReadonlyMap<string, StepDescription>,
): readonly UnresolvedAnchor[] {
  const published = new Map(
    [...documents].map(([name, doc]) => [
      `/steps/${name}`,
      new Set(
        doc.blocks.flatMap((block) => (block.kind === "heading" ? [headingSlug(textOf(block.spans))] : [])),
      ),
    ]),
  );
  return [...documents].flatMap(([name, doc]) =>
    allSpansOf(doc).flatMap((span) => {
      if (span.kind !== "link") return [];
      const hash = span.href.indexOf("#");
      if (hash === -1) return [];
      const known = published.get(span.href.slice(0, hash));
      if (known !== undefined && known.has(span.href.slice(hash + 1))) return [];
      return [{ from: name, href: span.href }];
    }),
  );
}

/**
 * The sections a reader opens rather than scrolls past, named out loud.
 *
 * WHY A TABLE AND NOT A PATTERN. The first section the owner asked to fold was
 * the NNFC wafer dicing procedure, which is eight numbered steps and six
 * screenshots sitting between the substrate list and the 22 mm rationale. A
 * reader who came to pick a substrate scrolls past all of it. The tempting
 * cheap rule is to match the heading text, `의뢰하는 법`, and the CVD entry
 * below now matches it too, which makes the temptation worse rather than the
 * rule right. Two samples are still not a convention, and a pattern that
 * guessed would fold a section nobody asked to fold the first time somebody
 * writes those words in another sense.
 *
 * A RENAME IS LOUD RATHER THAN SILENT. The owner edits the markdown in
 * Obsidian, so a heading can change under this table at any time, and the
 * failure of a stale entry is a section that quietly stops folding. The entry
 * is gated by `npm run docs:check-step-descriptions`, which asks that every
 * heading named here is a heading of the document it names. The suite cannot
 * ask it any more, because the documents left git and a check on a file that is
 * not there is no check at all.
 *
 * THREE ENTRIES, AND THE CATEGORY IS WHAT THEY SHARE. Commission procedures are
 * a category the owner named on 12-02, 칩 준비 → 웨이퍼 다이싱, CVD → LPCVD와
 * PECVD, 칩 다이싱 → 마크 기준 다이싱. The CVD one is nine numbered steps and six
 * screenshots sitting under the slot section, and it joined on 12-11 when that
 * document shipped. 칩 다이싱 is still ⬜ and joins when it is written. Etch has
 * no commission procedure of its own. Its 의뢰하면 식각까지 함께 갑니다 is three
 * lines sending a reader to the e-beam document, which is nothing to fold.
 *
 * 포토마스크 주문 IS THE THIRD AND IS AN ORDER RATHER THAN A COMMISSION, which
 * widens the category by one step rather than breaking it. It is five `###`
 * subsections and four screenshots of a vendor's spreadsheet, placed between
 * the process parameters and the recipe lists, and a reader who came to pick a
 * recipe scrolls past all of it. The difference from the other two is only who
 * the work goes out to, a facility this lab books slots at or an outside
 * supplier the owner mails a form to. What a reader skips is the same shape
 * either way.
 *
 * A ROW IS REQUIRED AND MAY BE EMPTY, because the record is keyed on every
 * described type. The five empty rows say the owner looked and found nothing a
 * reader skips, which is a different statement from a row nobody wrote.
 *
 * EACH ROW NAMES THE HEADING IN BOTH LANGUAGES, because an English document's
 * heading is its translation's words. The English ones are fixed in the brief
 * the translators work from, so a translation cannot rename one by accident.
 */
export const FOLDED_SECTIONS: Readonly<Record<DescribedStepType, Readonly<Record<Lang, readonly string[]>>>> = {
  chip_prep: { ko: ["NNFC에 웨이퍼 다이싱 의뢰하는 법"], en: ["How to request wafer dicing from NNFC"] },
  cleaning: { ko: [], en: [] },
  resist_coating: { ko: [], en: [] },
  photolitho: { ko: ["포토마스크 주문"], en: ["Ordering a photomask"] },
  ebeam_litho: { ko: [], en: [] },
  etch: { ko: [], en: [] },
  cvd: { ko: ["NNFC에 LPCVD·PECVD 의뢰하는 법"], en: ["How to request LPCVD and PECVD from NNFC"] },
  // Nothing goes out to anybody here, which is the category the three entries
  // above share. Every section of the deposition document is either the physics
  // a reader came for or the boxes they are about to fill, and its one long
  // stretch, the three machines under 금속이 증기가 되어 칩에 쌓입니다, is
  // `###` subsections rather than a `##` section and so is not foldable at all.
  metal_deposition: { ko: [], en: [] },
  // The same category as the three above: a section that tells a reader how to
  // send work out of the lab, which they read once and then stop needing. The
  // rest of the dicing document is what a mark is and how to draw one, and a
  // designer re-reads that every time they lay out a chip.
  dicing: { ko: ["NNFC에 칩 다이싱 의뢰하는 법"], en: ["How to request chip dicing from NNFC"] },
  // The one document with nothing going out to anybody: the lab owns this
  // tool, so 장비 현황 is a status line rather than a procedure, and it is
  // three sentences long.
  cmp: { ko: [], en: [] },
  // The only document that is not about one process. 기타 is the box a step goes
  // in when it fits none of the other ten, so this document grows a section per
  // process the lab starts doing, and each of those is what a reader opens or
  // skips. The two sections around them, what the box is for and what to type in
  // it, are the page itself and stay open.
  //
  // So this row grows where the other ten do not, and it is the one row where
  // forgetting is silent: `staleFoldsIn` fails a name here that no longer heads a
  // section, and nothing fails a section that was never named. A new process in
  // 기타 means a line here.
  // The Korean heading is already English, so a translation keeps it as it is.
  custom: { ko: ["fs-laser writing"], en: ["fs-laser writing"] },
};

/** A folded section's heading and the blocks under it, or one block that stands on its own. */
export type DocumentRun =
  | { readonly kind: "block"; readonly block: Block }
  | { readonly kind: "folded"; readonly title: string; readonly blocks: readonly Block[] };

/**
 * Groups a document's flat block stream into what the page draws.
 *
 * THE STREAM IS FLAT AND A SECTION IS NOT A NODE IN IT, which is the whole
 * reason this function exists. A `##` heading is a block beside its paragraphs
 * rather than a parent of them, so a folded section is the run from that
 * heading to the next `##` or the end. Nesting the model instead would change
 * every block the generator writes and every assertion that reads one, to say
 * something only the renderer asks.
 *
 * A `###` INSIDE A FOLDED SECTION STAYS INSIDE IT. Only level 2 closes a run,
 * because level 3 is a subsection of the thing being folded.
 *
 * The title is the heading's plain text rather than its spans. A fold's control
 * is a button, and a button carrying bold or a formula would be a label whose
 * accessible name no longer matches what a reader sees.
 */
export function documentRuns(
  blocks: readonly Block[],
  stepType: DescribedStepType,
  lang: Lang,
): readonly DocumentRun[] {
  const folded = FOLDED_SECTIONS[stepType][lang];
  const runs: DocumentRun[] = [];
  let open: { title: string; blocks: Block[] } | null = null;

  for (const block of blocks) {
    const opensFold =
      block.kind === "heading" && block.level === 2 && folded.includes(plainText(block.spans));
    if (block.kind === "heading" && block.level === 2 && open !== null) {
      runs.push({ kind: "folded", title: open.title, blocks: open.blocks });
      open = null;
    }
    if (opensFold && block.kind === "heading") {
      open = { title: plainText(block.spans), blocks: [] };
      continue;
    }
    if (open !== null) {
      open.blocks.push(block);
      continue;
    }
    runs.push({ kind: "block", block });
  }
  if (open !== null) runs.push({ kind: "folded", title: open.title, blocks: open.blocks });
  return runs;
}

/** A heading's words with no markup, which is what a button's accessible name can be. */
function plainText(spans: readonly Span[]): string {
  return spans.map((span) => (span.kind === "text" ? span.text : "")).join("");
}
