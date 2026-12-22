import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { STEP_ATTACHMENT_DIRECTORY } from "../apps/web/lib/beta/step-attachment-directory";
import { STEP_PHOTO_DIRECTORY } from "../apps/web/lib/beta/step-photo-directory";
import { isServableAttachmentName } from "../apps/web/lib/beta/step-attachments";
import {
  DESCRIBED_STEP_TYPES,
  FOLDED_SECTIONS,
  allSpansOf,
  allTextOf,
  attachmentNamesOf,
  documentFileOf,
  inlineAttachmentsOf,
  parseStepDescription,
  photoNamesOf,
  textOf,
  unresolvedAnchors,
  type DescribedStepType,
  type StepDescription,
} from "../apps/web/lib/beta/step-description-markup";
import { typesetTex } from "../apps/web/lib/beta/step-description-math";
import { stepDescriptionPath } from "../apps/web/lib/beta/step-descriptions";
import {
  danglingEnglishAnchors,
  outlineMismatches,
  strayHangul,
  type TranslatedDocument,
} from "../apps/web/lib/beta/step-description-translation";
import type { Lang } from "../apps/web/lib/i18n";

/**
 * Reads every `docs/<type>/step-descriptions.md` on this box, checks it, and
 * exits non-zero on a problem.
 *
 * THIS IS WHAT THE GENERATOR WAS. `npm run docs:step-descriptions` used to parse
 * the four documents shipped then, typeset their formulas and write a module
 * that step-descriptions.test.ts then held against a fresh render, so a broken
 * document was a red commit. The documents are gitignored now, because they are
 * the lab's own teaching material and this repository is public, and a suite
 * check against a file a fresh clone does not have is not a check at all. The
 * gate therefore moved here, to the box that holds the documents, and the suite
 * keeps only what it can prove on fixtures of its own.
 *
 * IT READS THE DIRECTORY WHERE THE SITE READS A LIST, AND THAT INVERSION IS THE
 * POINT. `DESCRIBED_STEP_TYPES` is a written list so that a draft dropped into
 * `docs/` cannot reach the site by existing. A draft still has to be checked
 * while it is being written, which is the half the old gate never did: measured
 * on first run, `docs/etch/step-descriptions.md` carried two `**[검수]**` marks
 * on list items that the strip rule only ever applied to paragraphs, and that
 * document has since shipped with the marks gone.
 *
 * NOT EVERY FOLDER HERE IS A MEMBER, which is what the inversion is worth.
 * Measured on 12-13: nine documents on the box, seven of them in
 * DESCRIBED_STEP_TYPES, and `dicing` and `metal_deposition` drafts that this
 * script checks and no reader can reach.
 *
 * WHAT A PARSE ALREADY ANSWERS, so nothing below repeats it. A heading level the
 * page cannot draw, a quote that is not one of the two it knows, a caption line
 * with no embed in front of it, an embed naming a folder or a `..`, a
 * space-indented line, a `(ref:…)` key with no route behind it, an `[[…]]`
 * download naming a folder or a `..`, and a formula KaTeX refuses. Every one of
 * those is a refusal naming the document and usually the line, and
 * step-description-markup.ts holds the argument for each.
 *
 * THE ANCHOR REFUSAL ONLY REACHES A LINK THAT BECAME ONE, which is why
 * `UNDRAWN_MARKUP` below exists. A `(ref:…)` the bold arm swallowed never
 * becomes a link span, so neither the parse nor `unresolvedAnchors` has anything
 * to object to and the characters go to the reader.
 *
 * WHAT IT DELIBERATELY DOES NOT ASSERT IS A COUNT. The photo and formula figures
 * are printed for the operator to read against deploy/README.md's own table,
 * because the owner adds a screenshot by dropping a file into an Obsidian folder
 * and a count pinned in this file would make that an error to be edited away.
 * The bytes themselves are placed separately and are not under `docs/` on the
 * serving box at all.
 *
 * A DOWNLOAD IS THE ONE PLACE IT DOES CHECK FOR BYTES, and the asymmetry with
 * the photos is deliberate. A photo whose bytes are missing is a broken picture
 * in the middle of a page a reader can still use, and there are fifty-seven of
 * them placed by one `rsync` or by hand. A download is the whole of what its link offers,
 * so an unplaced one is a link that looks right, navigates, and answers 404,
 * which is the failure nothing short of clicking it finds. There are two of them
 * today, the photomask order form and the dicing mark, so the check costs two
 * `existsSync` calls.
 *
 * A DOWNLOAD IS ALSO THE ONE PLACE IT CHECKS A POSITION. The page draws a line
 * that holds nothing but a download as the control the owner chose and has no
 * such control for one written inside a sentence, so where the brackets sit
 * decides which of two shapes a reader gets. `inlineAttachmentsIn` below holds
 * that argument.
 *
 * AN ENGLISH TRANSLATION GETS EVERY CHECK THE KOREAN DOES AND THREE MORE, from
 * lib/beta/step-description-translation.ts: the outline matches the Korean
 * document's, no Hangul reaches a reader, and every anchor lands on a heading
 * of the document an English reader of the target gets. `--root <dir>` and
 * `--data <dir>` point the run at another documents folder and data root, so a
 * translation can be checked before it is placed.
 */

/** Where the owner authors. The app resolves the same folder off `process.cwd()`, which is `apps/web` there. */
const rootFlag = process.argv.indexOf("--root");
const DOCS =
  rootFlag === -1 ? path.resolve(import.meta.dirname, "../docs") : path.resolve(process.argv[rootFlag + 1] ?? "");

/** The data root the two folders below hang off, which `--data <dir>` moves for a run against a scratch copy. */
const dataFlag = process.argv.indexOf("--data");
const DATA =
  dataFlag === -1 ? path.resolve(import.meta.dirname, "../data") : path.resolve(process.argv[dataFlag + 1] ?? "");

/** Where the operator places the files those documents link, one directory per step type. */
const ATTACHMENTS = path.join(DATA, STEP_ATTACHMENT_DIRECTORY);

/** Where the operator places the figures those documents embed, one directory per step type. */
const PHOTOS = path.join(DATA, STEP_PHOTO_DIRECTORY);

const AUTHORING_MARKS = ["[검수]", "⬜", "구현 메모", "초안", "옮긴 내용"];
const CATALOG_PLACEHOLDERS = ["사용 가능한", "관리자가 등록한"];

/**
 * Markup that reached a reader as its own characters, which is the one failure a
 * parse cannot report because nothing refused.
 *
 * MEASURED, AND IT IS THE BOLD ARM THAT DOES IT. `INLINE` puts the strong arm
 * before the link arm and `matchAll` scans left to right, so a `(ref:…)` written
 * inside a `**…**` run is eaten whole: the span comes back `strong` and its text
 * is the literal `[레지스트 도포](ref:resist_coating)`. A link inside bold yields
 * zero link spans, and `unresolvedAnchors` can only inspect the link spans that
 * exist, so the anchor half of this file passed a document that would have put
 * raw markup on the page. A draft of the metal deposition document had one.
 *
 * A STRING MATCH RATHER THAN A SECOND PARSER. The author's fix is to move the
 * link outside the bold, so what the message has to do is name the document and
 * say the markup survived; working out which arm swallowed it is this docblock's
 * job and not the runtime's.
 *
 * `[[` IS HERE FOR THE SAME DEFECT IN THE SAME ARM. A `[[양식.xlsx|…]]`
 * download written inside a `**…**` run comes back as one `strong` span holding
 * the literal brackets, so the registry sees no attachment and a reader sees
 * the markup. It also catches an `![[…]]` embed written inside a table cell,
 * which the parser reads as prose rather than as a figure and which therefore
 * reaches the page as its own characters too. Measured against all nine
 * documents on the box, neither shape is in any of them today.
 */
const UNDRAWN_MARKUP = ["(ref:", "[["];

/** One document's verdict, and the figures the report prints beside it. */
interface Checked {
  /** The folder name, which is also the step type for every document the site ships. */
  readonly name: string;
  readonly lang: Lang;
  readonly description: StepDescription | null;
  readonly problems: readonly string[];
  readonly photos: number;
  readonly attachments: number;
  readonly inlineFormulas: number;
  readonly displayFormulas: number;
}

function documentFolders(): readonly string[] {
  return readdirSync(DOCS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(stepDescriptionPath(DOCS, name, "ko")))
    .sort();
}

/**
 * The marks the owner and I leave for each other, against the text a reader gets
 * rather than against the file, because a mark the strip rules missed is a mark
 * on the screen and a mark they caught is nobody's business.
 */
function authoringMarksIn(description: StepDescription): readonly string[] {
  const text = allTextOf(description);
  const found = [
    ...AUTHORING_MARKS,
    "{{admin",
    ...CATALOG_PLACEHOLDERS,
    ...UNDRAWN_MARKUP,
  ].filter((mark) => text.includes(mark));
  return found.map((mark) => `a reader would see \`${mark}\`.`);
}

/**
 * Every formula's markup, which is the half a count cannot see.
 *
 * A FORMULA WHOSE `html` CAME BACK EMPTY LEAVES THE COUNT RIGHT AND THE PAGE
 * BLANK, and that is what the owner asked be impossible to ship: 17개 중 하나가
 * 조용히 빈칸이 되면 아무도 모릅니다. `katex-mathml` is checked beside the visual
 * half on purpose, because it is what a screen reader is given and a run that
 * dropped it would be a page that still looks right.
 */
function untypesetFormulasIn(description: StepDescription): readonly string[] {
  const inline = allSpansOf(description).flatMap((span) =>
    span.kind === "math" && !(span.html.includes('class="katex"') && span.html.includes("katex-mathml"))
      ? [`\`$${span.tex}$\` is not KaTeX's markup.`]
      : [],
  );
  const display = description.blocks.flatMap((block) =>
    block.kind === "formula" &&
    !(block.html.includes('class="katex-display"') && block.html.includes("katex-mathml"))
      ? [`\`$$${block.tex}$$\` is not KaTeX's markup.`]
      : [],
  );
  return [...inline, ...display];
}

/**
 * Every `[[…]]` download against the two things that have to be true of it: a
 * name the route can serve, and bytes an operator placed for it.
 *
 * RESOLVED OFF THIS FILE AND NOT OFF THE CWD, the way `DOCS` above is and for a
 * sharper version of its reason. lib/beta/storage.ts builds the same path off
 * `DB_PATH` relative to `process.cwd()`, which is `apps/web` under the service
 * and the repository root here, and that module reaches `@/lib/db`, which no
 * tsconfig on this path resolves. So the directory name is imported and the
 * anchor is this file. lib/beta/step-attachment-directory.ts says so beside the
 * constant.
 *
 * THE EXTENSION IS ASKED BEFORE THE DISK, because a placed file whose extension
 * has no row in the route's content-type table is a link that draws, passes an
 * `existsSync`, and 404s on the click. That is this check's own failure mode
 * reached through a second door, so the predicate comes from the route's module
 * rather than from a second list here.
 */
function missingAttachmentsIn(name: string, description: StepDescription): readonly string[] {
  return attachmentNamesOf(description).flatMap((file) => {
    if (!isServableAttachmentName(file))
      return [`\`${file}\` 는 내려받기 라우트가 서빙할 수 없는 확장자입니다.`];
    return existsSync(path.join(ATTACHMENTS, name, file))
      ? []
      : [`\`${file}\` 를 내려받을 바이트가 ${path.join(ATTACHMENTS, name)} 에 없습니다.`];
  });
}

/**
 * Every download written inside a run of something else, which the page cannot
 * draw as the control the owner chose.
 *
 * THE PAGE HAS ONE SHAPE FOR A DOWNLOAD AND THIS IS WHAT KEEPS IT AT ONE. A
 * line holding nothing but `[[파일|이름]]` draws as the named row with a glyph
 * beside it that /slots/notices draws, which the owner picked over the
 * underlined span the documents had, in their own words 그게 깔끔해보여. That
 * row is a `<div>`, so it cannot sit inside the `<p>` of a sentence, and an
 * attachment written mid-sentence keeps the old shape. Two shapes for one thing
 * is what this change was asked to remove, so the refusal is here, and the
 * renderer keeps its inline arm only so that a document in front of this gate
 * still draws for a reader.
 *
 * IT NAMES THE FIX RATHER THAN THE RULE, for the reason every message in this
 * file does. The author is reading it with the document open in Obsidian, and
 * what they need is the line to move and not the renderer's argument for why.
 */
function inlineAttachmentsIn(description: StepDescription): readonly string[] {
  return inlineAttachmentsOf(description).map(
    (span) =>
      `\`[[${span.file}]]\` 가 다른 글과 섞여 있습니다. 내려받기는 제 문단에 한 줄로 두세요.`,
  );
}

/**
 * The fold table against the document it names.
 *
 * A STALE ENTRY FAILS BY DOING NOTHING. `FOLDED_SECTIONS` names a heading by its
 * words and the owner renames headings in Obsidian, so the failure of a rename
 * is a section that quietly stops folding. Only a shipped type has a row, so a
 * draft folder is never asked about one, and the membership guard below is what
 * makes that true rather than the set of folders that happen to be on the box.
 */
function staleFoldsIn(name: string, description: StepDescription, lang: Lang): readonly string[] {
  if (!(DESCRIBED_STEP_TYPES as readonly string[]).includes(name)) return [];
  const headings = description.blocks.flatMap((block) =>
    block.kind === "heading" && block.level === 2 ? [textOf(block.spans)] : [],
  );
  return FOLDED_SECTIONS[name as DescribedStepType][lang]
    .filter((title) => !headings.includes(title))
    .map((title) => `FOLDED_SECTIONS names \`${title}\`, which is not a \`##\` heading here.`);
}

/**
 * Every embedded figure whose serving bytes differ from the copy beside the
 * prose. Both paths have to hold the file for a pair to be compared, so a
 * figure placed only on the serving box reports nothing.
 *
 * THIS IS NARROWER THAN A MISSING-BYTES CHECK AND THE DIFFERENCE IS THE POINT.
 * The docblock at the top of this file argues that an absent photo is a broken
 * picture in a page a reader can still use, and keeps the fifty-seven out of
 * the byte check for that reason. That argument holds and this is not it. A
 * figure whose bytes are present and wrong draws, passes every count, and shows
 * the reader a different picture from the one the caption describes, which no
 * instrument here could see.
 *
 * Measured on 2026-12-16 and the reason this exists. `docs/cmp/cmp-tool.png`
 * held the SK hynix Newsroom diagram the owner supplied and
 * `data/step-photos/cmp/cmp-tool.png` held a drawn schematic under the same
 * name. The page served the schematic for three days, this check printed 사진
 * 2장 and passed, and the owner found it by looking at the page.
 */
function divergedPhotosIn(name: string, description: StepDescription): readonly string[] {
  return photoNamesOf(description).flatMap((file) => {
    const authored = path.join(DOCS, name, file);
    const served = path.join(PHOTOS, name, file);
    if (!existsSync(authored) || !existsSync(served)) return [];
    return readFileSync(authored).equals(readFileSync(served))
      ? []
      : [`\`${file}\` 의 바이트가 ${path.join(PHOTOS, name)} 와 글 옆의 사본에서 다릅니다.`];
  });
}

function check(name: string, lang: Lang): Checked {
  const file = stepDescriptionPath(DOCS, name, lang);
  let description: StepDescription;
  try {
    // The folder name reaches every refusal, so a message names the file the
    // owner opens. The cast stays because `name` comes off a directory listing,
    // where a folder is a draft until it joins DESCRIBED_STEP_TYPES and most of
    // them are. It cannot be removed by widening the parameter either, since
    // the type is the `stepType` of the StepDescription that comes back and the
    // renderer builds photo hrefs out of that field. Here nothing reads the
    // returned field, and the one table keyed on the type, FOLDED_SECTIONS, is
    // read in staleFoldsIn above and only for a name that is a member.
    description = parseStepDescription(
      readFileSync(file, "utf8"),
      name as DescribedStepType,
      typesetTex,
      lang,
    );
  } catch (error) {
    return {
      name,
      lang,
      description: null,
      problems: [error instanceof Error ? error.message : String(error)],
      photos: 0,
      attachments: 0,
      inlineFormulas: 0,
      displayFormulas: 0,
    };
  }
  return {
    name,
    lang,
    description,
    problems: [
      ...authoringMarksIn(description),
      ...untypesetFormulasIn(description),
      ...missingAttachmentsIn(name, description),
      ...divergedPhotosIn(name, description),
      ...inlineAttachmentsIn(description),
      ...staleFoldsIn(name, description, lang),
    ],
    photos: photoNamesOf(description).length,
    attachments: attachmentNamesOf(description).length,
    inlineFormulas: allSpansOf(description).filter((span) => span.kind === "math").length,
    displayFormulas: description.blocks.filter((block) => block.kind === "formula").length,
  };
}

const folders = documentFolders();
if (folders.length === 0) {
  console.error(`${DOCS} 아래에 step-descriptions.md 가 하나도 없습니다.`);
  process.exit(1);
}

const checked = folders.map((name) => check(name, "ko"));
const parsedDocuments = new Map(
  checked.flatMap((one) => (one.description === null ? [] : [[one.name, one.description] as const])),
);
const anchors = unresolvedAnchors(parsedDocuments);

const translatedFolders = folders.filter((name) => existsSync(stepDescriptionPath(DOCS, name, "en")));
const checkedEnglish = translatedFolders.map((name) => check(name, "en"));
const sourceOf = (name: string, lang: Lang) => {
  const markdown = readFileSync(stepDescriptionPath(DOCS, name, lang), "utf8");
  return { file: documentFileOf(name, lang), markdown };
};
const translated = new Map<string, TranslatedDocument>(
  checkedEnglish.flatMap((one) =>
    one.description === null ? [] : [[one.name, { ...sourceOf(one.name, "en"), description: one.description }] as const],
  ),
);
const translationProblems = [
  ...[...translated.keys()].flatMap((name) => {
    const english = translated.get(name)!;
    return [...outlineMismatches(english, sourceOf(name, "ko")), ...strayHangul(english)];
  }),
  ...danglingEnglishAnchors(translated, parsedDocuments),
];

for (const one of [...checked, ...checkedEnglish]) {
  const shipped = (DESCRIBED_STEP_TYPES as readonly string[]).includes(one.name) ? "게시" : "초안";
  console.log(
    `${documentFileOf(one.name, one.lang)}  (${shipped})  ` +
      `사진 ${one.photos}장, 첨부 ${one.attachments}개, ` +
      `인라인 수식 ${one.inlineFormulas}개, ` +
      `디스플레이 수식 ${one.displayFormulas}개`,
  );
  for (const problem of one.problems) console.log(`  ✗ ${problem}`);
}

for (const anchor of anchors) {
  console.log(`  ✗ docs/${anchor.from}/step-descriptions.md: \`${anchor.href}\` 가 갈 제목이 없습니다.`);
}
for (const problem of translationProblems) console.log(`  ✗ ${problem}`);

const failures =
  [...checked, ...checkedEnglish].reduce((sum, one) => sum + one.problems.length, 0) +
  anchors.length +
  translationProblems.length;
if (failures === 0) {
  console.log(`\n문서 ${folders.length + checkedEnglish.length}개 모두 통과했습니다.`);
} else {
  console.error(`\n문제 ${failures}건. 위의 ✗ 줄을 보세요.`);
  process.exit(1);
}
