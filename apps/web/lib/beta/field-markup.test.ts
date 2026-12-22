import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIELD_SENTENCES } from "./field-aria";
import { fieldMarkup } from "./field-markup";

const box = (
  base: string,
  caption: string,
  drawn: Parameters<typeof fieldMarkup>[0]["drawn"],
) => fieldMarkup({ base, caption, width: "name", drawn });

describe("what one box's markup is", () => {
  it("names the box by its caption alone, so the sentence is not part of the name", () => {
    expect(box("b", "주기 (주)", { hint: true }).control["aria-label"]).toBe("주기 (주)");
  });

  it("points the box at the sentence it draws", () => {
    const hinted = box("b", "주기 (주)", { hint: true });
    expect(hinted.control["aria-describedby"]).toBe(hinted.id.hint);
  });

  /**
   * The label was already correct without aria, and writing the caption again
   * would be a second spelling of it. FieldBoxes made this decision first and
   * field-markup.ts's own docblock argues it.
   */
  it("leaves a box that draws no sentence named by its label", () => {
    expect(box("b", "담당자", {})).toMatchObject({ control: {} });
    expect(box("b", "담당자", { hint: false, problem: false }).control).toEqual({});
  });

  it("describes a box by every sentence it is drawing and by no sentence it is not", () => {
    const both = box("b", "기준일", { hint: true, problem: true });
    expect(both.control["aria-describedby"]).toBe(`${both.id.hint} ${both.id.problem}`);
    expect(both.control["aria-describedby"]).not.toContain(both.id.offer);
  });

  /**
   * A reader hears the descriptions in this order, and the caller draws them in
   * it, so a refusal cannot be announced before the rule it broke.
   */
  it("orders the descriptions the way the label draws them, whatever order the caller asks in", () => {
    const refused = box("b", "직접 입력한 이름", { offer: true, problem: true });
    expect(refused.control["aria-describedby"]).toBe(`${refused.id.problem} ${refused.id.offer}`);
  });

  it("gives every sentence an id under the base, so two boxes of one form never share one", () => {
    const first = box("card-anchorDate", "기준일", { hint: true });
    const second = box("card-everyWeeks", "주기 (주)", { hint: true });
    expect(new Set([...Object.values(first.id), ...Object.values(second.id)]).size).toBe(
      FIELD_SENTENCES.length * 2,
    );
  });

  it("gives the same box the same ids on every render, so nothing has to remember them", () => {
    expect(box("b", "기준일", { hint: true }).id).toEqual(box("b", "기준일", { problem: true }).id);
  });

  /**
   * THE HALF THAT USED TO BE A SECOND CALL. D310 is this: the class came out of
   * field-width.ts and the name out of field-aria.ts, so a label could be given
   * a width with nobody having answered what its box is called.
   */
  it("answers the class and the name together, so neither can be had without the other", () => {
    const named = fieldMarkup({
      base: "b",
      caption: "기준일",
      width: "name",
      drawn: { hint: true },
    });
    expect(named.className).toBe("field field-name");
    expect(named.control["aria-label"]).toBe("기준일");
  });

  it("carries the base class with every width, so no call site spells it beside the width", () => {
    for (const width of ["digits", "code", "catalog", "name", "prose"] as const) {
      const sized = fieldMarkup({ base: "b", caption: "값", width, drawn: {} });
      expect(sized.className.split(" "), width).toEqual(["field", `field-${width}`]);
    }
  });

  /**
   * A width for a control with no box would be a claim about pixels nothing
   * draws, so `widget` adds no modifier. The markup is what the absent width it
   * replaced produced, which is what makes D331 a type change and not a visual
   * one here.
   */
  it("gives a control with no box the base class alone", () => {
    expect(fieldMarkup({ base: "b", caption: "값", width: "widget", drawn: {} }).className).toBe(
      "field",
    );
  });
});

/**
 * THE SWEEP IS THE HALF THAT STOPS THE TWELFTH AUTHOR. D234 was eleven labels
 * that each folded a sentence into their box's name, and nothing in the gates
 * saw it: it type-checks, it lints, and it looks right in every screenshot.
 *
 * WHAT IT GATES ON IS THE SPREAD, AND TWO EARLIER VERSIONS GATED ON LESS. The
 * first read the label's source for `aria-describedby`, which failed on every
 * label that had just been corrected, because the attribute comes out of this
 * module's return and no longer appears in the markup at all. The second read
 * each sentence element for an `id`, which is better and is still here, but it
 * could only see a sentence written literally inside a `<label>`: it was blind
 * to one returned from a helper, the way TimetableCard's refusal line is, and
 * the test said so and left the next author to be careful.
 *
 * SO THE THIRD DOES NOT LOOK FOR THE SENTENCE. A box asks fieldMarkup for its
 * class, and that same answer carries the control's name, which is empty
 * exactly when the box says nothing. So a label that takes the class and never
 * spreads the control is the defect, whether its sentence is literal, behind a
 * helper, or not there yet, and that is a thing a text scan can see. A sentence
 * added to such a label later needs no gate at all, because the spread is
 * already on the control.
 */
const BETA = path.resolve(import.meta.dirname, "../../app/(beta)");

function tsxFiles(dir: string): readonly string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

/**
 * Comments go first, because this file's own prose quotes `<label>` and
 * `<small>` and several of the components it is about argue about them at
 * length. A scan that reads a docblock reports a defect in a sentence.
 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (run) => run.replace(/[^\n]/g, " "));
}

/** Each `<label>` ... `</label>` run, nesting counted, as the source writes it. */
function labelRuns(source: string): readonly string[] {
  const runs: string[] = [];
  for (const open of source.matchAll(/<label\b/g)) {
    const from = open.index;
    let depth = 0;
    let at = from;
    while (at < source.length) {
      if (source.startsWith("<label", at)) {
        depth += 1;
        at += "<label".length;
      } else if (source.startsWith("</label>", at)) {
        depth -= 1;
        at += "</label>".length;
        if (depth === 0) break;
      } else {
        at += 1;
      }
    }
    runs.push(source.slice(from, at));
  }
  return runs;
}

/** Each `<small …>` or `<p …>` opening tag in the run, as written. */
function sentenceTags(run: string): readonly string[] {
  return [...run.matchAll(/<(?:small|p)\b[^>]*>/g)].map((tag) => tag[0]);
}

/**
 * Each `className={<box>.className}` in the source, as the expression that
 * asked for it.
 *
 * The expression is the whole of what stands before `.className`, so the two
 * halves of one box compare as text: `boxFor("anchorDate")` taking the class
 * has to be `boxFor("anchorDate")` spreading the control, and a run that reads
 * one key's class while spreading another key's name is as much a defect as a
 * missing spread.
 */
function boxExpressions(source: string): readonly string[] {
  return [...source.matchAll(/className=\{([^{}]+)\.className\}/g)].map((hit) => hit[1]);
}

const SURFACE = tsxFiles(BETA).map((file) => ({
  file: path.relative(BETA, file),
  source: withoutComments(readFileSync(file, "utf8")),
}));

describe("no box on the beta surface takes a class without a name", () => {
  it("spreads the control of every box it asks a class for", () => {
    const offenders = SURFACE.flatMap(({ file, source }) =>
      boxExpressions(source)
        .filter((expression) => !source.includes(`{...${expression}.control}`))
        .map((expression) => `${file}: ${expression}.className with no {...${expression}.control}`),
    );
    expect(offenders).toEqual([]);
  });

  /**
   * The other way to get a field label, which is to write its class out.
   *
   * THE SWEEP ABOVE READS `fieldMarkup`'s OWN SHAPE, so a label that never
   * calls it is a label the sweep cannot see at all. Eight did: one on the
   * login form, three per line in the 유의사항 card and the two name boxes in
   * each of the catalog's add form and its pen. None of them said anything
   * under itself, so nothing was wrong on screen and that is exactly why it
   * went uncaught for as long as it did. The open path is the one D310 closed
   * everywhere else: a sentence added under such a label folds into its box's
   * own accessible name, which is D234, and no gate here would have looked.
   *
   * The unit that merged the two halves wrote this case and dropped it, because
   * two of the three files were outside its own list and it would have failed
   * on a branch that could not fix them. The labels moved in the wave after,
   * and this is that case.
   *
   * `field` ON ITS OWN AND NOT THE WIDTH CLASSES, because `WIDTH_CLASS` is the
   * one place that composes those and a hand-written `field field-digits` would
   * have to spell this one too.
   */
  it("leaves no label spelling its own field class", () => {
    const written = SURFACE.filter(({ source }) =>
      /className="field(?: |")/.test(source),
    ).map(({ file }) => file);

    expect(written).toEqual([]);
  });

  it("finds the boxes at all, so a passing run is not an empty one", () => {
    expect(SURFACE.flatMap(({ source }) => boxExpressions(source)).length).toBeGreaterThan(20);
  });
});

describe("no label on the beta surface folds a sentence into its box's name", () => {
  it("gives every such sentence an id, so the box can be described by it", () => {
    const offenders = SURFACE.flatMap(({ file, source }) =>
      labelRuns(source)
        .flatMap(sentenceTags)
        .filter((tag) => !/\bid=/.test(tag))
        .map((tag) => `${file}: ${tag}`),
    );
    expect(offenders).toEqual([]);
  });

  it("names the control of every label that draws one, so the sentence is a description", () => {
    const offenders = SURFACE.flatMap(({ file, source }) =>
      labelRuns(source)
        .filter((run) => sentenceTags(run).length > 0 && !run.includes(".control}"))
        .map((run) => `${file}: ${run.slice(0, 60)}`),
    );
    expect(offenders).toEqual([]);
  });
});

/**
 * THE WIDTH CLAIM LEFT THIS FILE AND IS IN field-render.test.tsx, WHICH RENDERS
 * THE TWO FORMS AND READS THE BOX.
 *
 * It was here as a source walk that resolved each picker's width by matching
 * `width: "…"` and mapping the token a label's expression named. That is a
 * parser, and unit 185 shipped a bug in it: the walk ran past a width that was
 * not a literal and into the next call's, so the slot form's 날짜 box was
 * reported as the `digits` belonging to 가용시간 three lines below. Bounding the
 * span at the statement's own `;` fixed that instance and left the shape, which
 * is that the gate asserted the spelling of the code rather than the class the
 * box comes out wearing. A width behind a ternary, a helper or a lookup table is
 * a width this file could not read, and the lookup table is what TimetableCard
 * uses.
 *
 * A render has no expression to resolve. `closest(".field")` answers with the
 * class the box has after every indirection has been evaluated, and the two
 * sweeps below stay here because they are about the whole surface, which no
 * render reaches: 125 `.tsx` files, most of them behind a router, a session and
 * a database read. The split is that the sweeps gate the corpus and the render
 * measures what a reader gets.
 */
