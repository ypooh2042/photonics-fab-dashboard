import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { noticeListClass } from "./notice-lists";

/**
 * Every class the beta surface writes, against the rules the beta surface has.
 *
 * This is the one defect on this surface that no other gate can see. A class
 * naming a token pair with no rule of its own passes tsc, passes eslint, ships,
 * and renders at whatever size it inherited. `.meta`, `.body-strong` and
 * `.caption-strong` each shipped that way and were found by hand, twice by
 * reading a screenshot and once by counting classes against the file. This runs
 * that count.
 *
 * Every stylesheet under the surface and not design-system.css alone, since
 * the pictograms gave their thirty-five part classes a file of their own.
 */

const BETA = path.resolve(import.meta.dirname, "../../app/(beta)");

/**
 * Not the stylesheet's to define. `beta-root` is the scope every rule in it
 * hangs off, and the rest are hooks for the verification harness and for
 * Next.js, which carry no appearance at all.
 */
const NOT_STYLED = new Set(["beta-root"]);

function filesUnder(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(full, extension);
    return entry.isFile() && full.endsWith(extension) ? [full] : [];
  });
}

const STYLESHEET = filesUnder(BETA, ".css")
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

/**
 * Only the literal spellings. A className built from a variable is exactly what
 * action-weight.ts exists to own, and its own test checks the classes it can
 * produce.
 *
 * The third alternative is a template literal, which mixes both: the literal
 * runs around the interpolations are spellings nothing else checks. Dropping
 * them would mean a page could lose its tile class the moment it also asked for
 * a width, which is the shape of edit this file exists to catch.
 *
 * The interpolation pattern allows one level of braces inside itself, because
 * `${actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}` is the normal
 * way to ask R1 for a class and `[^}]*` stops at that object's own closing
 * brace. It left ` )}` behind as a class name, and the regex built from that
 * name below threw a syntax error rather than failing, which is why the test
 * under this one exists.
 */
const INTERPOLATION = /\$\{(?:[^{}]|\{[^{}]*\})*\}/g;

function classesIn(source: string): string[] {
  return [...source.matchAll(/className=(?:"([^"]*)"|\{"([^"]*)"\}|\{`([^`]*)`\})/g)]
    .flatMap((match) => (match[1] ?? match[2] ?? match[3]).replace(INTERPOLATION, " ").split(/\s+/))
    .filter((name) => name !== "");
}

const used = new Map<string, string[]>();
for (const file of filesUnder(BETA, ".tsx")) {
  for (const name of classesIn(readFileSync(file, "utf8"))) {
    if (NOT_STYLED.has(name)) continue;
    used.set(name, [...(used.get(name) ?? []), path.relative(BETA, file)]);
  }
}

/**
 * The classes written on a `<ul>` or an `<ol>`, which the sweep above cannot
 * tell from any other class because it never looks at the tag.
 *
 * Literal spellings only, for `classesIn`'s reason, with one exception that is
 * not optional: the notices page picks its class through `noticeListClass`, so
 * the two lists that most need the rule below are the two no regex can see.
 * They come from the function instead.
 *
 * THE TAG RUNS TO THE FIRST `>` OUTSIDE A BRACE, not to the first `>` at all.
 * `[^>]*` cuts `<ul onClick={() => go()} className="x">` at the arrow and
 * never sees the class, which is a list this rule would wave through. A
 * reviewer broke the first version of this line exactly that way.
 */
const LIST_TAG = /<(ul|ol)\b(?:\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*"|'[^']*'|[^>{])*>/g;

function listClassesIn(source: string): string[] {
  return [...source.matchAll(LIST_TAG)].flatMap((tag) => classesIn(tag[0]));
}

const listTags: { readonly tag: string; readonly file: string }[] = [];
const listClasses = new Map<string, string>();
/** Files whose list classes are computed by a function this test enumerates instead. */
const NAMED_LISTS = new Set<string>();
for (const file of filesUnder(BETA, ".tsx")) {
  const source = readFileSync(file, "utf8");
  const relative = path.relative(BETA, file);
  if (source.includes("noticeListClass")) NAMED_LISTS.add(relative);
  for (const tag of source.matchAll(LIST_TAG)) {
    listTags.push({ tag: tag[0], file: relative });
  }
  for (const name of listClassesIn(source)) {
    listClasses.set(name, relative);
  }
}
for (const marker of ["disc", "decimal"] as const) {
  listClasses.set(noticeListClass(marker), "lib/beta/notice-lists.ts");
}

/**
 * The values any rule naming this class gives this property.
 *
 * Comments come out of the body first, because a declaration somebody
 * commented out is not a declaration and this file's own prose quotes
 * `list-style` more than once.
 */
function declared(name: string, property: string): string[] {
  const rules = [...STYLESHEET.matchAll(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`, "g"))];
  return rules.flatMap((rule) =>
    [
      ...rule[1]
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .matchAll(new RegExp(`(?:^|;|\\s)${property}:\\s*([^;}]+)`, "g")),
    ].map((hit) => hit[1].trim()),
  );
}

describe("the beta surface's classes against its stylesheet", () => {
  it("finds classes to check at all, so an empty sweep cannot pass", () => {
    expect(used.size).toBeGreaterThan(30);
  });

  /**
   * Nothing but a class name reaches the lookup below, which builds a regex out
   * of each name. A leftover from an interpolation the stripper did not
   * understand is not a class name, and as a regex it is a syntax error: the
   * whole file threw rather than reporting anything at all.
   */
  it("extracts class names and nothing else", () => {
    expect([...used.keys()].filter((name) => !/^[a-z][a-z0-9-]*$/.test(name))).toEqual([]);
  });

  it("has a rule for every class the pages write", () => {
    const missing = [...used]
      .filter(([name]) => !new RegExp(`\\.${name}[\\s,:.{)]`).test(STYLESHEET))
      .map(([name, files]) => `${name} (${[...new Set(files)].join(", ")})`);
    expect(missing).toEqual([]);
  });

  /**
   * The gap the sweep above cannot close. It checks each name on its own, and
   * `.icon-btn` and `.action-danger` both have rules, so deleting the compound
   * rule that paints the can leaves this file passing and no other gate can see
   * the mark go.
   *
   * THE THIRD ASSERTION HAS NOW POINTED BOTH WAYS AND THE OWNER'S SENTENCE IS
   * WHY IT POINTS HERE. It required a `background-color` of the danger hue,
   * because the can was a filled red square; the layer-3 pass turned it around
   * to forbid one, on the counting argument that a fill at the quiet rung wears
   * the primary rung's mark, which is what D36, D48, D91 and D151 each found
   * separately. It requires the fill again.
   *
   * What settled it is that the sentence quoted to remove the ground was about
   * a different control. 그냥 쓰레기통 아이콘 작은 버튼이 깔끔할것같아.
   * 빨간색 배경에 is the owner on this cell. 응 그래 x는 빨간 바탕도 넣지 마 is
   * the owner on CancelButton's x, and it continues 진행중인 편집 버리기
   * 까지만 하는걸로 하고. design-system.css holds both readings beside the rule.
   *
   * SO THIS ASSERTION IS STILL FOR THE SAME THING IN BOTH DIRECTIONS. The fill
   * is cheap to change by hand and expensive to notice, and whichever way it is
   * pointing, a reader who finds one of those two sentences in the stylesheet
   * will find it before they find the argument against it. Turning this around
   * is how that reader is made to look at the other one first.
   */
  it("fills the destructive glyph with the hue, which only its compound rule says", () => {
    const rule = /\.icon-btn\.action-danger\s*\{([^}]*)\}/.exec(STYLESHEET);
    expect(rule).not.toBeNull();
    expect(rule?.[1]).toMatch(/border-color:\s*var\(--color-status-danger\)/);
    expect(rule?.[1]).toMatch(/background-color:\s*var\(--color-status-danger\)/);
    // Canvas and not white, because danger remaps to a light red in dark mode
    // where white on it falls to 2.5:1. The glyph's own ink is the half a
    // `background` assertion cannot see.
    expect(rule?.[1]).toMatch(/(?:^|;|\s)color:\s*var\(--color-canvas\)/);
  });

  /**
   * THE SURFACE HAS AN ELEMENT RESET AND THIS FILE IS NOT IT. `app/layout.tsx`
   * imports `globals.css`, which is `@import "tailwindcss"`, so Preflight's
   * `ol, ul { list-style: none; margin: 0; padding: 0 }` reaches every beta
   * page. `design-system.css` having no reset of its own is not the same as
   * there being none, and the difference cost unit 82 a shipped page: six
   * layout rules written as an `<ol>`, referred to by number in the prose over
   * them, rendered with no numbers at all. tsc, eslint, 1158 tests and the
   * sweep above were green across it, because a class with a rule passes that
   * sweep whatever the rule says.
   *
   * So a class written on a list says what its marker is, out loud, and an
   * inherited `none` has to be a sentence somebody wrote rather than a
   * sentence nobody read. `none` is a legal answer and the common one.
   */
  it("makes every class written on a list declare its own list-style", () => {
    const silent = [...listClasses]
      .filter(([name]) => declared(name, "list-style").length === 0)
      .map(([name, where]) => `${name} (${where})`);
    expect(silent).toEqual([]);
  });

  /**
   * A list this file cannot name is the same hole wearing nothing: Preflight
   * strips its marker and the rule above has no class to ask about.
   *
   * Two ways to be nameable. A literal `className`, which the scan reads, or a
   * computed one from `noticeListClass`, whose every answer is fed in above.
   * A third way, a `className` built from some other expression, is the hole,
   * and the fix for it is to route that expression through a function this
   * file can enumerate rather than to widen the regex.
   */
  it("leaves no list this file cannot name", () => {
    const unnameable = listTags
      .filter(({ tag, file }) => classesIn(tag).length === 0 && !NAMED_LISTS.has(file))
      .map(({ tag, file }) => `${tag} (${file})`);
    expect(unnameable).toEqual([]);
  });

  /**
   * The rule above asks whether a marker was chosen, and unit 82's bug was
   * choosing the wrong one. These two lists are referred to by number and by
   * bullet in the prose over them, so the value is the behaviour and not an
   * implementation detail: `list-style: none` on the design rules is that bug
   * exactly, and it would pass every other check in this file.
   */
  it("keeps the marker each notice list is written to be read by", () => {
    expect(declared(noticeListClass("decimal"), "list-style")).toEqual(["decimal"]);
    expect(declared(noticeListClass("disc"), "list-style")).toEqual(["disc"]);
  });

  it("finds lists to check at all, so a broken scan cannot pass the rules above", () => {
    expect(listClasses.size).toBeGreaterThan(4);
    expect(listTags.length).toBeGreaterThan(4);
  });
});
