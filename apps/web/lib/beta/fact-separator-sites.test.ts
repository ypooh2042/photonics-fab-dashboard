import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FACT_SEPARATOR } from "./fact-run";

/**
 * WHERE THIS SURFACE IS STILL ALLOWED TO WRITE THE MARK BY HAND, WHICH IS A
 * GATE AND NOT A LIST OF FIXES.
 *
 * D325 and D326 are one decision spelled in several places, and fact-run.ts
 * answered them with `FACT_SEPARATOR`. What that file cannot do is stop the
 * next site being written with a plain `" · "`, and unit 188 found 150 lines
 * under `app/(beta)` and `lib/beta` that write the mark. Forty of them were a
 * `.join` or a JSX text node, which are the two forms where the spelling is
 * mechanical and a reader is the one who pays: measured at unit 188, the admin
 * catalog's `.record-facts` began a line with a mark at 11 of 110 widths
 * between 320 and 1440 in both themes, the slots page's intro at 4 and the
 * operator's holding page at 4. So the gate is on those two forms, because a
 * gate is worth more than forty correct edits the day the forty-first is
 * written.
 *
 * THE ALLOWLIST IS THE CLASSIFICATION AND NOT AN EXEMPTION. Each entry names a
 * site where the character protects nothing, with the measurement or the
 * argument that says so. A site with no reason belongs in `FACT_SEPARATOR`.
 *
 * NOT A LINT ON EVERY MARK, deliberately. A template literal building an
 * `aria-label` spells the mark about thirty-five times on this surface and is
 * correct every time, because a name has no line to break; `withUnit`'s own
 * docblock and slot-naming.ts both argue that. A rule that failed on those
 * would be a rule somebody suppresses.
 */

const WEB = path.resolve(import.meta.dirname, "../..");
const SCOPES = ["app/(beta)", "lib/beta"];

/** One U+00A0, composed rather than typed, for the reason fact-run.ts' own is. */
const NBSP = String.fromCharCode(0xa0);
const MARK = "·";
const PLAIN = ` ${MARK} `;
const TEXT_NODE = `{"${PLAIN}"}`;

/**
 * WHERE THE MARK IS STILL JSX TEXT RATHER THAN A STRING, WHICH IS THE SPELLING
 * THE RULE ABOVE WAS BLIND TO.
 *
 * `{" · "}` is one way to write a text node and `·{" "}` is another, and unit 190
 * found five of the second across this surface while the first was banned: the
 * deferral's result line, three facts lines on the roster, and the month
 * stepper. A mark that is JSX text has no string around it at all, so a scan of
 * string contents cannot see it however it is spelled.
 *
 * AND THIS IS THE ONE FORM A FLAT BAN IS HONEST ABOUT, for the reason the text
 * node rule above gives: JSX text is rendered, so it always sits in a line that
 * can wrap. The thirty-odd correct marks on this surface are all inside a
 * string, because that is what an attribute value is, so this rule cannot fire
 * on one of them.
 *
 * IT CARRIES NO ENTRIES AND THAT IS THE POINT. The rule was written with one,
 * `SlotMonth.tsx`, a site unit 190 read and could not reach because the file
 * belonged to another unit that round. It was converted as soon as the file
 * came free and the entry went with it, which is what an allowlist naming a
 * target rather than granting an exemption is for. An entry added here needs
 * the same shape: why the site cannot be reached now, and by whom.
 */
const JSX_TEXT_MARKS: Readonly<Record<string, { readonly count: number; readonly why: string }>> = {};

/**
 * A `.join` on the plain separator, per file, with why that file still has one.
 *
 * Keyed by file and counted, so a second such join in a listed file fails here
 * rather than inheriting the first one's reason.
 */
const HAND_SPELLED_JOINS: Readonly<Record<string, { readonly count: number; readonly why: string }>> =
  {
    "app/(beta)/chips/ChipSpine.tsx": {
      count: 1,
      why: "a spine dot's aria-label, and a name has no line to break",
    },
    "app/(beta)/slots/SlotMonth.tsx": {
      count: 1,
      why: "a day cell's aria-label, its only reader, built by nameOf",
    },
    "app/(beta)/slots/SlotPeople.tsx": {
      count: 1,
      why: "the folded role dt sits in a max-content grid track: measured 69.8 x 12 at every width from 320 to 1440 in both themes, one line, so nothing can wrap",
    },
  };

function sourceFiles(): readonly string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) found.push(full);
    }
  };
  for (const scope of SCOPES) walk(path.join(WEB, scope));
  return found.map((file) => path.relative(WEB, file)).sort();
}

/**
 * The file with every comment blanked out, newlines kept so a line number still
 * means something.
 *
 * COMMENTS ARE WHERE THE ARGUMENT LIVES ON THIS SURFACE, so a scan that read
 * them would fail on every docblock quoting the mark it exists to argue about.
 * fact-run.ts' own first paragraph spells `" · "` twice.
 */
function withoutComments(source: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  let out = "";
  let at = 0;
  let quote = "";
  while (at < source.length) {
    if (quote === "") {
      const two = source.slice(at, at + 2);
      if (two === "/*" || two === "//") {
        const close = two === "/*" ? source.indexOf("*/", at + 2) : source.indexOf("\n", at);
        const stop = close === -1 ? source.length : two === "/*" ? close + 2 : close;
        out += blank(source.slice(at, stop));
        at = stop;
        continue;
      }
      if (source[at] === '"' || source[at] === "'" || source[at] === "`") quote = source[at];
      out += source[at];
      at += 1;
      continue;
    }
    if (source[at] === "\\") {
      out += source.slice(at, at + 2);
      at += 2;
      continue;
    }
    if (source[at] === quote) quote = "";
    out += source[at];
    at += 1;
  }
  return out;
}

/**
 * The same again with every string and template literal emptied, so what is
 * left is code and JSX text.
 *
 * A SECOND PASS OVER THE FIRST ONE'S OUTPUT, which is what keeps it short: the
 * comments are already spaces by then and spaces hold no quotes, so this only
 * has to track the quote state the pass above already proved it can.
 *
 * It keeps the quote characters themselves, because dropping them would join two
 * strings into one run and a scan for a character between them would read across
 * the boundary.
 */
function withoutText(withComments: string): string {
  let out = "";
  let at = 0;
  let quote = "";
  while (at < withComments.length) {
    const here = withComments[at];
    if (quote === "") {
      if (here === '"' || here === "'" || here === "`") quote = here;
      out += here;
      at += 1;
      continue;
    }
    if (here === "\\") {
      out += "  ";
      at += 2;
      continue;
    }
    if (here === quote) {
      quote = "";
      out += here;
      at += 1;
      continue;
    }
    out += here === "\n" ? "\n" : " ";
    at += 1;
  }
  return out;
}

const CODE = new Map(
  sourceFiles().map((file) => [file, withoutComments(readFileSync(path.join(WEB, file), "utf8"))]),
);

const CODE_WITHOUT_TEXT = new Map([...CODE].map(([file, code]) => [file, withoutText(code)]));

function sitesIn(
  sources: ReadonlyMap<string, string>,
  needle: string,
): readonly string[] {
  const hits: string[] = [];
  for (const [file, code] of sources) {
    code.split("\n").forEach((line, at) => {
      if (line.includes(needle)) hits.push(`${file}:${at + 1}`);
    });
  }
  return hits;
}

function sitesOf(needle: string): readonly string[] {
  return sitesIn(CODE, needle);
}

/** How many sites each file holds, which is the shape both allowlists are keyed by. */
function countByFile(sites: readonly string[]): Record<string, number> {
  const byFile = new Map<string, number>();
  for (const site of sites) {
    const file = site.slice(0, site.lastIndexOf(":"));
    byFile.set(file, (byFile.get(file) ?? 0) + 1);
  }
  return Object.fromEntries(byFile);
}

function allowedCounts(
  allowlist: Readonly<Record<string, { readonly count: number }>>,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(allowlist).map(([file, { count }]) => [file, count]),
  );
}

describe("the separator this surface puts between two facts", () => {
  it("is the one fact-run.ts declares, so a run breaks only after the mark", () => {
    expect([...FACT_SEPARATOR]).toEqual([NBSP, "·", " "]);
  });

  /**
   * A TEXT NODE IS NEVER A NAME, which is what makes this form a flat ban with
   * no allowlist. It is rendered, so it is always in a line that can wrap, and
   * SlotPickerDialog.tsx holds the pattern that replaces it.
   */
  it("stands between two elements as the constant, never as a hand-spelled text node", () => {
    expect(sitesOf(TEXT_NODE)).toEqual([]);
  });

  it("joins a run of facts as the constant, except where a listed site says why not", () => {
    expect(countByFile(sitesOf(`.join("${PLAIN}")`))).toEqual(allowedCounts(HAND_SPELLED_JOINS));
  });

  it("is never JSX text, whichever way the braces around it fall", () => {
    expect(countByFile(sitesIn(CODE_WITHOUT_TEXT, MARK))).toEqual(allowedCounts(JSX_TEXT_MARKS));
  });

  /**
   * A BYTE NO READER OF THE SOURCE CAN SEE, which is the blindness fact-run.ts
   * spells its own `NBSP` as a `String.fromCharCode` call to avoid. Two of
   * these stood in code until unit 188, in `layout-extent.ts` around a `×` and
   * in `ExposureLayersField.tsx` between a layer and its area, and in both the
   * comment beside them and the character could have disagreed indefinitely.
   * `unbroken`, `withUnit`, `factRun` and `FACT_SEPARATOR` are the four
   * spellings that say which character they mean.
   */
  it("is never a raw U+00A0 typed into a string, which a reviewer cannot tell from a space", () => {
    expect(sitesOf(NBSP)).toEqual([]);
  });
});
