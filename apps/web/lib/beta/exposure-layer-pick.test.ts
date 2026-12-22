import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calculatorFigureKeys,
  dosesByLayer,
  figureLayerKeys,
  layerExtentSvg,
  layerFigure,
  layerKey,
  layerOfKey,
  layerPickRows,
  nextDoseLayers,
  pickedLayers,
  previewLayerKey,
  sameLayer,
  templateRoleOf,
  toggled,
  convertibleLayers,
  writtenLayers,
} from "./exposure-layer-pick";
import { exposedGroups } from "./slot-fit";
import { requirementSet } from "./slot-requirements";
import { dictionary } from "@/lib/i18n";
import type { LayoutLayer } from "./layout-analysis";

/**
 * The tick list against the stored meaning.
 *
 * This is here because the defect it guards cannot be seen anywhere else. A
 * dialog that reads an untouched tick list as "this dose writes nothing" passes
 * tsc, passes eslint, renders, and quietly turns the one state
 * `exposuresSchema` spent a page of prose defining into its opposite: the dose
 * that writes every pattern layer becomes the dose that writes none. No gate on this surface can tell the two apart, because both are an
 * empty array.
 */

const measured = [
  { layer: 1, datatype: 0, areaUm2: 1_480 },
  { layer: 2, datatype: 0, areaUm2: 33_000 },
  { layer: 99, datatype: 0, areaUm2: 428 },
];

describe("a layer's identity as a string", () => {
  /**
   * Two spellings, pinned, because each one addresses something built
   * elsewhere: the selects on the photolitho card answer with the slash, and
   * the analyzer's own SVG groups are named with the colon. A single wrong
   * character in either is a dialog whose figure shows nothing, or a save whose
   * layers come back unmatched.
   */
  it("writes the slash for the form and the colon for the analyzer's own groups", () => {
    expect(layerKey({ layer: 99, datatype: 0 })).toBe("99/0");
    expect(previewLayerKey({ layer: 99, datatype: 0 })).toBe("99:0");
  });

  it("reads its own key back", () => {
    expect(layerOfKey(layerKey({ layer: 12, datatype: 3 }))).toEqual({ layer: 12, datatype: 3 });
  });

  it("tells a datatype from a layer, which a single number could not", () => {
    expect(sameLayer({ layer: 1, datatype: 0 }, { layer: 1, datatype: 0 })).toBe(true);
    expect(sameLayer({ layer: 1, datatype: 0 }, { layer: 1, datatype: 1 })).toBe(false);
    expect(sameLayer({ layer: 1, datatype: 0 }, { layer: 0, datatype: 1 })).toBe(false);
  });
});

describe("the layers one dose writes", () => {
  /**
   * THE EMPTY LIST IS NEVER READ AS "NOTHING". It is the one assertion this
   * file exists for.
   */
  it("is every pattern layer when it names none, which is not the reading a tick list invites", () => {
    expect(writtenLayers(measured, []).map(layerKey)).toEqual(["1/0", "2/0"]);
  });

  it("is the chosen layers themselves once any are chosen, a marker included", () => {
    expect(
      writtenLayers(measured, [
        { layer: 2, datatype: 0 },
        { layer: 99, datatype: 0 },
      ]).map(layerKey),
    ).toEqual(["2/0", "99/0"]);
  });

  /**
   * The same question asked of the module that prices a booking, which is where
   * the rule is authoritative, so the form and the gate cannot drift on it. Each
   * dose is resolved by itself here, so agreeing with a gate that was handed all
   * three at once is what says no dose moves another's layers.
   */
  it("agrees with the booking gate's own resolution of a step with several doses", () => {
    const layers: LayoutLayer[] = measured.map((entry) => ({
      layer: entry.layer,
      datatype: entry.datatype,
      area_um2: entry.areaUm2,
      bbox: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 },
    }));
    const doses = [[{ layer: 2, datatype: 0 }], [], [{ layer: 2, datatype: 0 }]];
    const groups = exposedGroups(
      layers,
      requirementSet("kanc_ebeam_v1"),
      doses.map((chosen, index) => ({
        doseUcCm2: 100 * (index + 1),
        layers: chosen.length === 0 ? null : chosen,
      })),
    );
    expect(groups.map((group) => group.layers.map(layerKey))).toEqual(
      doses.map((chosen) => writtenLayers(measured, chosen).map(layerKey)),
    );
  });
});

/** `똑같은 레이어 여러 번 다른 도즈로`, read back as which doses write each layer. */
describe("which of a step's doses write each layer", () => {
  it("numbers the doses as the card does, a dose naming none on every pattern layer", () => {
    expect([...dosesByLayer(measured, [[{ layer: 1, datatype: 0 }], [], [{ layer: 99, datatype: 0 }]])]).toEqual([
      ["1/0", [1, 2]],
      ["2/0", [2]],
      ["99/0", [3]],
    ]);
  });
});

describe("the layers a newly added dose opens on", () => {
  it("is the first pattern layer no dose writes yet", () => {
    expect(nextDoseLayers(measured, [[{ layer: 1, datatype: 0 }]]).map(layerKey)).toEqual(["2/0"]);
  });

  /** 99 is drawn and unwritten here, and adding a dose is not asking for the marks to be exposed. */
  it("is the last dose's own layers once every pattern layer has a dose, which is a dose test's next step", () => {
    const one = [{ layer: 1, datatype: 0 }];
    const two = [{ layer: 2, datatype: 0 }];
    expect(nextDoseLayers(measured, [one, two])).toEqual(two);
    expect(nextDoseLayers(measured, [[]])).toEqual([]);
  });
});

describe("the list one dose's dialog offers", () => {
  it("offers every layer the layout draws", () => {
    expect(layerPickRows(measured, []).map((row) => row.key)).toEqual(["1/0", "2/0", "99/0"]);
  });

  /** A layer left behind by a re-upload. The gate ignores it; this is how a designer sees it is there to delete. */
  it("keeps a chosen layer the layout no longer draws, marked, with no area to show", () => {
    const rows = layerPickRows(measured, [{ layer: 7, datatype: 2 }]);
    const left = rows.find((row) => row.key === "7/2");
    expect(left).toEqual({
      layer: 7,
      datatype: 2,
      key: "7/2",
      chosen: true,
      stale: true,
      locked: false,
      areaUm2: null,
    });
    expect(rows.filter((row) => row.stale)).toHaveLength(1);
  });

  it("marks exactly the rows the dose names", () => {
    const rows = layerPickRows(measured, [{ layer: 99, datatype: 0 }]);
    expect(rows.filter((row) => row.chosen).map((row) => row.key)).toEqual(["99/0"]);
  });
});

describe("what 확인 sends", () => {
  /**
   * In the list's order, so re-opening a dialog and pressing 확인 without
   * changing anything sends what the row already holds. Out of order it would
   * be a fresh object every time, and autosave would post a save on every open.
   */
  it("is the ticked rows in the order the list drew them", () => {
    const rows = layerPickRows(measured, []);
    expect(pickedLayers(rows, new Set(["99/0", "1/0"]))).toEqual([
      { layer: 1, datatype: 0 },
      { layer: 99, datatype: 0 },
    ]);
  });

  it("is empty when nothing is ticked, which the caller reads as every pattern layer", () => {
    expect(pickedLayers(layerPickRows(measured, []), new Set())).toEqual([]);
  });

  it("turns one row's tick around and leaves the rest alone", () => {
    expect([...toggled(new Set(["1/0"]), "2/0")].sort()).toEqual(["1/0", "2/0"]);
    expect([...toggled(new Set(["1/0", "2/0"]), "1/0")]).toEqual(["2/0"]);
  });
});

/**
 * The figure the dialog hands LayoutGridPreview.
 *
 * Two things here are breakable in silence and nothing else can see either. The
 * component reads the viewBox back with its own regex and renders the "preview
 * unavailable" line on a miss, so a document this builds in a shape that regex
 * does not take is a right-hand pane that is simply empty; and the component
 * reveals a layer by the analyzer's own `L:D` group key, so one wrong separator
 * is a figure that never shows anything.
 */
describe("the layer figure", () => {
  const extents = [
    { layer: 1, datatype: 0, bbox: { xmin: 0, ymin: 0, xmax: 6000, ymax: 6000 } },
    { layer: 2, datatype: 0, bbox: { xmin: 700, ymin: 750, xmax: 1300, ymax: 1250 } },
  ];

  /** The component's own parser, copied from components/LayoutGridPreview.tsx. */
  const PARSE = /^<svg[^>]*viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"[^>]*>([\s\S]*)<\/svg>$/;

  it("is a document the preview component can parse", () => {
    const svg = layerExtentSvg(extents);
    expect(svg).not.toBeNull();
    expect(PARSE.test(svg as string)).toBe(true);
  });

  /**
   * Every number through `toFixed`, because the default formatting of a small
   * coordinate is exponent notation and `[-\d.]+` does not take an `e`.
   */
  it("writes no number the parser cannot read, however small the layout", () => {
    const svg = layerExtentSvg([
      { layer: 1, datatype: 0, bbox: { xmin: 0.0000004, ymin: 0, xmax: 0.0000009, ymax: 0.0000005 } },
    ]);
    // A digit followed by an exponent, and not the bare string `e-`, which
    // `stroke-width` contains. The first spelling of this assertion failed on
    // the attribute name.
    expect(svg).not.toMatch(/\d[eE][-+]/);
    expect(PARSE.test(svg as string)).toBe(true);
  });

  it("names its groups the way the analyzer names its own, which is what the preview reveals", () => {
    const svg = layerExtentSvg(extents) as string;
    expect(svg).toContain('data-layer="1:0"');
    expect(svg).toContain('data-layer="2:0"');
    expect(svg).toContain('class="gds-layer"');
  });

  /**
   * A group per measured layer and not per chosen one. Ticking a box has to
   * reveal a rectangle rather than redraw the document, because the component
   * does the hiding and the figure must not move under a tick.
   */
  it("draws every measured layer, so the selection changes what shows and not what is drawn", () => {
    const svg = layerExtentSvg(extents) as string;
    expect([...svg.matchAll(/data-layer=/g)]).toHaveLength(2);
  });

  /**
   * The frame is the whole layout. Reframing on the selection would make a
   * 600 µm block and a 6 mm frame draw at the same size, which is the one
   * comparison this figure is for.
   */
  it("frames the whole layout with the analyzer's own 2% margin", () => {
    const parsed = PARSE.exec(layerExtentSvg(extents) as string) as RegExpExecArray;
    expect(Number(parsed[3])).toBeCloseTo(6000 * 1.04, 3);
    expect(Number(parsed[4])).toBeCloseTo(6000 * 1.04, 3);
    expect(Number(parsed[1])).toBeCloseTo(-120, 3);
    expect(Number(parsed[2])).toBeCloseTo(-6120, 3);
  });

  /**
   * GDS is y-up and SVG is y-down, and the analyzer writes `svg_y = -real_y`.
   * A figure drawn the other way up would put every layer's box in the wrong
   * half of a layout whose origin is not its centre.
   */
  it("flips y the way the analyzer does", () => {
    const svg = layerExtentSvg([extents[1]]) as string;
    expect(svg).toContain('y="-1250.0000"');
    expect(svg).toContain('height="500.0000"');
  });

  it("has nothing to draw for a chip whose layout measures no layer", () => {
    expect(layerExtentSvg([])).toBeNull();
  });

  /** A layout whose one layer is a zero-area box still has to produce a frame with room in it. */
  it("frames a layout with no extent rather than one with no width", () => {
    const parsed = PARSE.exec(
      layerExtentSvg([{ layer: 1, datatype: 0, bbox: { xmin: 5, ymin: 5, xmax: 5, ymax: 5 } }]) as string,
    ) as RegExpExecArray;
    expect(Number(parsed[3])).toBeGreaterThan(0);
  });
});

/**
 * Which groups the figure reveals, which is unit 144's half of it and the
 * owner's own revision of it.
 *
 * THE LIST AND THE PICTURE STILL DISAGREE ON PURPOSE AND NOW PER ROLE, AND
 * NOTHING ELSE CAN SEE IT. The field blocks are on the list, locked, and the
 * picture must never draw them, because layer 100 is solid 1 mm squares tiling
 * the whole allotted area and revealing it covers every pattern under it. A
 * marker is on the list, choosable, and the picture draws it once a dose names
 * it: `실제 그 레이아웃 화면에서 패턴이 나타나게 하고`. Those are two
 * functions over one list and a change that collapsed them would render, pass
 * tsc, and either lose the pattern or draw a layer nobody is writing.
 */
describe("which layers the figure reveals", () => {
  const withTemplate = [
    { layer: 1, datatype: 0 },
    { layer: 2, datatype: 0 },
    { layer: 99, datatype: 0 },
    { layer: 100, datatype: 0 },
  ];

  it("reveals what this dose would write, as the analyzer's own group keys", () => {
    expect([...figureLayerKeys(withTemplate, [{ layer: 2, datatype: 0 }])]).toEqual(["2:0"]);
  });

  it("never reveals the field blocks, however firmly they are ticked", () => {
    const keys = figureLayerKeys(withTemplate, [
      { layer: 1, datatype: 0 },
      { layer: 100, datatype: 0 },
    ]);

    expect([...keys]).toEqual(["1:0"]);
  });

  /**
   * The half the owner asked for. A dose that names the marker layer writes it,
   * so a figure that hid it would be the picture disagreeing with the minutes
   * beside it.
   */
  it("reveals the align markers once a dose names them", () => {
    expect([...figureLayerKeys(withTemplate, [
      { layer: 1, datatype: 0 },
      { layer: 99, datatype: 0 },
    ])]).toEqual(["1:0", "99:0"]);
  });

  /**
   * Nothing ticked is the state a designer reaches by unticking the last box, and
   * it is the one most likely to leak the template: nothing is chosen, so every
   * measured layer resolves, and the field blocks would be drawn over the whole
   * figure. It is also where the markers must stay hidden even though a named
   * dose draws them, because a dose naming none writes no marker.
   */
  it("keeps both out of the figure with nothing ticked", () => {
    expect([...figureLayerKeys(withTemplate, [])]).toEqual(["1:0", "2:0"]);
  });

  it("lists the field blocks locked, and the markers as any pattern layer", () => {
    const rows = layerPickRows(
      withTemplate.map((layer) => ({ ...layer, areaUm2: 100 })),
      [{ layer: 100, datatype: 0 }],
    );

    expect(rows.map((row) => row.key)).toEqual(["1/0", "2/0", "99/0", "100/0"]);
    expect(rows.filter((row) => row.locked).map((row) => row.key)).toEqual(["100/0"]);
  });

  /**
   * The two numbers come off slot-requirements.ts and are not written in the
   * figure's own module, which is the whole of why this case compares against
   * the set rather than against `99` and `100`. A third copy of them is what
   * would be left behind when the lab's template changes.
   */
  it("takes the two numbers off the requirement set rather than holding its own copy", () => {
    const set = requirementSet("kanc_ebeam_v1");
    const drawn = [
      { layer: set.alignMarkers.layer, datatype: set.alignMarkers.datatype },
      { layer: set.fieldBlocks.layer, datatype: set.fieldBlocks.datatype },
      { layer: 1, datatype: 0 },
    ];

    expect([...figureLayerKeys(drawn, [])]).toEqual(["1:0"]);
  });

  /**
   * THE FIGURE AND THE PRICE ON BOTH READINGS OF A DOSE, which is the agreement
   * this module has held with `exposedGroups` since unit D and is the one the
   * role split could break in either direction. The gate answers what is
   * written; the figure answers what is drawn; they are the same set now that a
   * named marker is both. Matched by layer AND datatype, like `isMarkerLayer`
   * and unlike the analyzer's PNG, so the figure says what would be exposed
   * rather than what the thumbnail shows.
   */
  it.each([
    ["a dose that names nothing", null],
    ["a dose that names the markers", [{ layer: 1, datatype: 0 }, { layer: 99, datatype: 0 }]],
    ["a dose that names the field blocks", [{ layer: 1, datatype: 0 }, { layer: 100, datatype: 0 }]],
  ])("draws exactly what the booking gate writes for %s", (_name, chosen) => {
    const layers: LayoutLayer[] = withTemplate.map((layer) => ({
      ...layer,
      area_um2: 100,
      bbox: { xmin: 0, ymin: 0, xmax: 10, ymax: 10 },
    }));
    const set = requirementSet("kanc_ebeam_v1");

    const written = exposedGroups(layers, set, [{ doseUcCm2: 300, layers: chosen }])[0].layers;

    expect([...figureLayerKeys(withTemplate, chosen ?? [])]).toEqual(
      written.map((layer) => previewLayerKey(layer)),
    );
  });
});

/**
 * Which of the two figures is up.
 *
 * The caption under the figure differs between them and a reader cannot tell by
 * looking, since both are coloured shapes in a frame at the same scale. So the
 * tag is what the dialog reads, and a document the component would refuse has
 * to come back as the extents rather than as a figure.
 */
describe("choosing between the patterns and the extents", () => {
  const extents = layerExtentSvg([
    { layer: 1, datatype: 0, bbox: { xmin: 0, ymin: 0, xmax: 100, ymax: 100 } },
  ]) as string;
  const patterns = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g/></svg>';

  it("takes the layout's own patterns once they have arrived", () => {
    expect(layerFigure(patterns, extents)).toEqual({ kind: "patterns", svg: patterns });
  });

  it("draws the extents until then, which is every layout with no stored document", () => {
    expect(layerFigure(null, extents)).toEqual({ kind: "extents", svg: extents });
  });

  /**
   * The download route answers an error as JSON and a proxy can answer HTML, and
   * either would leave the component drawing its "preview unavailable" line in
   * place of a figure that works.
   */
  it("keeps the extents rather than handing the component something it cannot parse", () => {
    for (const body of ['{"error":"not_found"}', "<!doctype html><html></html>", "", "<svg></svg>"]) {
      expect(layerFigure(body, extents)).toEqual({ kind: "extents", svg: extents });
    }
  });

  it("has nothing to draw for a chip whose layout measures no layer", () => {
    expect(layerFigure(null, null)).toEqual({ kind: "none" });
  });

  /**
   * Both sentences filled in both languages. `DictKey` is `keyof typeof
   * dictionary`, so tsc already refuses a key that does not exist and an entry
   * missing a language; what it takes happily is a blank string, and a blank
   * one here is a figure with nothing under it saying which of the two it is.
   *
   * This repository has no whole-dictionary completeness test. Every one of
   * them walks a registry, and these two keys belong to no registry: the
   * dialog names them inline off the figure's own tag.
   */
  it("says which figure is up, in both languages", () => {
    for (const key of ["betaFlowExposureLayersFigureNote", "betaFlowExposureLayersPatternNote"] as const) {
      expect(dictionary[key].ko.trim()).not.toBe("");
      expect(dictionary[key].en.trim()).not.toBe("");
    }
    // The two must differ, which is the whole reason the second one exists.
    expect(dictionary.betaFlowExposureLayersPatternNote.ko).not.toBe(
      dictionary.betaFlowExposureLayersFigureNote.ko,
    );
  });
});

/**
 * The conversion's list against the exposure one, which is the pair that has to
 * stay different.
 *
 * #141 split the template layers off the PICTURE and left them on the exposure
 * tick list. The owner has since split that list in two as well: the field
 * blocks are shown and locked and the markers are choosable. A conversion is a
 * different question -- whether a layer's shapes should become a moat around
 * themselves -- and neither template layer is an answer to it, so this list
 * drops both and says so in a sentence instead. These cases assert the split in
 * both directions, because a later edit that unified the two lists would be
 * correct on one surface and a disaster on the other.
 */
describe("which layers a tone conversion offers", () => {
  const drawn = [
    { layer: 1, datatype: 0, areaUm2: 1_480 },
    { layer: 2, datatype: 0, areaUm2: 33_000 },
    { layer: 99, datatype: 0, areaUm2: 428 },
    { layer: 100, datatype: 0, areaUm2: 225_000_000 },
  ];

  it("drops the align markers and the field blocks the lab template drew", () => {
    expect(convertibleLayers(drawn).map(layerKey)).toEqual(["1/0", "2/0"]);
  });

  it("drops both roles off the one requirement set, which is wider than the figure's filter", () => {
    const set = requirementSet("kanc_ebeam_v1");

    expect(convertibleLayers([set.alignMarkers, set.fieldBlocks])).toEqual([]);
  });

  /**
   * The conversion dialog hands `layerPickRows` the filtered list, so no row it
   * draws can be locked. That is what lets it keep one plain checkbox per row
   * while the exposure dialogs draw a disabled one, and it is the reason the
   * lock lives on the row rather than inside `layerPickRows`.
   */
  it("leaves the conversion with no locked row to draw at all", () => {
    expect(layerPickRows(convertibleLayers(drawn), []).some((row) => row.locked)).toBe(false);
  });

  it("keeps both on the exposure list, the markers choosable and the field blocks locked", () => {
    const rows = layerPickRows(drawn, []);

    expect(rows.map((row) => row.key)).toEqual(["1/0", "2/0", "99/0", "100/0"]);
    expect(rows.filter((row) => !row.locked).map((row) => row.key)).toEqual(["1/0", "2/0", "99/0"]);
  });

  it("keeps whatever else the caller's entries carry, because the dialog needs the areas", () => {
    expect(convertibleLayers(drawn)[1]).toEqual({ layer: 2, datatype: 0, areaUm2: 33_000 });
  });

  it("answers an empty list for a layout that draws the template and nothing else", () => {
    expect(convertibleLayers(drawn.filter((entry) => entry.layer >= 99))).toEqual([]);
  });
});

/**
 * THE FIELD-BLOCK ROW A DESIGNER MAY READ AND MAY NOT ANSWER.
 *
 * `필드 블록인 100/0 레이어는 아예 선택을 할 수 없도록 하는거지. 대신에 회색으로
 * 처리해서 보여주고 선택은 안되게 해 해당 레이어가 존재는 한다는것만 알려주면 될듯.`
 *
 * The lock is a property of the row and the refusal is a property of 확인, and
 * the second is what makes the first safe: a tick set is state a dialog can hold
 * anything in, and the control being disabled is a claim about one rendering
 * rather than about what gets stored.
 */
describe("the row a designer cannot tick", () => {
  const drawn = [
    { layer: 1, datatype: 0, areaUm2: 1_480 },
    { layer: 100, datatype: 0, areaUm2: 225_000_000 },
  ];

  it("locks the field blocks and nothing else", () => {
    const rows = layerPickRows(drawn, []);

    expect(rows.find((row) => row.key === "100/0")?.locked).toBe(true);
    expect(rows.find((row) => row.key === "1/0")?.locked).toBe(false);
  });

  /**
   * It is still on the list, which is the half that distinguishes this from
   * dropping the row: a designer whose GDS viewer shows layer 100 has to find it
   * here too, with the area the layout measured on it.
   */
  it("shows the row with its measured area rather than dropping it", () => {
    const row = layerPickRows(drawn, []).find((entry) => entry.key === "100/0");

    expect(row?.areaUm2).toBe(225_000_000);
  });

  /**
   * THE SET IS NOT THE ANSWER AND THIS IS WHERE THAT IS ENFORCED. A hand-edited
   * row naming the field blocks opens with the key in the tick set, because the
   * dialog seeds its ticks from what the row holds, and the control a designer
   * would untick it with is disabled. So 확인 is the remedy: it stores the
   * pattern layer alone and the stale claim is gone.
   */
  it("never sends a locked row, however its key got into the set", () => {
    const rows = layerPickRows(drawn, [{ layer: 100, datatype: 0 }]);

    expect(pickedLayers(rows, new Set(["1/0", "100/0"]))).toEqual([{ layer: 1, datatype: 0 }]);
    expect(pickedLayers(rows, new Set(["100/0"]))).toEqual([]);
  });

  /** A stale claim on the field blocks is locked for the same reason, so there is one rule and no edge. */
  it("locks a stale field-block claim too, which 확인 then clears", () => {
    const rows = layerPickRows([drawn[0]], [{ layer: 100, datatype: 0 }]);
    const stale = rows.find((row) => row.key === "100/0");

    expect(stale).toMatchObject({ stale: true, locked: true });
    expect(pickedLayers(rows, new Set(["100/0"]))).toEqual([]);
  });

  /**
   * The two numbers come off slot-requirements.ts and the roles are read from
   * the same place, so a lab template that moves its field blocks moves this
   * with it. Matched by layer AND datatype, which is what tells 99/0 from 99/1.
   */
  it("reads both roles off the requirement set rather than holding its own copy", () => {
    const set = requirementSet("kanc_ebeam_v1");

    expect(templateRoleOf(set.fieldBlocks)).toBe("field_block");
    expect(templateRoleOf(set.alignMarkers)).toBe("align_marker");
    expect(templateRoleOf({ layer: set.alignMarkers.layer, datatype: 1 })).toBeNull();
    expect(templateRoleOf({ layer: 1, datatype: 0 })).toBeNull();
  });
});

/**
 * THE CARD THUMBNAIL KEEPS SHOWING NO MARKERS, which is the boundary the owner
 * traded for the reveal above: `그리고 대신 내 레이아웃 썸네일에는 마커가
 * 안나타나게 하자.`
 *
 * THE TWO PICTURES COME OUT OF TWO FILES AND THAT IS THE WHOLE OF THE
 * SEPARATION. The analyzer paints its PNG from `paint_keys`, which layers 99 and
 * 100 are kept out of, and writes its per-layer SVG groups for every layer;
 * `services/gds-analyzer/tests/test_png_preview.py` pins the PNG half by
 * counting pixels. On this side the card draws `layout.previewFileId`, the preview
 * file, through an `<img>` that no stylesheet reaches, and only
 * `ExposureLayerFigure` is handed `patternSvgFileId` and a set of keys to reveal
 * out of it. A change that pointed the card at the per-layer document would leak
 * every hidden layer at once and nothing else would notice, because the markup
 * renders either way.
 */
describe("the thumbnail the reveal must not reach", () => {
  const CARD = path.resolve(import.meta.dirname, "../../app/(beta)/layouts/LayoutRecord.tsx");
  const card = readFileSync(CARD, "utf8");

  it("draws the My Layouts card off the preview file and never the per-layer document", () => {
    expect(card).toContain("fileId={layout.previewFileId}");
    expect(card).not.toContain("fileId={layout.patternSvgFileId}");
  });

  /**
   * The reveal needs a stylesheet rule to reach the groups, and a stylesheet
   * reaches nothing inside an `<img>`. So the card could only start showing a
   * marker by growing one of these two, and it has neither.
   */
  it("keeps the figure's own machinery off the card", () => {
    expect(card).not.toContain("figureLayerKeys");
    expect(card).not.toContain("LayoutGridPreview");
  });
});

/**
 * The exposure-time dialog draws the markers in every state, because that
 * figure is the layout being looked at; the ticks move only the minutes.
 */
describe("which layers the exposure-time dialog draws", () => {
  const withTemplate = [
    { layer: 1, datatype: 0 },
    { layer: 2, datatype: 0 },
    { layer: 99, datatype: 0 },
    { layer: 100, datatype: 0 },
  ];

  it.each([
    ["nothing ticked", [], ["1:0", "2:0", "99:0"]],
    ["one pattern layer ticked", [{ layer: 1, datatype: 0 }], ["1:0", "99:0"]],
    ["the marker ticked", [{ layer: 1, datatype: 0 }, { layer: 99, datatype: 0 }], ["1:0", "99:0"]],
  ])("draws the markers with %s, and never the field block", (_, chosen, drawn) => {
    expect([...calculatorFigureKeys(withTemplate, chosen)].sort()).toEqual(drawn);
  });

  it("draws nothing extra for a layout with no marker layer", () => {
    expect([...calculatorFigureKeys([{ layer: 1, datatype: 0 }], [])]).toEqual(["1:0"]);
  });
});
