import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import StepGlyph from "../../app/(beta)/steps/StepGlyph";
import { STEP_GLYPHS, type GlyphName } from "./step-glyph";
import { declaration, rulesOf } from "./testing/css-rules";

/**
 * The eleven drawings and the motion each one takes, checked where a browser
 * cannot be asked and a screenshot cannot show it.
 *
 * Five of these cost a real debugging round while the art was designed. A part
 * class claimed by two glyphs, where the later rule wins and the earlier glyph
 * silently runs the other's motion. A sliding strip shorter than its own
 * travel, which empties its window halfway through, or a travel that is not a
 * whole number of pitches, which jumps at the loop boundary. A rule naming a
 * class no drawing carries, or a mistyped keyframe, both of which pass every
 * other gate here and simply do not run. Two clips sharing an id, which is
 * document-global where the index puts eleven drawings in one document. And a
 * geometry animation ending somewhere other than the attribute its element
 * carries, which leaves the drawing moved once motion is off.
 */

const ART = path.resolve(import.meta.dirname, "../../app/(beta)/steps");
const STYLESHEET = readFileSync(path.join(ART, "step-glyph.css"), "utf8");
/** The file with its prose taken out, so a hazard named in a comment is not read as one committed. */
const DECLARED = STYLESHEET.replace(/\/\*[\s\S]*?\*\//g, "");
const RULES = rulesOf(STYLESHEET);
const REDUCED = "@media (prefers-reduced-motion: reduce)";

const GLYPHS = [...new Set(Object.values(STEP_GLYPHS))] as readonly GlyphName[];

/**
 * What each drawing moves, and what each moving part is. motion.test.ts's
 * MAY_MOVE list kept per glyph, for the reason its own header gives: a count
 * cannot catch motion spreading, and a named list can, because adding a
 * forty-first means writing down what it is.
 */
const GLYPH_MOTION: Readonly<Record<GlyphName, Readonly<Record<string, string>>>> = {
  "wafer-cut": {
    cutv: "the vertical cut line being drawn across the chip",
    cuth: "the horizontal one, a beat behind it",
    ticks: "the alignment ticks the cut leaves behind",
  },
  beaker: {
    wave: "the bath filling to its level",
    gloss: "the clean surface catching the light once it is full",
  },
  spinner: {
    drop: "the drop of resist flattening into a layer",
    hatch: "the chuck turning, in three accelerating stages",
  },
  "beam-column": {
    beam: "the beam sweeping across the resist",
    whole: "the unbroken resist layer the sweep starts on",
    parts: "what is left of it once the developer has run",
    e1: "the first window the beam exposes",
    e2: "the second, after the first, because a beam writes one figure at a time",
    work: "the chip going under the developer and coming back",
    bath: "the developer wave itself",
  },
  trench: {
    floors: "the trench floors sinking",
    walls: "the trench walls drawing down to meet them",
    res: "the resist above them thinning as it is consumed",
  },
  "film-stack": {
    g1: "a precursor particle arriving from the chamber wall",
    g2: "a second, offset in time",
    g3: "a third",
    g4: "a fourth",
    film: "the film growing upward off the chip's top face",
  },
  "mask-light": {
    src: "the lamp flashing",
    rays: "its light reaching the resist",
    whole: "the unbroken resist layer the flash starts on",
    parts: "what is left of it once the developer has run",
    e1: "one exposed window",
    e2: "the other, at the same moment, which is what a flash does and a beam does not",
    work: "the chip going under the developer and coming back",
    bath: "the developer wave itself",
  },
  "crucible-plume": {
    m1: "a vapour particle rising off the crucible",
    m2: "a second, offset in time",
    m3: "a third",
    film: "the film growing downward off the chip's underside",
  },
  "polish-pad": {
    hatch: "the pad turning under the chip, at its own rate",
    layer: "the layer being taken down",
    headgrp: "the chuck and chip following it down",
  },
  blade: {
    kerf: "the kerf being cut through the whole die",
    pl: "the left piece parting once the cut is through",
    pr: "the right piece parting with it",
  },
  // 움직임 없음, settled by the owner. 기타 is the step the other ten do not
  // name, and lettering that moved would be claiming it is a process.
  "etc-letters": {},
};

/** Parts a glyph hides at rest and reveals only while it plays. */
const HIDDEN_AT_REST: Readonly<Record<string, readonly string[]>> = {
  "wafer-cut": ["cut"],
  beaker: ["gloss"],
  "beam-column": ["whole", "bath", "exp"],
  "mask-light": ["whole", "bath", "exp"],
  blade: ["kerf"],
};

const MARKUP = Object.fromEntries(
  GLYPHS.map((glyph) => [glyph, renderToStaticMarkup(createElement(StepGlyph, { glyph }))]),
) as Readonly<Record<GlyphName, string>>;

const SCOPE = /\.step-glyph\[data-glyph="([a-z0-9-]+)"\]/;

function glyphOf(selector: string): string | null {
  return SCOPE.exec(selector)?.[1] ?? null;
}

/** The classes a selector names after its glyph, which is what it targets. */
function partsOf(selector: string): string[] {
  const scoped = SCOPE.exec(selector);
  if (scoped === null) return [];
  const tail = selector.slice(scoped.index + scoped[0].length);
  return [...tail.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]);
}

const ANIMATED = RULES.filter(
  (rule) => !rule.atRules.includes(REDUCED) && declaration(rule, "animation") !== null,
);

/** Every (glyph, part) the stylesheet animates, one entry per pair as written. */
const PAIRS = ANIMATED.flatMap((rule) => {
  const glyph = glyphOf(rule.selector);
  return partsOf(rule.selector).map((part) => ({
    glyph,
    part,
    animation: declaration(rule, "animation") ?? "",
    selector: rule.selector,
  }));
});

/** Every class the rendered drawing actually carries. */
function classesInMarkup(glyph: GlyphName): Set<string> {
  const found = new Set<string>();
  for (const match of MARKUP[glyph].matchAll(/class="([^"]*)"/g)) {
    for (const name of match[1].split(/\s+/).filter(Boolean)) found.add(name);
  }
  return found;
}

/** Every attribute of every element carrying one class, in document order. */
function attributesOf(glyph: GlyphName, part: string): Array<Record<string, string>> {
  const found: Array<Record<string, string>> = [];
  for (const tag of MARKUP[glyph].matchAll(/<([a-z]+)\s([^>]*)>/g)) {
    const attributes: Record<string, string> = {};
    for (const pair of tag[2].matchAll(/([a-z-]+)="([^"]*)"/g)) attributes[pair[1]] = pair[2];
    if ((attributes.class ?? "").split(/\s+/).includes(part)) found.push(attributes);
  }
  return found;
}

describe("no two drawings claim the same part", () => {
  it("animates something at all, so an empty sweep cannot pass", () => {
    expect(PAIRS.length).toBeGreaterThan(30);
  });

  it("defines each (glyph, part) pair exactly once", () => {
    const counted = new Map<string, number>();
    for (const pair of PAIRS) {
      const key = `${pair.glyph} .${pair.part}`;
      counted.set(key, (counted.get(key) ?? 0) + 1);
    }
    const twice = [...counted].filter(([, times]) => times > 1).map(([key]) => key);
    expect(twice).toEqual([]);
  });

  it("scopes every motion rule by exactly one glyph, so a bare part class cannot win a tie", () => {
    const unscoped = ANIMATED.filter((rule) => glyphOf(rule.selector) === null || partsOf(rule.selector).length === 0);
    expect(unscoped.map((rule) => rule.selector)).toEqual([]);
  });

  it("moves what the list above says it moves, and nothing else", () => {
    const declared = Object.entries(GLYPH_MOTION)
      .flatMap(([glyph, parts]) => Object.keys(parts).map((part) => `${glyph} .${part}`))
      .sort();
    expect([...new Set(PAIRS.map((pair) => `${pair.glyph} .${pair.part}`))].sort()).toEqual(declared);
  });
});

describe("every rule reaches something", () => {
  it("names only parts the drawing carries", () => {
    const missing = PAIRS.filter((pair) => !classesInMarkup(pair.glyph as GlyphName).has(pair.part));
    expect(missing.map((pair) => `${pair.glyph} .${pair.part}`)).toEqual([]);
  });

  it("hides only parts the drawing carries", () => {
    const missing = Object.entries(HIDDEN_AT_REST).flatMap(([glyph, parts]) =>
      parts.filter((part) => !classesInMarkup(glyph as GlyphName).has(part)).map((part) => `${glyph} .${part}`),
    );
    expect(missing).toEqual([]);
  });

  it("uses every keyframe it defines and defines every keyframe it uses", () => {
    const defined = [...DECLARED.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]);
    const used = PAIRS.map((pair) => pair.animation.split(/\s+/)[0]);
    expect(defined.filter((name) => !used.includes(name))).toEqual([]);
    expect([...new Set(used)].filter((name) => !defined.includes(name))).toEqual([]);
  });

  it("prefixes every keyframe, because a keyframe name is document-global", () => {
    const defined = [...DECLARED.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]);
    expect(defined.filter((name) => !name.startsWith("glyph-"))).toEqual([]);
  });
});

describe("the gesture is the card's own", () => {
  it("plays on the hover and the focus the card already answers, and on nothing at rest", () => {
    const loose = ANIMATED.filter(
      (rule) => !rule.selector.includes(":hover") || !rule.selector.includes(":focus-visible"),
    );
    expect(loose.map((rule) => rule.selector)).toEqual([]);
  });

  it("loops every animation, so a fresh hover needs no script to restart it", () => {
    const once = PAIRS.filter((pair) => !pair.animation.includes("infinite"));
    expect(once.map((pair) => `${pair.glyph} .${pair.part}`)).toEqual([]);
  });
});

describe("prefers-reduced-motion", () => {
  const inside = RULES.filter((rule) => rule.atRules.includes(REDUCED));

  it("stops every animation and every transition on every part", () => {
    const covering = inside.filter((rule) => rule.selector.includes(".step-glyph"));
    expect(covering.length).toBeGreaterThan(0);
    for (const rule of covering) {
      expect(declaration(rule, "animation")).toBe("none !important");
      expect(declaration(rule, "transition")).toBe("none !important");
    }
    // The drawings and their insides are two selectors, because the `[class]`
    // half cannot reach the `<svg>` itself.
    expect(covering.flatMap((rule) => rule.selector.split(",").map((part) => part.trim()))).toEqual([
      ".beta-root .step-glyph",
      ".beta-root .step-glyph [class]",
    ]);
  });
});

describe("a stroke is never scaled", () => {
  /**
   * `scaleY` on a stroked rect stretches the stroke with the shape, and the
   * usual cure pins it to screen pixels instead, so at a 72px glyph over a 64
   * viewBox one element draws 3px while its neighbours draw 3.4. The owner
   * reported that as 테두리 두께가 일정하지 않은. A layer that grows animates `y`
   * and `height`; one that has to grow upward sits in a flip whose determinant
   * is 1.
   */
  it("grows no layer by scaling it, and pins no stroke to the screen", () => {
    expect(DECLARED).not.toMatch(/scale[XY]\(/);
    expect(DECLARED).not.toContain("vector-effect");
    for (const glyph of GLYPHS) expect(MARKUP[glyph], glyph).not.toContain("vector-effect");
  });
});

describe("a sliding strip is longer than its travel", () => {
  /**
   * Both figures come out of the markup rather than being written down, so a
   * stroke added to a strip or a keyframe retimed is checked rather than
   * remembered. The coater ran dry at seven strokes against a travel of 90.
   */
  const STRIPS = [
    { glyph: "spinner", clip: "step-glyph-spinner-chuck", keyframe: "glyph-spinloop" },
    { glyph: "polish-pad", clip: "step-glyph-polish-pad-pad", keyframe: "glyph-slide11" },
  ] as const;

  for (const strip of STRIPS) {
    it(`${strip.glyph} carries whole pitches across its window`, () => {
      const hatch = attributesOf(strip.glyph, "hatch")[0];
      const strokes = [...hatch.d.matchAll(/M(-?[\d.]+) [\d.]+ L(-?[\d.]+)/g)].map((match) => ({
        from: Number(match[1]),
        to: Number(match[2]),
      }));
      const pitches = strokes.slice(1).map((stroke, index) => stroke.from - strokes[index].from);
      const pitch = pitches[0];
      const span = Math.max(...strokes.map((stroke) => stroke.to)) - Math.min(...strokes.map((stroke) => stroke.from));
      const clip = Number(/width="([\d.]+)"/.exec(MARKUP[strip.glyph].slice(MARKUP[strip.glyph].indexOf(strip.clip)))?.[1]);
      const keyframes = new RegExp(`@keyframes ${strip.keyframe}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(DECLARED)?.[1] ?? "";
      const travel = Math.max(
        ...[...keyframes.matchAll(/translateX\((-?[\d.]+)px\)/g)].map((match) => Math.abs(Number(match[1]))),
      );

      expect(new Set(pitches).size, "one pitch").toBe(1);
      expect(travel % pitch, `travel ${travel} over pitch ${pitch}`).toBe(0);
      expect(span, `span ${span} against window ${clip} plus travel ${travel}`).toBeGreaterThanOrEqual(clip + travel);
    });
  }
});

describe("an id is unique in the document the eleven share", () => {
  it("gives no two drawings the same id", () => {
    const ids = GLYPHS.flatMap((glyph) => [...MARKUP[glyph].matchAll(/ id="([^"]*)"/g)].map((match) => match[1]));
    expect(ids.length).toBe(new Set(ids).size);
    expect(ids.filter((id) => !id.startsWith("step-glyph-"))).toEqual([]);
  });

  it("resolves every reference inside its own drawing", () => {
    for (const glyph of GLYPHS) {
      const referenced = [...MARKUP[glyph].matchAll(/url\(#([^)]*)\)/g)].map((match) => match[1]);
      const declared = [...MARKUP[glyph].matchAll(/ id="([^"]*)"/g)].map((match) => match[1]);
      expect(referenced.filter((id) => !declared.includes(id)), glyph).toEqual([]);
    }
  });
});

/**
 * Where a drawing starts when the pointer arrives, and where it ends when the
 * pointer leaves, for every part that does not do both at its rest value.
 *
 * These held twenty-two parts across nine glyphs and nine parts across four
 * before the lead-ins went in. The stylesheet's header is where a lead-in is
 * explained and why an opening frame is not where a gesture starts.
 *
 * What is left is one conflict wearing two faces. `film-stack`'s four precursor
 * dots and `crucible-plume`'s three vapour dots are drawn at rest, and their
 * keyframes open and close on opacity 0, so a pointer arriving hides them and a
 * pointer leaving puts them back. No lead-in reaches it, because the gesture is
 * a one-way drift and a cycle that both starts and ends at the dot's own
 * position has to come back to it, which trades one jump on arrival for a
 * flicker that runs the whole time a pointer is on the card. `glyph-drift`
 * carries the two resolutions and both of them are the owner's to pick.
 */
const JUMPS_IN: Readonly<Record<string, readonly string[]>> = {
  "film-stack": ["g1", "g2", "g3", "g4"],
  "crucible-plume": ["m1", "m2", "m3"],
};

/**
 * The same seven, at the other end. Opacity and transform only: a geometry
 * animation that ends anywhere but its element's own attribute has no list at
 * all and simply fails, in "the resting frame is the still the owner approved".
 */
const JUMPS_OUT: Readonly<Record<string, readonly string[]>> = {
  "film-stack": ["g1", "g2", "g3", "g4"],
  "crucible-plume": ["m1", "m2", "m3"],
};

/**
 * The stills the owner has not been asked about, which is the only reason
 * either list above is not empty. It is a speed bump rather than a lock. A
 * retimed keyframe can still be written past both gates, but not without naming
 * the glyph here too, under a heading that says what that means.
 */
const UNSETTLED_STILLS = ["crucible-plume", "film-stack"] as const;

/** What a part shows with no animation on it, for the properties a keyframe can open on. */
function restValue(glyph: GlyphName, part: string, property: string): string | null {
  const elements = attributesOf(glyph, part);
  if (property === "opacity") {
    const hidden = HIDDEN_AT_REST[glyph] ?? [];
    return elements.some((el) => (el.class ?? "").split(/\s+/).some((name) => hidden.includes(name))) ? "0" : "1";
  }
  if (property === "transform") return "none";
  return elements[0]?.[property] ?? null;
}

function showsTheRestValue(declared: string, rest: string | null, property: string): boolean {
  if (rest === null) return false;
  const value = declared.trim();
  if (property === "transform") return /^(none|translate[XY]?\(\s*0(px)?\s*(,\s*0(px)?\s*)?\)|scale\(1\))$/.test(value);
  if (property === "d") return value.includes(rest);
  return Number(value.replace("px", "")) === Number(rest);
}

describe("where a drawing starts when the pointer arrives", () => {
  it("jumps exactly where the list above says it jumps", () => {
    const jumping = new Map<string, string[]>();
    for (const pair of PAIRS) {
      const glyph = pair.glyph as GlyphName;
      // A part that is invisible at rest cannot be seen to jump, and arriving is
      // the whole job of the six that are.
      if (restValue(glyph, pair.part, "opacity") === "0") continue;
      const name = pair.animation.split(/\s+/)[0];
      const body = new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(DECLARED)?.[1] ?? "";
      // Only a real opening frame. A keyframe written as `to { … }` alone has no
      // 0%, so the browser starts it from whatever the element already shows and
      // there is nothing to jump from.
      const opening = /(?:^|\})\s*(?:0%|from)[^{]*\{([^}]*)\}/.exec(body)?.[1] ?? "";
      for (const declared of opening.matchAll(/([a-z-]+)\s*:\s*([^;}]+)/g)) {
        const property = declared[1];
        if (!["opacity", "transform", "y", "height", "stroke-dashoffset", "d"].includes(property)) continue;
        if (showsTheRestValue(declared[2], restValue(glyph, pair.part, property), property)) continue;
        jumping.set(glyph, [...new Set([...(jumping.get(glyph) ?? []), pair.part])]);
      }
    }
    const asList = Object.fromEntries([...jumping].map(([glyph, parts]) => [glyph, [...parts].sort()]));
    const declared = Object.fromEntries(Object.entries(JUMPS_IN).map(([glyph, parts]) => [glyph, [...parts].sort()]));
    expect(asList).toEqual(declared);
  });

  it("writes down a conflict for every glyph either list still names", () => {
    const listed = [...new Set([...Object.keys(JUMPS_IN), ...Object.keys(JUMPS_OUT)])].sort();
    expect(listed).toEqual([...UNSETTLED_STILLS]);
  });
});

/**
 * Where a drawing ends when the pointer leaves, which is the half a report of
 * arrival frames cannot see. `glyph-ticksloop` used to read
 * `0%, 40% { opacity: 0 } 60%, 88% { opacity: 1 } 100% { opacity: 0 }`, so it
 * both entered and left hidden while the ticks are drawn at rest, and only one
 * of those two was being measured.
 *
 * An animation is removed the moment the pointer goes, from whatever phase it
 * had reached, so no set of keyframe values makes every exit continuous. What
 * closing on the still does buy is exact: the last frame is home, the loop
 * boundary stops snapping because 0% and 100% agree, and the excursion a
 * mid-phase exit can jump from is bounded by a cycle that begins and ends at
 * rest instead of one that ends somewhere else.
 */
describe("where a drawing ends when the pointer leaves", () => {
  /**
   * A hatch strip is periodic, so the frame it ends on draws the frame it
   * started on. `glyph-spinloop` carries the coater's strip nine pitches of ten
   * and `glyph-slide11` carries the pad's one pitch of eleven, both measured
   * from the markup in "a sliding strip is longer than its travel" above along
   * with the strip being longer than its window plus that travel. Their closing
   * transform is not the rest value and their closing pixels are, and the still
   * is about the pixels.
   */
  const PERIODIC_STRIPS = ["spinner .hatch", "polish-pad .hatch"];

  /** `glyph-flashsrc` declares its end in `0%, 100%`, so this is not the last frame written. */
  function closingFrame(body: string): string | null {
    const frames = [...body.matchAll(/([^{}]*)\{([^}]*)\}/g)].filter((frame) => /100%|\bto\b/.test(frame[1]));
    return frames.at(-1)?.[2] ?? null;
  }

  it("rests exactly where the list above says it does not", () => {
    const jumping = new Map<string, string[]>();
    for (const pair of PAIRS) {
      const glyph = pair.glyph as GlyphName;
      if (restValue(glyph, pair.part, "opacity") === "0") continue;
      if (PERIODIC_STRIPS.includes(`${glyph} .${pair.part}`)) continue;
      const name = pair.animation.split(/\s+/)[0];
      const body = new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(DECLARED)?.[1] ?? "";
      const closing = closingFrame(body);
      expect(closing, `${glyph} .${pair.part} runs ${name}, which declares no closing frame`).not.toBeNull();
      for (const declared of (closing ?? "").matchAll(/([a-z-]+)\s*:\s*([^;}]+)/g)) {
        const property = declared[1];
        if (!["opacity", "transform"].includes(property)) continue;
        if (showsTheRestValue(declared[2], restValue(glyph, pair.part, property), property)) continue;
        jumping.set(glyph, [...new Set([...(jumping.get(glyph) ?? []), pair.part])]);
      }
    }
    const asList = Object.fromEntries([...jumping].map(([glyph, parts]) => [glyph, [...parts].sort()]));
    const declared = Object.fromEntries(Object.entries(JUMPS_OUT).map(([glyph, parts]) => [glyph, [...parts].sort()]));
    expect(asList).toEqual(declared);
  });
});

describe("the resting frame is the still the owner approved", () => {
  /**
   * Geometry, with no list of exceptions, because a geometry animation that
   * ended somewhere other than its element's own attribute would move the
   * drawing on every hover and leave it moved. Opacity and transform are the
   * describe above, which does carry a list, because the two particle glyphs
   * have a conflict there that nothing in this file can settle. This half also
   * reads every element carrying the class rather than the first, which is what
   * would catch `trench`'s three resist rects drifting apart from each other.
   */
  const GEOMETRY = ["y", "height", "stroke-dashoffset", "d"] as const;

  it("ends every geometry animation on the value the drawing already carries", () => {
    const wrong: string[] = [];
    for (const pair of PAIRS) {
      const hidden = HIDDEN_AT_REST[pair.glyph as string] ?? [];
      const classes = attributesOf(pair.glyph as GlyphName, pair.part);
      if (classes.some((element) => (element.class ?? "").split(/\s+/).some((name) => hidden.includes(name)))) continue;
      const name = pair.animation.split(/\s+/)[0];
      const body = new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(DECLARED)?.[1] ?? "";
      const last = body.slice(body.lastIndexOf("100%") === -1 ? body.lastIndexOf("to") : body.lastIndexOf("100%"));
      for (const property of GEOMETRY) {
        const declared = new RegExp(`[{;]\\s*${property}\\s*:\\s*([^;}]+)`).exec(last)?.[1].trim();
        if (declared === undefined) continue;
        for (const element of classes) {
          const carried = element[property];
          if (carried === undefined) {
            wrong.push(`${pair.glyph} .${pair.part} ends at ${property}: ${declared} and the markup sets no ${property}`);
            continue;
          }
          const same = property === "d" ? declared.includes(carried) : Number(declared.replace("px", "")) === Number(carried);
          if (!same) wrong.push(`${pair.glyph} .${pair.part} ends at ${property}: ${declared}, markup carries ${carried}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("the drawing adds nothing to what a screen reader says", () => {
  it("hides every glyph from the accessibility tree and takes it out of the tab order", () => {
    for (const glyph of GLYPHS) {
      expect(MARKUP[glyph], glyph).toContain('aria-hidden="true"');
      expect(MARKUP[glyph], glyph).toContain('focusable="false"');
      expect(MARKUP[glyph], glyph).not.toContain("aria-label");
      expect(MARKUP[glyph], glyph).not.toContain("<title");
    }
  });

  it("draws every shape in the ink of whatever holds it, in either theme", () => {
    for (const glyph of GLYPHS) {
      expect(MARKUP[glyph], glyph).toContain('stroke="currentColor"');
      expect(MARKUP[glyph], glyph).not.toMatch(/(stroke|fill)="(#|rgb|hsl|var\()/);
    }
  });
});
