/**
 * Which layers one of an e-beam step's doses writes, as a list a designer ticks
 * rather than as a run of selects on the step's own form.
 *
 * `도즈를 추가하는 거랑 레이어를 추가하는 것이 같은 페이지에 있어서 보기
 * 불편하거든? ... 노광 레이어: [레이어1], [레이어2], ... 이런 식으로 보이게
 * 하는 게 좋을 것 같아. 그리고 그 오른쪽에 수정 버튼(펜 아이콘)이 있어서, 그걸
 * 누르면 노광 레이어 리스트에서 선택할 수 있게 하는거지.` The card keeps the
 * dose box and says which layers that dose writes in one line; the choosing
 * happens in a dialog.
 *
 * THE ONE THING THIS MODULE IS FOR IS THAT A TICK LIST AND THE STORED MEANING
 * ARE NOT THE SAME SHAPE. step-registry.ts's `exposuresSchema` holds the model
 * and should be read first. The part that lands here is its last rule: a dose
 * that states no layers writes every pattern layer, and that is absence rather
 * than a stored list, because a stored list of every layer goes stale the moment
 * the layout is re-uploaded with a layer more. A tick list's natural reading of
 * "nothing ticked" is "nothing is exposed", which is the opposite of what
 * happens, so every function here keeps the two apart and `writtenLayers` is the
 * reading the surface has to say out loud.
 *
 * It holds no React, because this surface's tests are over `lib/` and a rule
 * this delicate is worth asserting rather than looking at.
 */

import { requirementSet } from "./slot-requirements";

/**
 * A layer's identity, which is the whole of what this module compares.
 *
 * Structural rather than imported, so nothing here depends on the components
 * that hold the view types. `MeasuredLayerView` and `ExposureLayer`'s complete
 * rows both satisfy it.
 */
export interface LayerId {
  readonly layer: number;
  readonly datatype: number;
}

/** One layer the chip's layout draws, with where it sits, which the figure needs and the list does not. */
export interface LayerExtent extends LayerId {
  readonly bbox: {
    readonly xmin: number;
    readonly ymin: number;
    readonly xmax: number;
    readonly ymax: number;
  };
}

export function sameLayer(a: LayerId, b: LayerId): boolean {
  return a.layer === b.layer && a.datatype === b.datatype;
}

/**
 * A layer's identity as one string, which is the form the tick list holds its
 * pending answer in and the form the stored rows already name a layer with.
 *
 * `L/D` and not `L:D`, which is the other spelling on this page: the analyzer
 * names its own SVG groups with a colon and `previewLayerKey` below is that
 * one. Two spellings is one too many and neither is this module's to choose,
 * so both are here with the reason beside them rather than written out at four
 * call sites.
 */
export function layerKey(id: LayerId): string {
  return `${id.layer}/${id.datatype}`;
}

/** A key read back as a layer. Only keys this module made reach it, which is why it parses rather than validates. */
export function layerOfKey(key: string): LayerId {
  const [layer, datatype] = key.split("/").map(Number);
  return { layer, datatype };
}

/**
 * The key one of the analyzer's own per-layer SVG groups answers to, which is
 * what `LayoutGridPreview` reveals a layer by.
 *
 * services/gds-analyzer/app/gds.py writes `<g data-layer="L:D"
 * class="gds-layer">`, and the preview hides every such group and shows the
 * keys it is handed. The figure this surface builds names its groups the same
 * way, so the component needs no second mode.
 */
export function previewLayerKey(id: LayerId): string {
  return `${id.layer}:${id.datatype}`;
}

/**
 * What the lab's template drew a layer for, or null for a layer the designer's
 * own pattern draws.
 *
 * TWO ROLES WHERE THERE WAS ONE FLAT SET, WHICH IS THE OWNER'S OWN DIVISION:
 * `필드 블록인 100/0 레이어는 아예 선택을 할 수 없도록 하는거지 ... 99/0 레이어는
 * 마커 레이어인데, 노광 시간에 포함이 될 수도 안 될 수도 있으니까, 고를 수 있게 하고`.
 * A field block is nobody's to buy: they are solid 1 mm squares tiling the whole
 * allotted area, and a list that offered layer 100 at 1.000 mm² beside a real
 * pattern layer at 0.100 made the largest figure on the list the one the
 * arithmetic never reads. A marker is the designer's to include, because
 * whether the beam writes one is a decision about the job rather than a
 * property of the file.
 *
 * SO THE FOUR PLACES THAT READ THIS NO LONGER READ IT THE SAME WAY.
 * `figureLayerKeys` draws a named marker and never a field block,
 * `calculatorFigureKeys` draws every marker and never a field block,
 * `layerPickRows` locks the field-block row and offers the marker one, and
 * `convertibleLayers` drops both. Each says why where it applies the rule.
 *
 * TAKEN OFF THE REQUIREMENT SET AND NOT WRITTEN HERE. 99 and 100 are already
 * stated twice, once in slot-requirements.ts as the set's `alignMarkers` and
 * `fieldBlocks` and once in the analyzer as `_PREVIEW_HIDDEN_LAYERS`, and a
 * third copy in a client module is the one that would be left behind when the
 * lab's template changes.
 *
 * ONE SET, NAMED, because there is one: slot-requirements.ts's
 * REQUIREMENT_SET_NAMES holds `kanc_ebeam_v1` alone, and the slot notices page
 * reads the set by that name for the same reason. A step's form has no booked
 * slot to ask, so a figure that waited for one would hide nothing at all.
 *
 * MATCHED BY LAYER AND DATATYPE, like `isMarkerLayer`, and not by layer number
 * alone like the analyzer's PNG. The two disagree about a layout that draws
 * 99/1, and on that file the booking gate writes it: the figure agreeing with
 * what is exposed is worth more than the figure agreeing with the thumbnail.
 */
export type TemplateRole = "field_block" | "align_marker";

const TEMPLATE_ROLES: readonly (readonly [LayerId, TemplateRole])[] = (() => {
  const set = requirementSet("kanc_ebeam_v1");
  return [
    [set.fieldBlocks, "field_block"],
    [set.alignMarkers, "align_marker"],
  ];
})();

export function templateRoleOf(entry: LayerId): TemplateRole | null {
  return TEMPLATE_ROLES.find(([id]) => sameLayer(id, entry))?.[1] ?? null;
}

/**
 * The layers one dose writes: the ones it names, or every pattern layer when it
 * names none.
 *
 * READ OFF THAT DOSE ALONE, because one layer may be in several doses and is
 * written at each: `똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록`.
 *
 * AN EMPTY LIST IS THE ABSENT STATE, which is the encoding the form already uses
 * either side of this: `groupLayersOf(group) ?? []` reads the absence as an
 * empty run, and `withLayers` writes an emptied run back as the key's absence.
 *
 * A MARKER IS WRITTEN ONLY BY A DOSE THAT NAMES IT, AND THAT IS THE ONE CASE THIS
 * COULD GET WRONG. Unticking the last box is how a dose gets back to every
 * pattern layer, and a marker is not one. slot-fit.ts's `exposedGroups` is the
 * authority on both halves, and exposure-layer-pick.test.ts holds the two
 * together.
 */
export function writtenLayers(
  measured: readonly LayerId[],
  chosen: readonly LayerId[],
): readonly LayerId[] {
  return chosen.length === 0
    ? measured.filter((entry) => templateRoleOf(entry) === null)
    : chosen.filter((entry) => templateRoleOf(entry) !== "field_block");
}

/**
 * Which of a step's doses write each layer the layout draws, numbered from one
 * as the card numbers them. A layer no dose writes answers an empty run.
 */
export function dosesByLayer(
  measured: readonly LayerId[],
  doses: readonly (readonly LayerId[])[],
): ReadonlyMap<string, readonly number[]> {
  const written = doses.map((chosen) => new Set(writtenLayers(measured, chosen).map(layerKey)));
  return new Map(
    measured.map((entry) => {
      const key = layerKey(entry);
      return [key, written.flatMap((keys, index) => (keys.has(key) ? [index + 1] : []))];
    }),
  );
}

/**
 * The layers a newly added dose opens on: the first pattern layer no dose writes
 * yet, and once every one is written, whatever the last dose writes.
 *
 * The first is a step giving each pattern its own dose. The second is a dose
 * test, where the next dose is on the same pattern and only the figure changes.
 */
export function nextDoseLayers(
  measured: readonly LayerId[],
  doses: readonly (readonly LayerId[])[],
): readonly LayerId[] {
  const writers = dosesByLayer(measured, doses);
  const free = measured.find(
    (entry) => templateRoleOf(entry) === null && writers.get(layerKey(entry))?.length === 0,
  );
  if (free !== undefined) return [{ layer: free.layer, datatype: free.datatype }];
  return doses.at(-1) ?? [];
}

/**
 * Which of the figure's groups are revealed, which is what this dose would
 * write if 확인 were pressed now.
 *
 * THE PICTURE FOLLOWS THE ARITHMETIC PER ROLE AND NO LONGER DROPS BOTH ROLES.
 * `실제 그 레이아웃 화면에서 패턴이 나타나게 하고`: a marker this dose names is a
 * marker the beam writes, so the figure draws its shapes. The field blocks are
 * never drawn, because they are solid 1 mm squares tiling the whole allotted
 * area and revealing layer 100 covers every pattern under it. The analyzer's own
 * note for leaving them out of its PNG is `which the field blocks otherwise
 * cover whole`.
 *
 * `writtenLayers` is where "nothing ticked" becomes every pattern layer, so the
 * figure shows the layers a dose with no list writes rather than going blank. A
 * blank figure there would be the picture agreeing with the reading the whole
 * surface exists to contradict.
 */
export function figureLayerKeys(measured: readonly LayerId[], chosen: readonly LayerId[]): Set<string> {
  return new Set(writtenLayers(measured, chosen).map(previewLayerKey));
}

/**
 * What the 노광 시간 계산 dialog draws: `figureLayerKeys`' answer, and every
 * align-marker layer the layout draws whether or not it is ticked.
 *
 * `노광 시간 계산을 켰을 때 뜨는 기본 화면에 99번 레이어는 안보여주던데. 보여주게
 * 바꿔 줘.` The dialog is a layout being looked at, and the marker is drawn
 * wherever the layout is shown. The tick decides only whether the marker is in
 * the minutes, which `betaFlowExposedLayersNote` says under the list. The field
 * block stays out, for `figureLayerKeys`' reason.
 *
 * THIS DIALOG AND NOT THE OTHERS. The chip page's dose dialog and the Job
 * builder's preview keep `figureLayerKeys` alone, because each of those figures
 * answers what one dose writes, and a marker no dose names is not written.
 */
export function calculatorFigureKeys(measured: readonly LayerId[], chosen: readonly LayerId[]): Set<string> {
  return new Set([
    ...figureLayerKeys(measured, chosen),
    ...measured.filter((entry) => templateRoleOf(entry) === "align_marker").map(previewLayerKey),
  ]);
}

/**
 * The layers a tone conversion may be run over, which is every layer a layout
 * draws less the two the lab's template drew.
 *
 * BOTH ROLES GO, WHICH IS WHERE THIS NOW DIFFERS FROM THE EXPOSURE LIST AND USED
 * TO AGREE WITH IT. A conversion asks whether a layer's drawn shapes should
 * become a moat around themselves, and neither of the template's layers is a
 * shape this lab drew: layer 100 is 1 mm field blocks tiling 225 mm², and a moat
 * around 225 solid squares is an e-beam job nobody meant to ask for.
 *
 * AND IT IS A FILTER ON THE LIST WHERE THE EXPOSURE LIST NOW HAS A LOCK, which
 * is the same division read the other way round. There a field-block row is
 * shown and disabled, because the designer opened the list holding their own
 * file's layers and has to be told which one the arithmetic will not read. A
 * conversion opens with nothing ticked, so a shown row has nothing to undo and
 * its only possible use is being pressed. `betaLayoutsConvertTemplateNote` is
 * the sentence that says both are missing, which is what a disabled row would
 * otherwise have to say twice.
 *
 * Generic over the entry, so a caller keeps whatever else its rows carry. The
 * conversion dialog passes `LayoutLayer`s and needs the areas back.
 */
export function convertibleLayers<T extends LayerId>(drawn: readonly T[]): readonly T[] {
  return drawn.filter((entry) => templateRoleOf(entry) === null);
}

/** One line of the tick list. */
export interface LayerPickRow {
  readonly layer: number;
  readonly datatype: number;
  readonly key: string;
  readonly chosen: boolean;
  /**
   * Named by this dose and no longer drawn by the layout.
   *
   * Shown rather than dropped, which is the answer the selects this dialog
   * replaced gave and for their reason: a stale layer number costs nothing at
   * the booking gate,
   * which ignores it, but a designer who cannot see it on the list cannot
   * delete it either, and a dialog that silently dropped it on 확인 would
   * change the row without being asked to.
   */
  readonly stale: boolean;
  /**
   * Drawn by the lab's template and written by nothing, so the row is shown and
   * cannot be ticked.
   *
   * `필드 블록인 100/0 레이어는 아예 선택을 할 수 없도록 하는거지. 대신에 회색으로
   * 처리해서 보여주고 선택은 안되게 해 해당 레이어가 존재는 한다는것만 알려주면 될듯.`
   * Shown rather than dropped, which is `stale`'s own answer for its own reason:
   * the field blocks are in the file and a GDS viewer shows them, so a list
   * that left the layer out would leave a designer looking for it. Offered, it
   * was worse than absent, because 1.000 mm² beside a real pattern layer's 0.100
   * made the biggest number on the list the one the minutes never come from.
   *
   * IT IS NOT A TICK STATE AND IT IS NOT `stale`. A stale row is the designer's
   * to delete and a locked one is nobody's to choose, so `pickedLayers` drops a
   * locked row whatever the tick set holds. Only the field blocks are locked:
   * the marker row is as tickable as any pattern layer, because whether the beam
   * writes the markers is the designer's call.
   */
  readonly locked: boolean;
  /** What the layout measured on this layer, or null for a stale row, which the file no longer draws. */
  readonly areaUm2: number | null;
}

/**
 * The list one dose's dialog offers: every layer the layout draws, plus whatever
 * this dose names that the layout no longer draws. A layer another dose writes
 * is on it, and the dialog says beside the row which dose that is.
 *
 * THE FIELD-BLOCK ROW IS HERE AND IS LOCKED, WHICH IS THE ONE THING ON THIS
 * LIST A DESIGNER MAY READ AND MAY NOT ANSWER. `LayerPickRow.locked` holds why.
 * A locked row is locked whether the layout draws the layer or a stale choice
 * names it, so there is one rule and no edge: 확인 is what clears a stale
 * field-block claim, because `pickedLayers` drops the row, and an untick the
 * designer cannot make is not needed for it.
 */
export function layerPickRows(
  measured: readonly (LayerId & { readonly areaUm2: number })[],
  chosen: readonly LayerId[],
): readonly LayerPickRow[] {
  const mine = (option: LayerId) => chosen.some((pick) => sameLayer(pick, option));
  const locked = (option: LayerId) => templateRoleOf(option) === "field_block";
  const drawn = measured.map((option) => ({
    layer: option.layer,
    datatype: option.datatype,
    key: layerKey(option),
    chosen: mine(option),
    stale: false,
    locked: locked(option),
    areaUm2: option.areaUm2,
  }));
  const stale = chosen
    .filter((pick) => !measured.some((option) => sameLayer(option, pick)))
    .map((pick) => ({
      layer: pick.layer,
      datatype: pick.datatype,
      key: layerKey(pick),
      chosen: true,
      stale: true,
      locked: locked(pick),
      areaUm2: null,
    }));
  return [...drawn, ...stale];
}

/**
 * What 확인 sends, which is the ticked rows in the order the list drew them.
 *
 * In the list's order and not in the order the ticks happened, so re-opening a
 * dialog and pressing 확인 without changing anything sends what the row already
 * holds and autosave has nothing to post. A set has no order to offer, which is
 * why this reads the rows rather than the set.
 *
 * A LOCKED ROW IS NEVER SENT, HOWEVER ITS KEY GOT INTO THE SET. The control is
 * disabled, so a designer cannot put it there, and the ticks are seeded from
 * what the row already holds, so a hand-edited row naming the field blocks
 * arrives with the key in the set on the first render. The gate is here and not
 * on the seeding, because a set is the state a dialog may hold anything in and
 * this is the one place that state becomes a stored answer.
 */
export function pickedLayers(
  rows: readonly LayerPickRow[],
  ticked: ReadonlySet<string>,
): readonly LayerId[] {
  return rows
    .filter((row) => !row.locked && ticked.has(row.key))
    .map((row) => ({ layer: row.layer, datatype: row.datatype }));
}

/** The pending set with one row's tick turned around. */
export function toggled(ticked: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(ticked);
  if (!next.delete(key)) next.add(key);
  return next;
}

/**
 * The analyzer's own ten hues, so a layer wears a colour of the family the
 * uploaded layout's preview is drawn in.
 *
 * NOT THE SAME ASSIGNMENT, AND IT CANNOT BE MADE ONE. gds.py indexes this
 * palette over `layout.layer_indexes()`, which includes the layers it then
 * drops for having no area, so the hue a layer got there is not recoverable
 * from `layers_json`. What transfers is the palette, which is what keeps the
 * figure from introducing an eleventh colour vocabulary to the surface.
 */
const LAYER_HUES = [
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#ea580c",
  "#4f46e5",
] as const;

/** The 2% the analyzer leaves around its own drawing, matched so the two previews frame a layout the same way. */
export const FRAME_PAD_RATIO = 0.02;

/**
 * One nanometre, which is the floor on a frame's own span.
 *
 * MEASURED RATHER THAN PICKED, and it replaced the analyzer's own 1e-6 after a
 * test caught what that costs here. Every coordinate goes out through
 * `toFixed(4)`, because the component reads them back with `[-\d.]+` and would
 * refuse exponent notation, and `toFixed(4)` rounds a span of 1e-6 µm to a flat
 * `0.0000`: a viewBox of no width renders nothing at all, so a degenerate
 * layout drew an empty figure rather than a small one.
 *
 * It cannot touch real geometry. A GDS coordinate is an integer count of
 * database units and the smallest unit any of these files uses is a nanometre,
 * so a layout whose whole extent is under one of them is not a layout.
 */
const MIN_SPAN_UM = 1e-3;

/**
 * The layout as one SVG with a group per layer, for `LayoutGridPreview` to
 * reveal the chosen ones out of.
 *
 * `이 리스트 선택 팝업 오른쪽 섹션에 레이어별 이미지가 뜨게 해서, 사용자가
 * 레이어를 선택하는 것에 따라서 어떤 패턴들이 노광되는지 이미지로 확인할 수
 * 있게 하면 좋을 것 같아.` The component already does the showing: it hides
 * every `g.gds-layer` with a stylesheet rule and reveals the keys it is handed,
 * which is exactly a tick list's answer redrawn. What it needs is a document.
 *
 * THE FALLBACK AND NO LONGER THE FIGURE, which is what unit 144 changed about
 * this function. 0041 keeps the analyzer's per-layer polygon document beside
 * the flat preview, so a layout stored since then draws its real patterns and
 * `figureDocument` below is what picks. This still draws every layout the
 * document is missing for: one whose analysis crossed the analyzer's 25M-vertex
 * ceiling, one with no drawn geometry, and any row the backfill has not
 * reached. There was a fourth, a document over a byte limit, and it stopped
 * existing on 2026-12-16 when that limit was removed: a finished document is
 * now stored whatever its size, and `PatternDocument` carries why.
 *
 * What that buys was checked rather than assumed, because a figure of boxes is
 * worth nothing if every box is the whole chip. Read off the stored layouts'
 * own `layers_json`, the boxes separate: a full-chip frame layer, a block a few
 * hundred micrometres across set off to one side of it, and a layer drawn as a
 * sliver a few micrometres wide are three different rectangles in the same
 * frame. What the figure does not show is the shape inside the box, which
 * `betaFlowExposureLayersFigureNote` says on the figure rather than leaving a
 * reader to assume the rectangles are the pattern.
 *
 * THE FRAME IS EVERY MEASURED LAYER AND NOT THE CHOSEN ONES. The `viewBox` is
 * computed over the whole list, so ticking a box reveals a rectangle instead of
 * rescaling the picture around it. A figure that reframed on every tick would
 * make two layers of different size look alike, which is the comparison the
 * figure exists for.
 *
 * Y IS FLIPPED, because GDS is y-up and SVG is y-down, and the analyzer's own
 * groups are written `svg_y = -real_y`. Anything drawn here has to agree with
 * that, since the component's grid rectangle and scale bar are written against
 * the analyzer's convention.
 *
 * Null for a chip whose layout measures nothing, which is a chip naming no
 * layout and a chip whose layout was deleted. The dialog says so in words
 * instead.
 */
export function layerExtentSvg(measured: readonly LayerExtent[]): string | null {
  if (measured.length === 0) return null;
  const left = Math.min(...measured.map((entry) => entry.bbox.xmin));
  const right = Math.max(...measured.map((entry) => entry.bbox.xmax));
  const bottom = Math.min(...measured.map((entry) => entry.bbox.ymin));
  const top = Math.max(...measured.map((entry) => entry.bbox.ymax));
  // A layout drawing one zero-area box has no extent to frame, and a viewBox of
  // no width renders nothing at all rather than rendering small.
  const width = Math.max(right - left, MIN_SPAN_UM);
  const height = Math.max(top - bottom, MIN_SPAN_UM);
  const pad = Math.max(width, height) * FRAME_PAD_RATIO;
  // `toFixed` and never the default formatting, because the component reads the
  // viewBox back with `[-\d.]+` per number and a figure in exponent notation
  // would leave it drawing the "preview unavailable" line against a document
  // that is perfectly well formed.
  const viewBox = [left - pad, -top - pad, width + 2 * pad, height + 2 * pad]
    .map((number) => number.toFixed(4))
    .join(" ");
  const groups = measured
    .map((entry, index) => {
      const hue = LAYER_HUES[index % LAYER_HUES.length];
      const box = [
        `x="${entry.bbox.xmin.toFixed(4)}"`,
        `y="${(-entry.bbox.ymax).toFixed(4)}"`,
        `width="${Math.max(entry.bbox.xmax - entry.bbox.xmin, 0).toFixed(4)}"`,
        `height="${Math.max(entry.bbox.ymax - entry.bbox.ymin, 0).toFixed(4)}"`,
      ].join(" ");
      // The stroke is what makes a layer drawn as a line still visible: a
      // 7 µm wide sliver in a 6 mm frame is a rectangle a third of a pixel
      // across, and a fill alone would leave it off the figure entirely.
      return (
        `<g data-layer="${previewLayerKey(entry)}" class="gds-layer">` +
        `<rect ${box} fill="${hue}" fill-opacity="0.35" stroke="${hue}" ` +
        `stroke-width="${(Math.max(width, height) / 300).toFixed(4)}" />` +
        `</g>`
      );
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${groups}</svg>`;
}

/**
 * What the dialog's figure is showing, as the document and which of the two it
 * is.
 *
 * THE TAG TRAVELS WITH THE DOCUMENT because the sentence under the figure
 * differs between them and nothing a reader can see says which is up: both are
 * coloured shapes in a frame at the same scale. Deriving it at the call site by
 * comparing the chosen document against the fetched one is a value comparison
 * standing in for a tag, which is correct until the day the two strings are
 * equal.
 */
export type LayerFigure =
  | { readonly kind: "patterns"; readonly svg: string }
  | { readonly kind: "extents"; readonly svg: string }
  | { readonly kind: "none" };

/**
 * Which figure a dialog draws: the layout's own per-layer patterns once the
 * document has arrived, and the extents until then.
 *
 * THE PATTERN DOCUMENT IS CHECKED HERE BECAUSE THE FALLBACK IS BETTER THAN THE
 * COMPONENT'S. `LayoutGridPreview` matches an `<svg>` opening with a four-number
 * viewBox and draws `previewUnavailable` when it finds anything else, so a body
 * that arrived truncated or came back as something other than the file would
 * replace a working figure with a line of text. The same shape the component
 * insists on is what this looks for, and failing it is the extents rather than
 * nothing.
 *
 * A LAYOUT WITH NO EXTENTS AND A PATTERN DOCUMENT CANNOT HAPPEN, so `none` is
 * honest. The document exists because the analyzer drew polygons, and
 * `layers_json` holds a row for every layer it drew area on.
 */
export function layerFigure(pattern: string | null, extents: string | null): LayerFigure {
  if (pattern !== null && /^<svg[^>]*\sviewBox="/.test(pattern.trimStart())) {
    return { kind: "patterns", svg: pattern };
  }
  return extents === null ? { kind: "none" } : { kind: "extents", svg: extents };
}
