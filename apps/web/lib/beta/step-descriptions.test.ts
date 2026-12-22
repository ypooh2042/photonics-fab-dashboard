import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DESCRIBED_STEP_TYPES,
  FOLDED_SECTIONS,
  allSpansOf,
  allTextOf,
  attachmentNamesOf,
  documentRuns,
  headingSlug,
  inlineAttachmentsOf,
  parseStepDescription,
  photoNamesOf,
  spansOf,
  textOf,
  unresolvedAnchors,
  withoutReviewMark,
  type DescribedStepType,
  type StepDescription,
} from "./step-description-markup";
import { typesetTex } from "./step-description-math";
import { stepDescriptionOf, stepDescriptionPath } from "./step-descriptions";

/**
 * THE DOCUMENTS ARE NOT IN THIS REPOSITORY AND THE FIXTURES BELOW ARE THE WHOLE
 * REASON THIS FILE STILL GATES ANYTHING. It used to hold the four
 * `docs/<type>/step-descriptions.md` shipped then against a committed module,
 * byte for byte,
 * plus a run of assertions about what those documents say. The prose is lab
 * material and this repository is public, so it left git, and a check against a
 * file a fresh clone does not have reads green either way, which is worse than
 * no check. Every assertion about the owner's own sentences therefore moved to
 * `npm run docs:check-step-descriptions`, which runs on the box that holds them,
 * and what is left here is the parser's behaviour on documents this file writes.
 *
 * A FIXTURE IS THE SMALLEST DOCUMENT THAT SHOWS ONE RULE, and each one carries
 * the shape it is about rather than a copy of the owner's writing. Where a rule
 * was only ever exercised by one document, the comment says which.
 *
 * RESOLVED OFF THIS FILE AND NOT OFF THE CWD, for lib/beta/storage.test.ts's
 * reason: the suite runs with its cwd at the repository root while
 * `--root apps/web` is what vitest is given, and the two are not the same
 * directory.
 */
const REPO = path.resolve(import.meta.dirname, "../../../..");

const parse = (markdown: string, stepType: DescribedStepType = "cleaning"): StepDescription =>
  parseStepDescription(markdown, stepType, typesetTex);

/* ------------------------------------------------------------ the fixtures */

/**
 * The catalog pair and a real paragraph after it.
 *
 * The chip prep document is the one where the 사용 가능한 section is not only a
 * heading and a placeholder, so a rule that dropped the section rather than
 * those two blocks would silently take the sentence under them.
 */
const CATALOG = `# 표면 세정 — 상세 설명 초안

> 공통 머리말과 표시 규약은 \`docs/step-descriptions.md\`에 있습니다. **[검수]** 는 제가 일반 지식으로 쓴 문장입니다.

## 사용 가능한 세정 약품

> 관리자가 등록한 세정 약품 목록이 들어갑니다.

목록에 없는 약품을 쓰려면 담당자에게 말해 주세요.

⬜ 랩에서 실제로 쓰는 농도를 아직 못 채웠습니다.
`;

/** The NNFC procedure's shape: two screenshots and a run of bullets under one numbered step. */
const NESTED = `# 칩 준비

1. 신청 화면을 엽니다.
2. 웨이퍼를 고릅니다.
\t![[5.png]]
\t![[6.png|342]]
\t(고른 웨이퍼가 목록에 뜹니다)
\t- 두께가 다른 웨이퍼는 따로 신청합니다.
`;

/** One folded section, a `###` inside it, and a `##` after it that has to stay outside. */
const FOLDED = `# 칩 준비

## 기판 고르기

어떤 기판을 쓸지부터 정합니다.

## ${FOLDED_SECTIONS.chip_prep.ko[0]}

1. 신청 화면을 엽니다.

### 거절되는 경우

치수를 잘못 적으면 되돌아옵니다.

## 참고: 칩 크기를 22 mm로 두는 이유

한 번에 넉넉히 들어가는 치수입니다.
`;

/** A fold with nothing after it but the catalog pair, which is the CVD document's own shape. */
const FOLDED_LAST = `# 화학기상증착

## 슬롯 의뢰

격주로 번갈아 열립니다.

## ${FOLDED_SECTIONS.cvd.ko[0]}

1. 신청 화면을 엽니다.

## 사용 가능한 박막

> 관리자가 등록한 박막 목록이 들어갑니다.
`;

const WITH_ADMIN = `# 칩 준비

막히면 {{adminName}} ({{adminEmail}}) 에게 물어보세요.
`;

/**
 * The photomask order section's shape: a run of `###` subsections behind one
 * `##`, with a download in a table cell, in a list item and in a paragraph.
 *
 * Measured on `docs/photolitho/step-descriptions.md`, the real section is five
 * `###` and four figures between the process parameters and the recipe lists.
 * The headings here are this file's own words rather than the owner's, which is
 * the convention the header states, and the count is the one that matters.
 */
const ATTACHED = `# 포토리소그래피

## 공정 파라미터

| 항목 | 값 |
|---|---|
| 노광량 | [[제표.xlsx]] |

## ${FOLDED_SECTIONS.photolitho.ko[0]}

바깥 업체에 메일로 보냅니다.

### 주문서 양식

- 치수는 [[양식.xlsx|양식 내려받기]] 에 적습니다.

### 채우는 법

[[양식.xlsx|양식 내려받기]]

![[form-1.png|680]]

### 극성 고르기

### 배치 의도

### 주문 절차

## 레시피를 고르면

목록에서 고릅니다.
`;

function writeDocuments(root: string, documents: Readonly<Record<string, string>>): void {
  for (const [name, markdown] of Object.entries(documents)) {
    const file = stepDescriptionPath(root, name, "ko");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, markdown);
  }
}

/* -------------------------------------------------- what the parser refuses */

describe("what the parser refuses", () => {
  /**
   * A refusal and not a silent drop, which is the whole reason the parser reads a
   * quote at all. The renderer has no quote block, so a document that grew one has
   * to stop rather than lose a paragraph on the page.
   */
  it("refuses a quote that is not one of the two it knows", () => {
    expect(() => parse("# T\n\n> 이건 새로운 인용입니다.\n")).toThrow(/a quote the page cannot draw/);
  });

  it("refuses a heading level the page cannot draw", () => {
    expect(() => parse("# T\n\n#### 너무 깊은 제목\n")).toThrow(/level-4 heading/);
  });

  /**
   * A formula KaTeX cannot read stops the parse, and that is the whole of what
   * keeps a broken one off the page. `throwOnError` is the option that does it;
   * KaTeX's default draws the source in red and carries on, which every gate in
   * this repository would pass.
   *
   * The refusal names the document, because KaTeX's own message names the formula
   * and marks the character it gave up on, and the two together are what the
   * owner needs to find it.
   */
  it("refuses a formula KaTeX cannot typeset, naming the document", () => {
    expect(() => parse("# T\n\n$$\\fraq{a}{b}$$\n")).toThrow(
      /docs\/cleaning\/step-descriptions\.md: KaTeX parse error/,
    );
  });

  /**
   * THE PHOTO ROUTE JOINS AN EMBED'S NAME TO A PATH, and lib/beta/step-photos.ts's
   * argument for why that is safe rests on every name in the derived registry
   * being one path component. The documents arrive from the filesystem rather
   * than through a pull request now, so the property is held here.
   */
  it("refuses an embed naming anything but a file in its own folder", () => {
    for (const name of ["../../etc/passwd", "/etc/passwd", "a/b.png", ".."]) {
      expect(() => parse(`# T\n\n![[${name}]]\n`), name).toThrow(/an embed naming more than a file/);
    }
  });

  /**
   * THE DOWNLOAD ROUTE JOINS A LINK'S NAME TO A PATH, and
   * lib/beta/step-attachments.ts makes the photo route's argument about it. The
   * other half of that argument is here, because a document arriving from the
   * filesystem is the thing that could carry a traversal into the registry.
   */
  it("refuses a download link naming anything but a file in its own folder", () => {
    for (const name of ["../../etc/passwd", "/etc/passwd", "a/b.xlsx", "..", "."]) {
      expect(() => parse(`# T\n\n[[${name}|내려받기]]\n`), name).toThrow(
        /파일 하나가 아닙니다/,
      );
    }
  });

  it("refuses a caption line with no embed in front of it", () => {
    expect(() => parse("# T\n\n(그림 설명만 있습니다)\n")).toThrow(/a caption line with no embed/);
  });

  it("refuses a `(ref:…)` key that goes nowhere", () => {
    expect(() => parse("# T\n\n[여기](ref:없는공정) 를 보세요.\n")).toThrow(/갈 곳이 없습니다/);
  });
});

/* --------------------------------------------------- what it drops and keeps */

describe("code inside a bold run", () => {
  /**
   * The owner writes these in Obsidian, which draws a backtick inside bold as
   * code. Flat spans drew the backticks themselves, and three published pages
   * reached a reader that way, 칩 다이싱 among them.
   */
  it("keeps the code a reader can see, inside the bold and not beside it", () => {
    const spans = spansOf("**의뢰서 PDF와 `이 스텝 메모`가 그 자리입니다.**", typesetTex);
    expect(spans.map((span) => span.kind)).toEqual(["strong"]);
    const bold = spans[0];
    if (bold.kind !== "strong") throw new Error("굵게가 아닙니다");
    expect(bold.parts).toEqual([
      { kind: "plain", text: "의뢰서 PDF와 " },
      { kind: "code", text: "이 스텝 메모" },
      { kind: "plain", text: "가 그 자리입니다." },
    ]);
    expect(textOf(spans)).toBe("의뢰서 PDF와 이 스텝 메모가 그 자리입니다.");
  });

  /**
   * ONLY CODE NESTS. A `[[file]]` inside a bold run would be an attachment the
   * checker's byte test never walks to, so the download could ship pointing at
   * nothing. It stays the plain text the owner typed, which is visible and so
   * gets noticed, rather than a link that looks right and 404s.
   */
  it("leaves an attachment and a link written inside bold as plain text", () => {
    for (const written of ["**받으려면 [[mark.gds]]를 누르세요**", "**[도포](ref:resist_coating)를 보세요**"]) {
      const bold = spansOf(written, typesetTex)[0];
      if (bold.kind !== "strong") throw new Error("굵게가 아닙니다");
      expect(bold.parts.map((part) => part.kind)).toEqual(["plain"]);
    }
  });

  it("gives a bold run with no backtick the one plain part it had before", () => {
    const bold = spansOf("**강합니다**", typesetTex)[0];
    if (bold.kind !== "strong") throw new Error("굵게가 아닙니다");
    expect(bold.parts).toEqual([{ kind: "plain", text: "강합니다" }]);
  });
});

describe("the authoring marks", () => {
  /**
   * The mark goes and the sentence stays. It is written `**[검수]**`, so it
   * arrives as a `strong` span of its own with the space after it inside the next
   * text run.
   */
  it("strips a review mark out of a sentence without taking the sentence", () => {
    const spans = withoutReviewMark(spansOf("**[검수]** 아세톤은 휘발성이 **강합니다**.", typesetTex));
    expect(textOf(spans)).toBe("아세톤은 휘발성이 강합니다.");
    expect(spans.map((span) => span.kind)).toEqual(["text", "strong", "text"]);
  });

  /**
   * A BULLET CARRIES THE MARK TOO AND ONLY THE PARAGRAPH USED TO BE SWEPT.
   * Measured on `docs/etch/step-descriptions.md`, which holds two of them under
   * 측정: with the list arm removed from the strip rule,
   * `npm run docs:check-step-descriptions` reports `a reader would see [검수]` for
   * that document and exits 1.
   */
  it("strips a review mark off a list item and off a nested one", () => {
    const parsed = parse("# T\n\n- **[검수]** 촉침이 레지스트를 긁습니다.\n\t- **[검수]** 힘을 낮춰야 합니다.\n");
    expect(allTextOf(parsed)).not.toContain("[검수]");
    expect(allTextOf(parsed)).toContain("촉침이 레지스트를 긁습니다.");
    expect(allTextOf(parsed)).toContain("힘을 낮춰야 합니다.");
  });

  /**
   * The 사용 가능한 pair goes because /steps/<type> already draws the real
   * catalog under 고를 수 있는 항목, so keeping the placeholder would print one
   * list twice on one page. The paragraph under it is the document and stays.
   */
  it("drops every catalog placeholder and its heading, and keeps the paragraph under them", () => {
    const text = allTextOf(parse(CATALOG));
    expect(text).not.toContain("사용 가능한");
    expect(text).not.toContain("관리자가 등록한");
    expect(text).not.toContain("공통 머리말");
    expect(text).not.toContain("⬜");
    expect(text).toContain("목록에 없는 약품을 쓰려면");
  });

  it("takes 초안 off the title and keeps the rest of it", () => {
    expect(parse(CATALOG).title).toBe("표면 세정 — 상세 설명");
  });

  /**
   * The placeholder reaches a reader as a span the renderer fills from `users`.
   * Without this the rule below would pass just as well on a run that had dropped
   * the sentence entirely.
   */
  it("keeps the admin contact as a span the renderer fills", () => {
    const spans = allSpansOf(parse(WITH_ADMIN));
    expect(spans.flatMap((span) => (span.kind === "admin" ? [span.field] : []))).toEqual([
      "name",
      "email",
    ]);
  });

  it("leaves no admin placeholder as text on the page", () => {
    expect(allTextOf(parse(WITH_ADMIN))).not.toContain("{{admin");
  });
});

/* ------------------------------------------------------- what it can draw */

describe("the shapes the renderer has an arm for", () => {
  /**
   * One nested shape the renderer has to get right, written down because a parser
   * that flattened it would still produce a page that looks plausible. NNFC step
   * four hands the reader two screenshots and then a run of bullets, all under one
   * numbered line.
   */
  it("hangs two figures and a bullet list under one numbered step", () => {
    const list = parse(NESTED, "chip_prep").blocks.find((block) => block.kind === "list");
    expect(list?.kind).toBe("list");
    if (list?.kind !== "list") return;
    expect(list.marker).toBe("decimal");
    expect(list.items).toHaveLength(2);
    const children = list.items[1].children;
    expect(children.map((child) => child.kind)).toEqual(["figure", "figure", "list"]);
    expect(children.map((child) => (child.kind === "figure" ? child.file : null))).toEqual([
      "5.png",
      "6.png",
      null,
    ]);
  });

  /** Obsidian's `![[file|342]]`, which one Piranha photo is the only user of. */
  it("keeps a figure width the owner set by hand, and leaves the others to the document", () => {
    const figures = photoNamesOf(parse(NESTED, "chip_prep"));
    expect(figures).toEqual(["5.png", "6.png"]);
    const list = parse(NESTED, "chip_prep").blocks.find((block) => block.kind === "list");
    if (list?.kind !== "list") throw new Error("the fixture lost its list");
    expect(
      list.items[1].children.flatMap((child) => (child.kind === "figure" ? [child.widthPx] : [])),
    ).toEqual([null, 342]);
  });

  /**
   * A fold runs to the next `##` and a `###` inside it stays inside, which is the
   * one thing the grouping decides that reading the blocks cannot show. The `##`
   * after it stays outside: 칩 준비's opening paragraph sends a reader to the
   * 참고 for why the chip is 22 mm, and while that 참고 was a `###` inside the
   * procedure, folding the procedure hid it behind a button.
   */
  it("runs a fold from its heading to the next level-2", () => {
    const runs = documentRuns(parse(FOLDED, "chip_prep").blocks, "chip_prep", "ko");
    const folded = runs.filter((run) => run.kind === "folded");
    expect(folded).toHaveLength(1);
    const only = folded[0];
    if (only.kind !== "folded") throw new Error("unreachable");
    expect(only.title).toBe(FOLDED_SECTIONS.chip_prep.ko[0]);
    expect(only.blocks.some((block) => block.kind === "list")).toBe(true);
    expect(only.blocks.some((block) => block.kind === "heading" && block.level === 3)).toBe(true);
    expect(only.blocks.some((block) => block.kind === "heading" && block.level === 2)).toBe(false);

    const noticeAt = runs.findIndex(
      (run) =>
        run.kind === "block" &&
        run.block.kind === "heading" &&
        run.block.spans.some((span) => span.kind === "text" && span.text.startsWith("참고: 칩 크기")),
    );
    expect(noticeAt).toBeGreaterThan(runs.findIndex((run) => run.kind === "folded"));
  });

  /**
   * A FOLD THAT NOTHING FOLLOWS STILL CLOSES, which only the CVD document asks
   * for. Its NNFC procedure is the last `##` a reader gets: the one heading after
   * it is `사용 가능한 박막`, and the catalog pair is dropped before the grouping
   * ever sees it, so no level-2 heading arrives to close the run. The procedure
   * would be dropped on the floor rather than drawn behind a button.
   */
  it("closes a fold that runs to the end of the document", () => {
    const runs = documentRuns(parse(FOLDED_LAST, "cvd").blocks, "cvd", "ko");
    const last = runs[runs.length - 1];
    expect(last.kind).toBe("folded");
    if (last.kind !== "folded") return;
    expect(last.title).toBe(FOLDED_SECTIONS.cvd.ko[0]);
    expect(last.blocks.some((block) => block.kind === "list")).toBe(true);
    expect(runs.filter((run) => run.kind === "folded")).toHaveLength(1);
    expect(allTextOf(parse(FOLDED_LAST, "cvd"))).not.toContain("사용 가능한");
  });
});

/* ------------------------------------------- the files a document offers */

/**
 * The `[[…]]` download, which is the one span whose target is a file rather
 * than a route or a run of text.
 *
 * OBSIDIAN'S OWN SPLIT IS THE WHOLE MARKUP DECISION, so the first thing these
 * check is that the two forms stay apart: `![[x]]` is a figure and `[[x]]` is a
 * download. The `!` is the only character between them, and a table cell is
 * read as prose rather than as a figure, so an embed written in one is the
 * shape that would cross the line.
 *
 * A PIPE INSIDE A TABLE CELL IS THE TABLE'S SEPARATOR AND NOT OBSIDIAN'S, which
 * is measured rather than designed. `tokenBodyOf` splits a `|` line on every
 * `|`, so `[[양식.xlsx|양식 내려받기]]` in a cell arrives as two half-brackets
 * and is no link at all. A cell therefore carries the bare `[[file]]` form, and
 * the fixture below uses it in the one place it is a cell.
 */
describe("the download links a document carries", () => {
  it("takes the label after the pipe, and the file's own name without one", () => {
    const labelled = spansOf("[[양식.xlsx|양식 내려받기]] 를 채웁니다.", typesetTex);
    expect(labelled[0]).toEqual({
      kind: "attachment",
      file: "양식.xlsx",
      text: "양식 내려받기",
    });

    const bare = spansOf("[[양식.xlsx]]", typesetTex);
    expect(bare).toEqual([{ kind: "attachment", file: "양식.xlsx", text: "양식.xlsx" }]);
  });

  /**
   * An embed's name is trimmed where `tokenBodyOf` reads it, so a download's
   * has to be too. A stray space is invisible in Obsidian and reaches the
   * registry as a different file, which is a link that looks right and 404s.
   */
  it("trims the name the way an embed's name is trimmed", () => {
    expect(spansOf("[[ 양식.xlsx ]]", typesetTex)[0]).toEqual({
      kind: "attachment",
      file: "양식.xlsx",
      text: "양식.xlsx",
    });
    expect(() => parse("# T\n\n[[   ]]\n")).toThrow(/파일 하나가 아닙니다/);
  });

  /**
   * THE EMBED IS NOT A DOWNLOAD, AND A TABLE CELL IS WHERE THAT COULD HAVE GONE
   * WRONG. `tokenBodyOf` reads a line that is only an embed before any of this
   * runs, so the block path never reaches the inline scanner. A `|` line does,
   * and without the lookbehind in `INLINE` the arm would open on the second
   * bracket of `![[…]]` and serve a screenshot as a spreadsheet download with a
   * stray `!` in front of it.
   */
  it("does not read an `![[…]]` embed as a download, in a cell or on its own line", () => {
    expect(spansOf("![[form-1.png|680]]", typesetTex)).toEqual([
      { kind: "text", text: "![[form-1.png|680]]" },
    ]);
    // What a table cell holding an embed actually hands the inline scanner,
    // once the row has been split on its own separators.
    const cell = spansOf("![[form-1.png]]", typesetTex);
    expect(cell.some((span) => span.kind === "attachment")).toBe(false);

    const document = parse(ATTACHED, "photolitho");
    expect(attachmentNamesOf(document)).not.toContain("form-1.png");
    expect(
      document.blocks.flatMap((block) => (block.kind === "figure" ? [block.file] : [])),
    ).toEqual(["form-1.png"]);
  });

  /**
   * A FIGURE IS A BLOCK AND A DOWNLOAD IS A RUN, so the registry has to walk
   * every place a run can sit. A sweep that read paragraphs alone would serve a
   * 404 from whichever of the others the owner used next, and the real document
   * uses two of them.
   */
  it("collects a download from a paragraph, a list item and a table cell, without repeats", () => {
    expect(attachmentNamesOf(parse(ATTACHED, "photolitho"))).toEqual(["제표.xlsx", "양식.xlsx"]);
  });

  /**
   * The order section the owner asked to fold, which is the longest run on that
   * page a reader coming for a recipe scrolls past. Its subsections are `###`
   * and stay inside; the `##` after it stays outside.
   */
  it("folds the order section with every one of its subsections inside", () => {
    const runs = documentRuns(parse(ATTACHED, "photolitho").blocks, "photolitho", "ko");
    const folded = runs.filter((run) => run.kind === "folded");
    expect(folded).toHaveLength(1);
    const only = folded[0];
    if (only.kind !== "folded") throw new Error("unreachable");
    expect(only.title).toBe(FOLDED_SECTIONS.photolitho.ko[0]);
    expect(only.blocks.filter((block) => block.kind === "heading" && block.level === 3)).toHaveLength(
      5,
    );
    expect(only.blocks.some((block) => block.kind === "heading" && block.level === 2)).toBe(false);
    expect(only.blocks.some((block) => block.kind === "figure")).toBe(true);

    const recipesAt = runs.findIndex(
      (run) =>
        run.kind === "block" &&
        run.block.kind === "heading" &&
        run.block.spans.some((span) => span.kind === "text" && span.text === "레시피를 고르면"),
    );
    expect(recipesAt).toBeGreaterThan(runs.findIndex((run) => run.kind === "folded"));
  });

  /**
   * WHERE THE BRACKETS SIT DECIDES WHICH OF TWO SHAPES A READER GETS, and this
   * is the question the registry sweep above throws away.
   *
   * A line holding nothing but a download draws as the named row with a glyph
   * that /slots/notices draws, which is the shape the owner chose. There is
   * no such control for the middle of a sentence, because the row is a `<div>`,
   * so `npm run docs:check-step-descriptions` refuses the other three positions
   * and tells the author to give the download a line. The fixture writes all
   * three. A table cell, a list item and a paragraph of its own.
   *
   * THE TRAILING SPACE IS NOT A FOURTH POSITION, and it is the one an author
   * cannot see. `spansOf` keeps a run of spaces where it drops an empty one, so
   * a line that ends in whitespace still holds nothing but its download.
   */
  it("names a download inside a run of prose and leaves the one on its own line alone", () => {
    expect(inlineAttachmentsOf(parse(ATTACHED, "photolitho")).map((span) => span.file)).toEqual([
      "제표.xlsx",
      "양식.xlsx",
    ]);
    expect(inlineAttachmentsOf(parse("# T\n\n[[양식.xlsx|양식 내려받기]]\n"))).toEqual([]);
    expect(inlineAttachmentsOf(parse("# T\n\n[[양식.xlsx|양식 내려받기]]  \n"))).toEqual([]);
  });

  /** The label is what a reader reads, so it is the half `textOf` has to carry. */
  it("reads as its label wherever a document's text is swept", () => {
    expect(textOf(spansOf("[[양식.xlsx|양식 내려받기]]", typesetTex))).toBe("양식 내려받기");
    expect(allTextOf(parse(ATTACHED, "photolitho"))).toContain("양식 내려받기");
  });
});

/* --------------------------------------------- the check across documents */

describe("the anchors between documents", () => {
  const cleaning = `# 표면 세정

## 아세톤 세정

기판은 [칩 준비](ref:chip_prep#웨이퍼 다이싱) 에서 먼저 자릅니다.
`;
  const chipPrep = `# 칩 준비

## 웨이퍼 다이싱

자른 뒤에는 [표면 세정](ref:cleaning#아세톤 세정) 으로 갑니다.
`;

  const documents = (sources: Readonly<Record<string, string>>) =>
    new Map(Object.entries(sources).map(([name, markdown]) => [name, parse(markdown)]));

  /**
   * AN ANCHOR THAT LANDS NOWHERE IS SILENT. A `(ref:<type>#<제목>)` link whose
   * heading the author later renamed still renders, still looks right and still
   * navigates. It just stops scrolling, and nothing short of clicking it says so.
   */
  it("passes a pair that points at each other's headings", () => {
    expect(unresolvedAnchors(documents({ cleaning, chip_prep: chipPrep }))).toEqual([]);
  });

  it("names the document that wrote an anchor whose heading nobody published", () => {
    const stale = cleaning.replace("웨이퍼 다이싱)", "웨이퍼 쪼개기)");
    expect(unresolvedAnchors(documents({ cleaning: stale, chip_prep: chipPrep }))).toEqual([
      { from: "cleaning", href: "/steps/chip_prep#웨이퍼-쪼개기" },
    ]);
  });

  /** The target document being absent reads the same way, because the anchor is just as dead. */
  it("reports an anchor into a document the set does not hold", () => {
    expect(unresolvedAnchors(documents({ cleaning }))).toEqual([
      { from: "cleaning", href: "/steps/chip_prep#웨이퍼-다이싱" },
    ]);
  });

  /**
   * PUBLISHING A DOCUMENT AND MAKING IT LINKABLE ARE TWO EDITS, AND ONLY ONE OF
   * THEM HAS A TYPE ERROR BEHIND IT. `FOLDED_SECTIONS` is a total record, so
   * joining `DESCRIBED_STEP_TYPES` without a row there fails `tsc`.
   * `LINK_TARGETS` is an open table keyed by string, so a type that joins without
   * one compiles, ships, and then stops the parse of whichever OTHER document
   * first writes `(ref:<type>)` at it. The author who meets that refusal is the
   * one editing the document that pointed, not the one who published the target.
   */
  it("gives every published document a key another document can point at", () => {
    for (const stepType of DESCRIBED_STEP_TYPES) {
      const pointing = parse(`# T\n\n[그 설명](ref:${stepType}) 을 보세요.\n`);
      expect(
        allSpansOf(pointing).flatMap((span) => (span.kind === "link" ? [span.href] : [])),
        stepType,
      ).toEqual([`/steps/${stepType}`]);
    }
  });
});

/* ------------------------------------------------------ reading them at all */

describe("reading a document off disk", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "fab-step-desc-"));
    process.env.STEP_DESCRIPTIONS_ROOT = root;
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    delete process.env.STEP_DESCRIPTIONS_ROOT;
  });

  /**
   * ABSENT IS AN ORDINARY STATE AND THIS IS THE GATE ON IT. The documents are
   * gitignored, so a fresh clone has no `docs/chip_prep/` at all, and
   * /steps/chip_prep has to draw the registry's own paragraph without the
   * long prose rather than 500 on every reader.
   */
  it("answers null for a described type whose document nobody placed", () => {
    expect(stepDescriptionOf("chip_prep", "ko")).toBeNull();
  });

  it("parses the document that is there and leaves its neighbours null", () => {
    writeDocuments(root, { cleaning: CATALOG });

    expect(stepDescriptionOf("cleaning", "ko")?.title).toBe("표면 세정 — 상세 설명");
    expect(stepDescriptionOf("chip_prep", "ko")).toBeNull();
  });

  /**
   * THE AUTHORING LOOP IS THE WHOLE REASON THE READ IS AT REQUEST TIME. The owner
   * edits in Obsidian and reloads the page; while the blocks shipped as a
   * committed module that cost a 2-minute `next build` first. The cache is keyed
   * on the file's mtime, so a save is what invalidates it and nothing else has to.
   */
  it("shows an edit on the next read", () => {
    writeDocuments(root, { cleaning: CATALOG });
    expect(stepDescriptionOf("cleaning", "ko")?.title).toBe("표면 세정 — 상세 설명");

    const file = stepDescriptionPath(root, "cleaning", "ko");
    writeFileSync(file, CATALOG.replace("표면 세정 — 상세 설명 초안", "표면 세정 — 고친 설명"));
    // The clock, not the content, is what the cache compares, and a write inside
    // the same millisecond as the first read would be invisible to it.
    const later = new Date(Date.now() + 2000);
    utimesSync(file, later, later);

    expect(stepDescriptionOf("cleaning", "ko")?.title).toBe("표면 세정 — 고친 설명");
  });

  /** A document that cannot be parsed refuses loudly, and takes no other step type with it. */
  it("refuses out of the read rather than drawing a page without the formula", () => {
    writeDocuments(root, { cleaning: "# T\n\n$$\\fraq{a}{b}$$\n", chip_prep: NESTED });

    expect(() => stepDescriptionOf("cleaning", "ko")).toThrow(/KaTeX parse error/);
    expect(stepDescriptionOf("chip_prep", "ko")?.title).toBe("칩 준비");
  });
});

/* ------------------------------------------------------ where katex may be */

/**
 * NO BROWSER DOWNLOADS A TYPESETTER AND THIS IS THE GATE ON IT. KaTeX runs in the
 * server process now rather than in a generator, and what a reader downloads is
 * still the stylesheet alone. One `import katex` in a page or a component would
 * undo that silently, because the typesetter would still work and nothing would
 * look wrong; 290 kB of JavaScript would just start shipping to every reader of
 * three routes that typeset nothing.
 *
 * step-description-math.ts is the one file allowed to import the library, and the
 * stylesheet is the one specifier allowed anywhere else.
 */
describe("the typesetter's blast radius", () => {
  it("imports katex in one file, and its stylesheet in one more", () => {
    const roots = ["app", "components", "lib"].map((dir) => path.join(REPO, "apps/web", dir));
    const sourceFiles = roots.flatMap((root) =>
      readdirSync(root, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
        .map((entry) => path.join(entry.parentPath, entry.name)),
    );
    const importers = sourceFiles.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/from\s*"(katex[^"]*)"|import\s*"(katex[^"]*)"/g)].map(
        (hit) => `${path.relative(path.join(REPO, "apps/web"), file)}: ${hit[1] ?? hit[2]}`,
      ),
    );
    expect(importers.sort()).toEqual([
      'app/(beta)/StepDescription.tsx: katex/dist/katex.min.css',
      'lib/beta/step-description-math.ts: katex',
    ]);
  });
});

/* ------------------------------------------------------ the English document */

/**
 * The chip prep shape in English, as the translators write it: every authoring
 * mark stays in Korean, verbatim, so the parser strips it as it does in the
 * Korean document.
 */
const ENGLISH = `# Chip preparation in detail

> 공통 머리말과 표시 규약은 \`docs/step-descriptions.md\`에 있습니다.

---

## What this process does

**[검수]** You cut the wafer into chips first.

## 사용 가능한 기판 목록

> 관리자가 등록한 기판 목록이 들어갑니다.

Pick the wafer that matches your layout.

## ${FOLDED_SECTIONS.chip_prep.en[0]}

1. Open the request screen.

## 구현 메모 — 관리자 연락처는 변수로 넣습니다

Nothing here reaches a reader.
`;

const KOREAN_CHIP_PREP = `# 칩 준비 — 상세 설명 초안

## 이 공정이 하는 일

웨이퍼를 먼저 칩으로 자릅니다.
`;

describe("the English document", () => {
  const english = parseStepDescription(ENGLISH, "chip_prep", typesetTex, "en");

  it("drops the Korean authoring marks a translation keeps", () => {
    expect(english.title).toBe("Chip preparation in detail");
    const text = allTextOf(english);
    expect(text).not.toMatch(/[\uAC00-\uD7A3]/);
    expect(text).toContain("You cut the wafer into chips first.");
    expect(text).toContain("Pick the wafer that matches your layout.");
  });

  it("folds the English heading of a commission procedure", () => {
    const folded = documentRuns(english.blocks, english.stepType, english.lang).filter(
      (run) => run.kind === "folded",
    );
    expect(folded.map((run) => (run.kind === "folded" ? run.title : null))).toEqual([
      "How to request wafer dicing from NNFC",
    ]);
  });

  it("names the English file in a refusal", () => {
    expect(() => parseStepDescription("# T\n\n#### Too deep\n", "chip_prep", typesetTex, "en")).toThrow(
      "docs/chip_prep/step-descriptions.en.md:3",
    );
  });

  it("slugs an English heading and links a ref from an English document to it", () => {
    expect(headingSlug("Why is a chip 22 mm × 22 mm?")).toBe("Why-is-a-chip-22-mm-×-22-mm?");
    const cleaning = parseStepDescription(
      "# Cleaning\n\n## Acetone\n\nCut it first in [chip preparation](ref:chip_prep#How to request wafer dicing from NNFC).\n",
      "cleaning",
      typesetTex,
      "en",
    );
    expect(allSpansOf(cleaning).flatMap((span) => (span.kind === "link" ? [span.href] : []))).toEqual([
      "/steps/chip_prep#How-to-request-wafer-dicing-from-NNFC",
    ]);
    expect(unresolvedAnchors(new Map([["cleaning", cleaning], ["chip_prep", english]]))).toEqual([]);
  });

  describe("read off disk", () => {
    let root: string;

    beforeEach(() => {
      root = mkdtempSync(path.join(tmpdir(), "fab-step-desc-en-"));
      process.env.STEP_DESCRIPTIONS_ROOT = root;
    });

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
      delete process.env.STEP_DESCRIPTIONS_ROOT;
    });

    const place = (stepType: string, lang: "ko" | "en", markdown: string) => {
      const file = stepDescriptionPath(root, stepType, lang);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, markdown);
    };

    it("gives an English reader the English document where one is placed", () => {
      place("chip_prep", "ko", KOREAN_CHIP_PREP);
      place("chip_prep", "en", ENGLISH);
      expect(stepDescriptionOf("chip_prep", "en")?.title).toBe("Chip preparation in detail");
      expect(stepDescriptionOf("chip_prep", "en")?.lang).toBe("en");
    });

    it("falls back to the Korean document where no translation is placed", () => {
      place("chip_prep", "ko", KOREAN_CHIP_PREP);
      expect(stepDescriptionOf("chip_prep", "en")?.title).toBe("칩 준비 — 상세 설명");
      expect(stepDescriptionOf("chip_prep", "en")?.lang).toBe("ko");
    });

    it("always gives a Korean reader the Korean document", () => {
      place("chip_prep", "ko", KOREAN_CHIP_PREP);
      place("chip_prep", "en", ENGLISH);
      expect(stepDescriptionOf("chip_prep", "ko")?.title).toBe("칩 준비 — 상세 설명");
    });

    it("answers null in either language where neither is placed", () => {
      expect(stepDescriptionOf("chip_prep", "en")).toBeNull();
      expect(stepDescriptionOf("chip_prep", "ko")).toBeNull();
    });
  });
});
