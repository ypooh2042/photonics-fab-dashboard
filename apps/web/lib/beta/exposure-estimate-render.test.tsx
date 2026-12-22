import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ExposureTimeDialog, {
  ExposureTimeAnswer,
} from "@/app/(beta)/layouts/ExposureTimeDialog";
import { dictionary } from "@/lib/i18n";
import { estimateLayoutExposure, type LayoutExposureEstimate } from "./exposure-estimate";
import { reserveExposure } from "./slot-fit";
import { requirementSet } from "./slot-requirements";
import { unbroken, withUnit } from "./fact-run";
import { squareMillimetres } from "./layout-extent";
import type { LayoutLayer } from "./layout-analysis";

/**
 * THE NUMBER ON THE PAGE AGAINST THE NUMBER THE BOOKING GATE CHARGES, read off a
 * rendered document rather than off the component's source.
 *
 * exposure-estimate.test.ts already pins the calculator's answer to
 * `reserveExposure`'s. What it cannot see is the step between an answer and a
 * reader, and that step is where this feature's one serious defect lives: a
 * figure printed in the wrong unit, or the midpoint printed where the reservation
 * belongs, or seconds under a 분. `calculatedSeconds` is 1038 where
 * `reservedMinutes` is 21, so printing the wrong member of a correct reservation
 * is a page that is wrong by a factor of fifty and looks entirely plausible.
 *
 * SO THE ASSERTION IS A STRING COMPARISON AGAINST `reserveExposure`, not a
 * comparison of two numbers. The expected text is built out of a direct call to
 * the booking gate's own function, so the only way this passes is if the markup
 * carries that call's `reservedMinutes` and the unit beside it.
 *
 * STATIC MARKUP, SO NO EFFECT HAS RUN, which is the claim this file does not
 * make. `ExposureTimeDialog` renders its contents off its `open` prop rather
 * than off the element's state, so the whole dialog is here; what is not here is
 * the pattern document, which arrives in an effect, and `previewUnavailable`
 * versus a drawn figure is the harness's question rather than this file's.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

/** The facts the answer block prints, in the order it prints them, as plain text. */
function factsOf(answer: LayoutExposureEstimate): readonly string[] {
  const doc = documentOf(<ExposureTimeAnswer answer={answer} />);
  return [...doc.querySelectorAll("dl.slot-facts > dd")].map((cell) => cell.textContent ?? "");
}

/** The one sentence a refusal draws, which is all a refusal draws. */
function sentenceOf(answer: LayoutExposureEstimate): string {
  const doc = documentOf(<ExposureTimeAnswer answer={answer} />);
  expect(doc.querySelector("dl.slot-facts")).toBeNull();
  return doc.querySelector("p.step-sum")?.textContent ?? "";
}

/**
 * The same layers the harness fixture draws, so the figure this file asserts and
 * the figure a driven dialog prints are about one layout.
 * `.claude/skills/verify-fab-dashboard/fixtures/make-exposure-layer-gds.py`
 * writes them.
 */
function layer(id: readonly [number, number], areaUm2: number, extentUm: number): LayoutLayer {
  const half = extentUm / 2;
  return {
    layer: id[0],
    datatype: id[1],
    area_um2: areaUm2,
    bbox: { xmin: -half, ymin: -half, xmax: half, ymax: half },
  };
}

const FINE = layer([1, 0], 1_480_000, 14_800);
const COARSE = layer([2, 0], 5_920_000, 14_800);
const OVERSIZE = layer([3, 0], 820_000, 16_400);
const MARKERS = layer([99, 0], 36_000_000, 21_000);
const FIELD_BLOCKS = layer([100, 0], 225_000_000, 15_000);

const PLAIN = [FINE, COARSE, OVERSIZE, MARKERS];
const MERGED = [...PLAIN, FIELD_BLOCKS];
const THE_SET = requirementSet("kanc_ebeam_v1");

describe("the minutes the page prints", () => {
  it.each([
    ["one layer at 300 into 5 nA", PLAIN, [{ layer: 1, datatype: 0 }], 300, 5, 21],
    [
      "two layers at 300 into 5 nA",
      PLAIN,
      [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ],
      300,
      5,
      92,
    ],
    ["the merged layout with nothing ticked", MERGED, [], 300, 5, 102],
  ])("%s", (_name, layers, chosen, doseUcCm2, beamCurrentNa, handChecked) => {
    const charged = reserveExposure({
      layers,
      set: THE_SET,
      exposures: [{ doseUcCm2, layers: chosen.length === 0 ? null : chosen }],
      beamCurrentNa,
    });
    // The hand-worked figure and the gate's own agree before either reaches the
    // markup, so a failure below is about the printing rather than the formula.
    expect(charged.reservedMinutes).toBe(handChecked);

    const facts = factsOf(
      estimateLayoutExposure({ layers, chosen, doseUcCm2, beamCurrentNa }),
    );
    // THE WHOLE FACT AND NOT A `toContain`, because the fact now carries two
    // figures and a containment check passes while they are swapped. Measured:
    // the owner asked for the midpoint in front with the band named behind it,
    // and `toContain(reservedMinutes)` stayed green when the midpoint moved
    // into the headline, which is the gap this line closes.
    expect(facts[0]).toBe(
      `${withUnit(String(charged.calculatedMinutes), "분")} ${unbroken(`(PEC 고려 최대 ${withUnit(String(charged.reservedMinutes), "분")})`)}`,
    );
    // The figures a designer checks the minutes against, which is the other
    // half of why they are printed: an estimate built off a typed number rather
    // than off the file would show an area nobody measured.
    expect(facts[1]).toBe(squareMillimetres(charged.patternAreaUm2));
    expect(facts[2]).toBe(String(charged.patternLayerCount));
    expect(facts[3]).toContain(String(doseUcCm2));
  });

  /**
   * The member that would be wrong by a factor of fifty, named so a future edit
   * to the block fails here rather than on the page.
   */
  it("prints the reservation and never the midpoint or the seconds", () => {
    const answer = estimateLayoutExposure({
      layers: PLAIN,
      chosen: [{ layer: 1, datatype: 0 }],
      doseUcCm2: 300,
      beamCurrentNa: 5,
    });
    if (answer.kind !== "estimated") throw new Error("the 21-minute case stopped estimating");
    const printed = factsOf(answer)[0];
    expect(printed).toContain("21");
    expect(printed).not.toContain(String(answer.reservation.calculatedSeconds));
    expect(printed).not.toContain(String(Math.round(answer.reservation.maxSeconds)));
  });

  /**
   * The current is the one input this surface takes that the booking path
   * refuses to take, so a sweep is what says the division reaches the markup at
   * every setting rather than at the one somebody looked at.
   */
  it.each([0.5, 1, 2, 5, 10, 20])("agrees with the gate at %s nA", (beamCurrentNa) => {
    const chosen = [
      { layer: 1, datatype: 0 },
      { layer: 3, datatype: 0 },
    ];
    const charged = reserveExposure({
      layers: MERGED,
      set: THE_SET,
      exposures: [{ doseUcCm2: 1200, layers: chosen }],
      beamCurrentNa,
    });
    const facts = factsOf(
      estimateLayoutExposure({ layers: MERGED, chosen, doseUcCm2: 1200, beamCurrentNa }),
    );
    expect(facts[0]).toBe(
      `${withUnit(String(charged.calculatedMinutes), "분")} ${unbroken(`(PEC 고려 최대 ${withUnit(String(charged.reservedMinutes), "분")})`)}`,
    );
  });
});

/**
 * Each refusal draws its own sentence and no figure, which is the half that
 * would break silently: a block that fell through to the facts for an unhandled
 * kind would render a `dl` reading `undefined`, and a block missing one arm
 * would render nothing at all and read as a dialog still thinking.
 */
describe("the sentences a refusal draws", () => {
  it("has a different sentence per arm and none of them is empty", () => {
    const sentences = [
      sentenceOf({ kind: "current_missing" }),
      sentenceOf({ kind: "dose_missing" }),
      sentenceOf({ kind: "no_exposed_layer" }),
    ];
    for (const sentence of sentences) expect(sentence.length).toBeGreaterThan(0);
    expect(new Set(sentences).size).toBe(3);
  });

  it("says the dose is missing for the box the dialog opens with", () => {
    expect(
      sentenceOf(
        estimateLayoutExposure({ layers: PLAIN, chosen: [], doseUcCm2: null, beamCurrentNa: 5 }),
      ),
    ).toBe(sentenceOf({ kind: "dose_missing" }));
  });

  /**
   * THE FIELD BLOCKS ALONE, AND THIS CASE USED TO NAME BOTH TEMPLATE LAYERS. The
   * owner made the marker layer choosable and priced -- `노광 시간 계산식에도
   * 넣어서 포함 여부도 정할 수 있도록하는거지` -- so a selection holding it is a
   * selection the beam writes and is no longer a refusal. The field-block row is
   * locked on this dialog now, so this state is only reachable from a
   * hand-edited row, and the refusal still has to be the honest answer when it
   * arrives.
   */
  it("says there is no pattern for a selection of nothing but field blocks", () => {
    expect(
      sentenceOf(
        estimateLayoutExposure({
          layers: MERGED,
          chosen: [{ layer: 100, datatype: 0 }],
          doseUcCm2: 300,
          beamCurrentNa: 5,
        }),
      ),
    ).toBe(sentenceOf({ kind: "no_exposed_layer" }));
  });

  /** The other half of the same decision, which is that a marker-only selection is a price and not a refusal. */
  it("prices a selection of nothing but the align markers", () => {
    const answer = estimateLayoutExposure({
      layers: MERGED,
      chosen: [{ layer: 99, datatype: 0 }],
      doseUcCm2: 300,
      beamCurrentNa: 5,
    });
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    expect(answer.reservation.patternAreaUm2).toBe(MARKERS.area_um2);
  });
});

/**
 * THE DIALOG AS A READER FIRST RECEIVES IT, which is what says the block above
 * is wired to the boxes rather than merely correct on its own.
 *
 * `renderToStaticMarkup` presses nothing, so this is the opening state and only
 * the opening state: 5 nA chosen, an empty dose box, nothing ticked, and the
 * no-dose sentence where the facts will be. Everything past the first keystroke
 * is the harness probe's.
 */
describe("the dialog as it opens", () => {
  const doc = documentOf(
    <ExposureTimeDialog
      open
      subject="three-layers.gds"
      layers={PLAIN}
      patternFileId={null}
      onClose={() => {}}
    />,
  );

  it("offers the six currents the column runs at and no empty option", () => {
    const options = [...doc.querySelectorAll('select[name="beamCurrentNa"] option')];
    expect(options.map((option) => option.getAttribute("value"))).toEqual([
      "0.5",
      "1",
      "2",
      "5",
      "10",
      "20",
    ]);
    // Which is what makes `current_missing` unreachable from this dialog. The
    // arm is the answer union's, because `number` cannot say "positive and
    // finite"; the control is what keeps a designer out of it.
    expect(options.some((option) => option.getAttribute("value") === "")).toBe(false);
  });

  it("opens on a dose box that is empty and a current that is not", () => {
    expect(doc.querySelector('select[name="beamCurrentNa"]')?.getAttribute("value")).toBeNull();
    const chosen = doc.querySelector('select[name="beamCurrentNa"] option[selected]');
    expect(chosen?.getAttribute("value")).toBe("5");
    expect(doc.querySelector('input[name="doseUcCm2"]')?.getAttribute("value")).toBe("");
  });

  it("sizes both boxes off the value each holds", () => {
    expect(
      doc.querySelector('select[name="beamCurrentNa"]')?.closest(".field")?.className,
    ).toBe("field field-code");
    expect(doc.querySelector('input[name="doseUcCm2"]')?.closest(".field")?.className).toBe(
      "field field-digits",
    );
  });

  it("draws a sentence under each box and names it as a description", () => {
    for (const name of ["beamCurrentNa", "doseUcCm2"]) {
      const control = doc.querySelector(`[name="${name}"]`);
      const described = control?.getAttribute("aria-describedby");
      expect(described).not.toBeNull();
      expect(doc.getElementById(described ?? "")?.textContent?.length ?? 0).toBeGreaterThan(0);
    }
  });

  /**
   * THE DEFECT THE OWNER OPENED, READ OFF THE MARKUP. A layout merged with the
   * lab template offered layer 100/0 as a pickable exposure layer showing
   * 1.000 mm² beside the real pattern layer's 0.100, so the biggest figure on
   * the list was the one the minutes never come from. The row stays, which is
   * `해당 레이어가 존재는 한다는것만 알려주면 될듯`, and the control goes.
   *
   * ON A MERGED LAYOUT BECAUSE `PLAIN` HAS NO FIELD BLOCKS TO LOCK. The case
   * read five green rows for as long as the fixture was the one without them,
   * which is why the layers are named here rather than taken from the block
   * above.
   */
  it("lists every layer the layout draws, the field-block row locked", () => {
    const merged = documentOf(
      <ExposureTimeDialog
        open
        subject="merged.gds"
        layers={MERGED}
        patternFileId={null}
        onClose={() => {}}
      />,
    );
    const boxes = [...merged.querySelectorAll('.layer-pick-list input[type="checkbox"]')];
    expect(boxes.map((box) => box.getAttribute("name"))).toEqual([
      "exposureLayer1/0",
      "exposureLayer2/0",
      "exposureLayer3/0",
      "exposureLayer99/0",
      "exposureLayer100/0",
    ]);
    // The marker row is as pickable as any pattern layer and the field-block row
    // is not, which is the whole of the owner's split as a reader meets it.
    expect(boxes.filter((box) => box.hasAttribute("disabled")).map((box) => box.getAttribute("name"))).toEqual(
      ["exposureLayer100/0"],
    );
    expect(boxes.some((box) => box.hasAttribute("checked"))).toBe(false);
  });

  /**
   * The lock has to be legible as a lock and not as an unticked box, so the row
   * carries the state for the stylesheet and a clause for the reader.
   * design-system.css keys the recessed plate on `[data-locked]` rather than on
   * the control, because every box on the chip page's list takes `disabled` for
   * the length of a save.
   */
  it("marks the locked row and says why it cannot be chosen", () => {
    const merged = documentOf(
      <ExposureTimeDialog
        open
        subject="merged.gds"
        layers={MERGED}
        patternFileId={null}
        onClose={() => {}}
      />,
    );
    const locked = [...merged.querySelectorAll(".layer-pick-row[data-locked]")];
    expect(locked).toHaveLength(1);
    expect(locked[0].textContent).toContain("100/0");
    expect(locked[0].textContent).toContain(dictionary.betaFlowExposureLayerFieldBlock.ko);
  });

  it("asks for a dose before it shows any figure", () => {
    expect(doc.querySelector("dl.slot-facts")).toBeNull();
    expect(doc.body.textContent).toContain(sentenceOf({ kind: "dose_missing" }));
  });

  /**
   * The state the parent asked to be honest in. A layout whose analysis was
   * abandoned keeps every area in `layers_json`, so the calculation is
   * unaffected; what it loses is the drawing. Here the layout draws nothing at
   * all, which is the one state the figure has no fallback for, and the dialog
   * says so in words rather than showing an empty frame.
   */
  it("refuses rather than pricing a layout that measures nothing", () => {
    const bare = documentOf(
      <ExposureTimeDialog
        open
        subject="empty.gds"
        layers={[]}
        patternFileId={null}
        onClose={() => {}}
      />,
    );
    expect(bare.querySelectorAll('.layer-pick-list input[type="checkbox"]')).toHaveLength(0);
    expect(bare.querySelector("dl.slot-facts")).toBeNull();
  });
});

/**
 * `노광 시간 계산을 켰을 때 뜨는 기본 화면에 99번 레이어는 안보여주던데. 보여주게
 * 바꿔 줘.` The marker layer is drawn wherever the layout is shown, and whether
 * it is in the minutes is the tick's question alone. The field block stays out of
 * the figure, because it covers every pattern under it.
 *
 * READ AS THE BROWSER RESOLVES IT. The figure hides a group with a `<style>` rule
 * rather than by leaving it out of the markup, so the question a reader's eye
 * answers is the computed `display` of each group.
 */
describe("the figure the dialog opens on", () => {
  function renderedGroups(layers: readonly LayoutLayer[]): readonly string[] {
    const html = renderToStaticMarkup(
      <LanguageProvider initialLang="ko">
        <ExposureTimeDialog open subject="merged.gds" layers={layers} patternFileId={null} onClose={() => {}} />
      </LanguageProvider>,
    );
    const { window } = new JSDOM(`<!doctype html><body>${html}</body>`);
    // jsdom's cascade skips a `<style>` inside an `<svg>`, which left every group
    // reading as drawn, field block included. The figure's own rule, copied into
    // the head, is the same rule where jsdom applies it.
    const rule = window.document.querySelector(".layer-pick-figure svg style")?.textContent ?? "";
    const hoisted = window.document.createElement("style");
    hoisted.textContent = rule;
    window.document.head.append(hoisted);
    return [...window.document.querySelectorAll(".layer-pick-figure g.gds-layer")]
      .filter((group) => window.getComputedStyle(group).display !== "none")
      .map((group) => group.getAttribute("data-layer") ?? "");
  }

  it("draws the marker layer beside the pattern layers with nothing ticked", () => {
    expect(renderedGroups(MERGED)).toEqual(["1:0", "2:0", "3:0", "99:0"]);
  });

  it("never draws the field block", () => {
    expect(renderedGroups(MERGED)).not.toContain("100:0");
  });
});
