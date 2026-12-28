import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { computeAccessibleName } from "dom-accessibility-api";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import SlotForm, { EMPTY_SLOT_FORM } from "@/app/(beta)/slots/SlotForm";
import TimetableCard from "@/app/(beta)/slots/timetables/TimetableCard";
import { labToday } from "@/lib/beta/lab-time";
import { resolvedTimetable } from "@/lib/beta/slot-timetables";

/**
 * WHAT A READER GETS, MEASURED OFF A DOM RATHER THAN OFF THE SOURCE THAT WROTE
 * IT. Every other gate on this surface's markup reads the `.tsx` as text, and
 * one of them has now been wrong about a thing the file plainly said.
 *
 * The width claim in field-markup.test.ts was the measured case. It resolved a
 * box's width by walking the source for `width: "…"`, which is a parser, and a
 * parser has bugs: unit 185 shipped one that ran past a width that was not a
 * literal and read the NEXT call's instead, so the slot form's 날짜 box was
 * reported as the `digits` belonging to 가용시간 three lines below. That bug was
 * found by tripping over it. Nothing in the gates could have found it, because
 * what was being asserted was the spelling of the code and not the class the
 * box comes out wearing.
 *
 * So this file renders the two forms and reads the answer. `closest(".field")`
 * gives the class the box actually has and `computeAccessibleName` gives the
 * name assistive technology is handed, both out of a real DOM. There is no
 * expression to resolve and nothing to go quiet: a box that is not there fails
 * the query, and a width behind a ternary, a helper or a lookup table reads the
 * same as a literal because it has already been evaluated.
 *
 * STATIC MARKUP AND NOT A CLIENT RENDER, which is the one thing this file does
 * not prove. `renderToStaticMarkup` is the renderer that produces the HTML a
 * reader is first served, so every class and every name below is one somebody
 * really receives, but no effect has run. A box that only exists after
 * hydration would be absent here, and the counts below are what say so rather
 * than a pass on an empty document.
 *
 * AND NO LAYOUT, WHICH IS WHERE THIS STOPS AND THE HARNESS STARTS. jsdom
 * resolves no cascade and measures no pixel, so the claim here is which width
 * token the box asked for. Whether that token is wide enough for what goes in
 * it is `drive fields`' question, and field-width.ts holds the figures.
 *
 * ENVIRONMENT `node`, WITH jsdom AS A LIBRARY, AND THE ALTERNATIVE WAS MEASURED.
 * Vitest's per-file environment pragma works, and it costs 386ms per file to
 * construct that environment against the 0.2ms a node one takes; worse, vitest
 * resolves the environment package relative to its own install, so a worktree
 * running the main checkout's vitest binary, which is what this repo's gate line
 * does, dies on `Cannot find package 'jsdom'`. Building the document here leaves
 * `test.environment` at `node` for all 129 files and runs under either binary.
 *
 * THE PRAGMA IS NOT SPELLED ANYWHERE ABOVE AND THAT IS DELIBERATE. Vitest scans
 * the file's own text for it, so naming it in prose sets it: the first draft of
 * this docblock quoted the line it was arguing against and the run died on the
 * import it was explaining. A mention of that mark is a use of it.
 */

/* Both forms call `useRouter` on render and neither reaches it from here. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

/**
 * The forms, one entry per arm that changes which boxes exist.
 *
 * BOTH ARMS OF EACH, because the step type decides the box set and the 날짜
 * box's own sentence is on the arm that rations nothing. One arm per form would
 * leave a sentence this file exists to measure undrawn.
 *
 * KEYED AND NOT A LIST OF PAIRS, so the arm's name is the key the failures below
 * print and so no element sits in an array wanting a `key` prop it has no list
 * to be identified in.
 */
const FIXTURES: Readonly<Record<string, ReactElement>> = {
  "SlotForm ebeam_litho": (
    <SlotForm target={{ kind: "open" }} initial={EMPTY_SLOT_FORM} owners={[]} />
  ),
  "SlotForm cvd": (
    <SlotForm
      target={{ kind: "open" }}
      initial={{ ...EMPTY_SLOT_FORM, stepType: "cvd", requirementSet: "" }}
      owners={[]}
    />
  ),
  "TimetableCard ebeam_window": (
    <TimetableCard
      timetable={resolvedTimetable("ebeam_window", {
        anchorDate: "2026-12-04",
        everyWeeks: 1,
        durationMinutes: 480,
        beamCurrentNa: 2,
        ebeamLoadingCount: 4,
      })}
      placed={[]}
      today="2026-12-01"
    />
  ),
  "TimetableCard cvd_oxide_lp": (
    <TimetableCard
      timetable={resolvedTimetable("cvd_oxide_lp", {
        anchorDate: "2026-12-04",
        everyWeeks: 2,
        durationMinutes: null,
        beamCurrentNa: null,
        ebeamLoadingCount: null,
      })}
      placed={[]}
      today="2026-12-01"
    />
  ),
};

const RENDERED = Object.entries(FIXTURES).map(([name, element]) => ({
  name,
  document: documentOf(element),
}));

/** Every `.field` box with the control it holds, which is the unit every case below reads. */
const BOXES = RENDERED.flatMap(({ name, document }) =>
  [...document.querySelectorAll(".field")].flatMap((field) => {
    const control = field.querySelector("input, select, textarea");
    return control === null ? [] : [{ form: name, field, control }];
  }),
);

const PICKER_TYPES = ["date", "time", "datetime-local"];

const PICKERS = BOXES.filter((box) =>
  PICKER_TYPES.includes(box.control.getAttribute("type") ?? ""),
);

const nameOf = (box: { readonly control: Element }) => box.control.getAttribute("name");

describe("standing run placement", () => {
  it.each([
    [false, "ok", "정기 배치 중", "정기 배치 중단"],
    [true, "danger", "정기 배치 중단됨", "정기 배치 다시 시작"],
  ] as const)("pairs the status with its switch and keeps the schedule editable (stopped %s)", (stopped, tone, state, action) => {
    const today = labToday();
    const timetable = resolvedTimetable("cvd_oxide_lp", {
      anchorDate: today,
      everyWeeks: 2,
      durationMinutes: null,
      beamCurrentNa: null,
      ebeamLoadingCount: null,
    });
    const doc = documentOf(
      <TimetableCard timetable={timetable} placed={[]} today={today} stopped={stopped ? { open: [] } : null} />,
    );
    const badge = doc.querySelector(`.state-badge[data-tone="${tone}"][role="status"]`);
    expect(badge?.textContent).toBe(state);
    const button = badge?.nextElementSibling;
    expect(button?.matches('button[type="button"]')).toBe(true);
    expect(button && computeAccessibleName(button)).toBe(`${doc.querySelector("h2")?.textContent} · ${action}`);
    expect(doc.querySelectorAll("input:enabled:not([readonly])")).toHaveLength(2);
  });
});

describe("the boxes these forms really draw", () => {
  /**
   * A FIGURE PER ARM, because every case below passes on a document with
   * nothing in it, and a render that lost its boxes to a failed import or to a
   * guard that only clears on hydration is exactly the shape that produces one.
   */
  it("renders a box set on every arm, so no case below passes on an empty document", () => {
    const counts = RENDERED.map(({ name, document }) => [
      name,
      document.querySelectorAll(".field").length,
    ]);
    expect(counts).toEqual([
      ["SlotForm ebeam_litho", 7],
      ["SlotForm cvd", 3],
      ["TimetableCard ebeam_window", 5],
      ["TimetableCard cvd_oxide_lp", 2],
    ]);
  });

  /**
   * THE SURFACE'S PICKERS ARE A LIST AND NOT A PARSE, which is all that is left
   * here of the sweep this file replaced.
   *
   * The width claim is rendered below and covers only what is rendered, so a
   * third form growing a date box would sit outside it. This is the scan that
   * says so. It resolves no width and reads no call: it names the files that
   * hold a picker, so a new one fails here and the author adds a fixture above.
   * A list of file names is the one thing a text scan cannot be subtly wrong
   * about, because a miss changes the list rather than one entry's value.
   */
  it("has no picker box on the surface outside the forms rendered here", () => {
    const beta = path.resolve(import.meta.dirname, "../../app/(beta)");
    const tsx = (dir: string): readonly string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return tsx(full);
        return entry.name.endsWith(".tsx") ? [full] : [];
      });
    const holding = tsx(beta)
      .filter((file) => {
        /* Comments first: three docblocks on this surface quote a picker tag. */
        const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
        return PICKER_TYPES.some((type) => source.includes(`type="${type}"`));
      })
      .map((file) => path.relative(beta, file))
      .sort();
    expect(holding).toEqual([
      "slots/SlotForm.tsx",
      "slots/timetables/TimetableCard.tsx",
    ]);
  });

  it("finds a picker box on every arm it rendered", () => {
    expect(PICKERS.map((box) => box.form)).toEqual([
      "SlotForm ebeam_litho",
      "SlotForm cvd",
      "TimetableCard ebeam_window",
      "TimetableCard cvd_oxide_lp",
    ]);
  });
});

/**
 * A BOX THE BROWSER DRAWS A PICKER INSIDE IS NOT A DIGITS BOX, read off the box
 * rather than out of the call that sized it.
 *
 * field-width.ts measured the figures and states them in prose: a date
 * control's widest content is its own empty placeholder rather than any value,
 * `yyyy. mm. dd. -- --:--` at 155px under a Korean locale against 149px for a
 * filled `2026-12-02T09:00`, and Chromium's picker takes 24px more inside the
 * box. That lands it at 179px, inside `name`, where the 104px `digits` token
 * leaves 54px of room.
 *
 * `시작 시각` was a `digits` box and that is what it cost. Measured at 1440 and
 * again at 400, since the token is a fixed width: box 104px, room 54px, the
 * value `오전 10:00` 75px, so the box was 21px short of its own content. On
 * screen it read `오전 1(` with the clock glyph overlapping, which is an
 * operator who cannot read the figure they are in the middle of changing. Unit
 * 148 removed that box and the slot form's own `시작` with it, because the lab
 * never decides an hour: `그냥 날짜만 하자.` What remains is one date box per
 * form.
 */
describe("the width a date or time box takes", () => {
  it("gives every picker box room for its own placeholder and picker", () => {
    const narrow = PICKERS.filter((box) => box.field.classList.contains("field-digits")).map(
      (box) => `${box.form}: ${nameOf(box)} in a digits box`,
    );
    expect(narrow).toEqual([]);
  });

  /**
   * The class in full rather than the one member above, so a box losing its
   * width class altogether fails here rather than passing. `field` on its own
   * is the full column, which field-markup.ts calls the honest answer for a
   * control no width can size and which is the wrong answer for a date.
   */
  it("sizes both pickers by the same token, which is the one the measurement names", () => {
    expect(PICKERS.map((box) => box.field.className)).toEqual([
      "field field-name",
      "field field-name",
      "field field-name",
      "field field-name",
    ]);
  });
});

/**
 * D234 AND D310 AS THE ACCESSIBILITY TREE ANSWERS THEM.
 *
 * A labelable control wrapped in a `<label>` is named by that label's whole
 * text, and every sentence this surface writes under a box sits inside that
 * label, so the sentence joins the name: measured in Chrome's own tree on
 * `/slots/timetables`, the cadence box answered to
 * `주기 (주) 1은 매주, 2는 격주입니다.` with an empty description, and the same
 * sentence stood after it as a text node. A reader hears it twice.
 *
 * THE NAME IS COMPUTED AND NOT PATTERN-MATCHED. `dom-accessibility-api`
 * implements the accname spec Chrome implements, which is what makes this the
 * same reading rather than an approximation of it. The sweep in
 * field-markup.test.ts can only ask whether the spread is written down; this
 * asks what the spread produced, and it says so in the words a reader hears.
 */
describe("no box on these forms folds a sentence into its own name", () => {
  const SPEAKING = BOXES.filter((box) => box.field.querySelector("small, p") !== null);

  /**
   * An exact figure rather than a floor, because a sentence vanishing is the
   * other direction this file cares about: nine is what the four arms draw, and
   * a box that stops saying anything would stop being measured here with
   * nothing saying so.
   */
  it("finds the speaking boxes, which are the only ones at risk", () => {
    expect(SPEAKING.length).toBe(9);
  });

  it("names every speaking box by its caption alone", () => {
    const folded = SPEAKING.flatMap((box) => {
      const caption = box.field.querySelector("span")?.textContent ?? "";
      const name = computeAccessibleName(box.control);
      return name === caption ? [] : [`${box.form}: "${caption}" is named "${name}"`];
    });
    expect(folded).toEqual([]);
  });

  /**
   * THE HALF A TEXT SCAN CANNOT REACH AT ALL. field-markup.ts's docblock says a
   * form that copies the pattern and spells the id differently has a
   * `describedby` pointing at nothing, which no gate here caught and no
   * screenshot shows. A scan sees an `id=` on the sentence and is satisfied; a
   * document says whether the two strings are the same one.
   */
  it("binds every drawn sentence to the box it is under", () => {
    const dangling = SPEAKING.flatMap((box) => {
      const described = (box.control.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .filter((id) => id !== "");
      const under = new Set([...box.field.querySelectorAll("small, p")].map((said) => said.id));
      if (described.length === 0) return [`${box.form}: ${nameOf(box)} describes nothing`];
      return described
        .filter((id) => !under.has(id))
        .map((id) => `${box.form}: ${nameOf(box)} describes ${id}, which is not under it`);
    });
    expect(dangling).toEqual([]);
  });
});
