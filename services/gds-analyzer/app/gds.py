"""GDS layer-area analysis and SVG rendering.

Uses klayout.db directly (the same GDS-parsing engine gdsfactory itself is
built on) rather than gdsfactory's own higher-level API, since all we need
here is per-layer polygon area/geometry — a stable, low-level operation.
The SVG is built by hand from klayout Region/Polygon data rather than
pulling in a second GDS library (e.g. gdstk) just for rendering.
"""

import base64
import json
import logging
import math
import os
import re
import tempfile
from pathlib import Path

import klayout.db as kdb

_log = logging.getLogger(__name__)

# Chosen by measurement on the hologram's densest layer, where 500um takes
# 47.6 s against 54.8 s at 2000um, 103 s at 5000um and 333 s at 11000um.
# Going smaller buys little and costs accuracy, since the grid rounding at
# each seam grows with the number of seams.
_TILE_UM = 500.0

# No SVG above this, and the figure answers to `MAX_PATTERN_SVG_BYTES`, the
# 16 MiB its only consumer keeps (apps/web/lib/beta/layouts.ts). At 25M this
# never did: a 15.6M-vertex layer draws 60.2 MB and a layer at the old ceiling
# draws more, so every document between about 1M vertices and 25M was built,
# shipped and thrown away, and the union it needed was the whole upload.
#
# Measured over the ten real documents this lab has produced. The nine stored
# ones run 10 KB to 2.8 MiB from 122k to 190k vertices, which is 11.3 to 16.2
# bytes a vertex; the discarded one is 60,225,091 bytes from 15,602,554, which
# is 3.9. Smoothing collapses more of a dense layer, so the rate falls as the
# layer grows and the worst rate seen is the one a ceiling has to survive:
# 16 MiB at 16.2 bytes a vertex is 1.04M. The rate is observed over ten
# documents rather than bounded by anything, so a pathological layer could beat
# it; what that costs is a document refused, not one thrown away.
#
# 1M WAS A MEASURED REGRESSION AND THIS IS THE RETRACTION. The comment here
# used to read "the largest layout drawn today is 190k vertices, five times
# under this", and that figure was sized off the nine layouts in the beta table
# rather than off the uploads. Counted over `data/gds-uploads/*/*.gds` on
# 2026-12-16: 42 of 102 files sit between 1M and 25M vertices, and all 30 of
# those readable produced documents of 3.1 to 8.4 MiB, every one of them inside
# the byte budget and every one of them turned into a dashed box by the 1M
# ceiling. The vertex count was answering two questions at once, "will the
# document fit" and "will the union be slow", and the bytes a vertex ranges from
# 3.9 to 16.2 across real files, so no single figure can answer both.
#
# 25M is where it was before and the owner's instruction is to put it back. What
# makes that affordable is elsewhere: `_polygon_path_d` now writes relative
# deltas, measured 1.69x smaller, so the same ceiling buys 1.7x the drawing.
_SVG_VERTEX_CEILING = 25_000_000

_LAYER_COLORS = [
    "#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed",
    "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5",
]

# Visual-only simplification tolerance for the preview SVG (does not affect
# area/bbox, which are computed from the unsimplified region). 50nm is well
# below anything visible once zoomed to a 1000um e-beam field, but cuts
# vertex count (and SVG file size) drastically for curvy layouts.
_SVG_SMOOTH_TOLERANCE_UM = 0.05


def analyze_layers(file_path: str) -> list[dict]:
    """Per-layer area only (kept for backwards-compat / cheap callers)."""
    return analyze_layers_and_svg(file_path)["layers"]


def _layer_region(layout: "kdb.Layout", layer_index: int) -> "kdb.Region":
    """Region for a layer, recursively through cell hierarchy, unioned across
    *all* top cells. `Layout.top_cell()` throws if a GDS has more than one
    top cell (common for files that bundle several independent designs, or
    that carry an unreferenced leftover cell) — every layer/geometry lookup
    goes through this helper instead so such files still work, by treating
    all top-level content as belonging to one combined layout.
    """
    region = kdb.Region()
    for top in layout.top_cells():
        region += kdb.Region(top.begin_shapes_rec(layer_index))
    return region


def _vertex_count(region: "kdb.Region") -> int:
    """How dense a layer is. Both the area path and the SVG ceiling turn on it,
    so they count it the same way."""
    return sum(polygon.num_points() for polygon in region.each())


class _AreaCollector(kdb.TileOutputReceiver):
    """Sums what each tile reports. One instance per measurement."""

    def __init__(self) -> None:
        super().__init__()
        self.total = 0.0

    def put(self, ix, iy, tile, obj, dbu, clip):
        self.total += obj


def _merged_area_um2(region: "kdb.Region", dbu: float) -> float:
    """Area of the union of `region`, in um^2.

    `Region.area()` already answers this, because a Region defaults to merged
    semantics and so reports the area of the boolean union rather than the sum
    of its polygons. On a dense layer that union is the whole cost: one real
    500 MB hologram, 105,416 polygons and 62.7M vertices on a single layer,
    took 925.5 s there while summing the polygons' own areas took 0.64 s.

    Tiling splits that union across cores. Area is additive over a partition and
    each tile is clipped to its own box first, so the sum over tiles answers the
    same question: the hologram comes back as 4,043,617 um^2 either way, in
    48.4 s tiled against 925.5 s flat. Dropping the clip is what would make it
    an approximation, and a bad one, because a polygon spanning four tiles is
    then counted four times (+78% on that layer, measured).

    It is accurate rather than identical. Clipping at a tile edge snaps the cut
    to the database grid, so a shape that crosses one loses or gains a fraction
    of a unit. Over this lab's 88 stored layouts, 104 of 274 layers disagree
    with the flat call and the widest gap is 23 parts per million.

    The owner weighed those 23 ppm against the seconds on 2026-12-16 and chose
    the seconds. On the layer that prompted it the two calls differ by 0.01 ppm,
    which is 0.001 um^2, a square 32 nm on a side; the exposure time the area
    feeds moves by 0.03 s on a 20-minute write and is displayed ceiled to whole
    minutes, so no figure anyone reads changes. Nothing already stored is
    recomputed, so the 23 ppm applies to uploads from here on.
    """
    collector = _AreaCollector()
    processor = kdb.TilingProcessor()
    processor.input("pattern", region)
    processor.tile_size(_TILE_UM, _TILE_UM)
    processor.threads = max(1, os.cpu_count() or 1)
    processor.var("scale", dbu * dbu)
    processor.output("area", collector)
    # `_tile` is nil when the whole region fits one tile and KLayout skips
    # tiling, and `pattern & nil` raises rather than passing the input through.
    processor.queue("_output(area, (_tile ? (pattern & _tile) : pattern).area * scale)")
    processor.execute("merged area")
    return collector.total


def _area_and_union(
    region: "kdb.Region", dbu: float, draws_svg: bool
) -> tuple[float, "kdb.Region | None"]:
    """The layer's area in um^2, and the union it was read off when there is one.

    THE UNION IS THE WHOLE COST AND IT WAS BEING PAID TWICE. Both the area and
    the SVG want the boolean union of the layer. `Region.area()` computes one
    internally under merged semantics and throws it away, and `region.merged()`
    then computes the same union again for `smoothed`. Measured on a 2.2 MB
    grating from this lab, two layers of 139,470 and 41,432 vertices, where
    /analyze took 19.6 s wall. Per layer the two unions cost 5.71 s
    and 6.48 s on one, 3.46 s and 3.47 s on the other. Handed an already-merged
    region, `area()` and `smoothed()` are each 0.01 s, so the second union buys
    nothing. Merging once takes the same file to 10.3 s.

    WHICH PATH A LAYER TAKES IS WHETHER ANYONE WANTS THE GEOMETRY, NOT HOW BIG
    IT LOOKS. A vertex count was the test until 2026-12-16 and it predicts
    neither the cost nor the document: a 15.6M-vertex layer of 929,167 polygons
    merges flat in 89.75 s and 6.01 GB while an 18.2M-vertex layer of 9,876
    merges in 10.63 s and 0.79 GB, both measured here. Drawing an SVG needs the
    union's geometry and no tiling can avoid it, so there the flat merge is
    computed once and shared. Drawing none means nobody reads the geometry, and
    then `_merged_area_um2` answers the area off tiles and never materialises a
    whole union: 5.91 s and 0.82 GB on that same dense layer.

    `Region.merged()` DEFERS THE UNION. `count()` is free because the polygon
    count is known, but the geometry is not built until the first full
    traversal, so a profile reads as if `area()` or `smoothed()` were expensive
    when either is only the first caller to touch it. Measured: `merged()` 10.85
    s, `count()` 0.00 s, a walk over every polygon 78.90 s, then `area()` 0.08
    s. Whichever of the two runs first pays, which is why sharing is worth this
    function and why neither figure below is the union's own price.

    The area is identical on the shared path, not merely close. Merged semantics
    means `region.area()` already answers the union's area, so reading it off
    the materialised union is the same computation named twice. Measured
    against the two values the live row for that layout already holds:
    9105769.774583 and 695530.259866.
    """
    if not draws_svg:
        return _merged_area_um2(region, dbu), None
    merged = region.merged()
    return merged.area() * dbu * dbu, merged


_PNG_PIXELS = 2400
_PNG_FILL_OPACITY = 0.55

# The template's field-block frame (100), on every datatype. It stays in
# `layers` and in `overall_bbox`, because apps/web/lib/beta/slot-requirements.ts
# names it and a slot judges a layout on it. It is kept out of the preview only,
# which exists to show a designer their own pattern: out of its paint, which the
# field blocks would otherwise cover whole, and out of its frame, which they
# would otherwise widen around a small pattern.
#
# THE ALIGNMENT MARKS (99) WERE HIDDEN TOO UNTIL 2026-12-18, and are drawn and
# framed now on the owner's word, once 정렬 마크 추가 let a designer place their
# own: 근데 이렇게 할거면 썸네일에도 마크 사진 보여주는게 낫겠다. A mark placed off
# the pattern widens the frame to hold it rather than being cut off.
_PREVIEW_HIDDEN_LAYERS = frozenset({100})


def _over_white(hex_color: str) -> tuple[int, int, int]:
    """The SVG paints each layer at 0.55 over the page. KLayout has no per-layer
    alpha, so the same colour is mixed against white up front and painted solid,
    which matches wherever layers do not overlap."""
    channels = (int(hex_color[1:3], 16), int(hex_color[3:5], 16), int(hex_color[5:7], 16))
    return tuple(
        round(_PNG_FILL_OPACITY * c + (1 - _PNG_FILL_OPACITY) * 255) for c in channels
    )


def _render_png(
    layout: "kdb.Layout",
    source_path: str | None,
    frame: "kdb.DBox",
    paint_keys: frozenset[str],
) -> str:
    """The layout as a base64 PNG, framed on `frame` and painting `paint_keys`.

    Both come from the caller that computed the reported numbers, so the
    picture paints exactly the layers it is framed on. That set is the
    reported layers minus the template's, which is why the frame can be
    narrower than the reported bounding box.

    A preview exists so a designer can see what they uploaded. The SVG carries
    every vertex, so its size tracks vertex count and a dense layout produces a
    document no browser renders: one real 500 MB layout came back as 235 MB
    after a 1609 s build. The PNG of the same layout is 0.09 MB in 4.1 s,
    because its size is set by the pixel count and not by the geometry.

    Three of the settings below are load-bearing and were each measured wrong
    first. `no-stipple` is not "fill solid", it is "do not fill", so with the
    frame off it renders nothing at all. `width = 0` drops the frame, and a
    2 um waveguide inside a 20 um pixel then survives on fill coverage alone
    and breaks into dashes: on that layout it inked 19.8% against 24.5% with
    the frame on, and the gap closes as resolution rises, which is what a
    sub-pixel dropout looks like. Colours are keyed by layer rather than by
    enumeration order, because the view lists layers in its own order and the
    SVG's palette is indexed off the layout's.
    """
    try:
        import klayout.lay as lay
    except ImportError:
        return ""

    try:
        return _draw_png(lay, layout, source_path, frame, paint_keys)
    except Exception:
        # The numbers are the part a booking is checked against, and they are
        # already computed. Losing the picture must not lose the upload.
        _log.exception("preview render failed; continuing without a PNG")
        return ""


def _draw_png(
    lay,
    layout: "kdb.Layout",
    source_path: str | None,
    frame: "kdb.DBox",
    paint_keys: frozenset[str],
) -> str:
    palette = {
        _layer_key(layout.get_info(layer_index)): _LAYER_COLORS[index % len(_LAYER_COLORS)]
        for index, layer_index in enumerate(layout.layer_indexes())
    }

    with tempfile.TemporaryDirectory() as workdir:
        gds_path = source_path
        if gds_path is None:
            gds_path = str(Path(workdir) / "in-memory.gds")
            layout.write(gds_path)

        view = lay.LayoutView()
        view.set_config("background-color", "#ffffff")
        view.set_config("grid-visible", "false")
        view.set_config("grid-show-ruler", "false")
        view.set_config("text-visible", "false")
        view.set_config("bitmap-oversampling", "3")
        view.load_layout(gds_path, 0)
        view.max_hier()

        for properties in view.each_layer():
            key = f"{properties.source_layer}:{properties.source_datatype}"
            if key not in paint_keys:
                properties.visible = False
                continue
            red, green, blue = _over_white(palette.get(key, _LAYER_COLORS[0]))
            packed = 0xFF000000 | (red << 16) | (green << 8) | blue
            properties.fill_color = packed
            properties.frame_color = packed
            properties.dither_pattern = 0
            properties.width = 1

        # Framing on the file rather than on `frame` is what let a layer with no
        # area move the picture's edges, since `zoom_fit` fits every shape the
        # file carries and a zero-width path is a shape. The numbers skip such a
        # layer, so the two disagreed about how far the layout reaches.
        box = frame
        if box.width() <= 0 and box.height() <= 0:
            view.zoom_fit()
            box = view.box()
        pad = max(box.width(), box.height()) * 0.02
        view.zoom_box(
            kdb.DBox(box.left - pad, box.bottom - pad, box.right + pad, box.top + pad)
        )

        png_path = Path(workdir) / "preview.png"
        view.save_image(str(png_path), _PNG_PIXELS, _PNG_PIXELS)
        return base64.b64encode(png_path.read_bytes()).decode("ascii")


def _grown(
    box: list[float] | None, xmin: float, ymin: float, xmax: float, ymax: float
) -> list[float]:
    if box is None:
        return [xmin, ymin, xmax, ymax]
    return [min(box[0], xmin), min(box[1], ymin), max(box[2], xmax), max(box[3], ymax)]


def _layer_key(info: "kdb.LayerInfo") -> str:
    return f"{info.layer}:{info.datatype}"


def _parse_layer_keys(layer_keys: list[str]) -> set[tuple[int, int]]:
    """`["1:0", "3/0"]` -> `{(1, 0), (3, 0)}`. Both separators are accepted
    because the two surfaces spell the same selection differently: the old
    site's layer picker posts `1:0`, while the new one shows a designer `1/0`.
    """
    parsed: set[tuple[int, int]] = set()
    for key in layer_keys:
        layer_num_s, _, datatype_s = key.replace("/", ":").partition(":")
        try:
            parsed.add((int(layer_num_s), int(datatype_s)))
        except ValueError:
            raise ValueError(f"invalid layer key: {key!r}")
    return parsed


def _trim(v: float) -> str:
    """`0.00` is three bytes of nothing, and a layout on a grid is mostly those."""
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("", "-", "-0") else s


def _polygon_path_d(polygon: "kdb.Polygon", dbu: float) -> str:
    """RELATIVE LINETOS AND ABSOLUTE SUBPATH STARTS, measured at 1.69x fewer
    bytes than the absolute `M x,y L x,y` this replaced on 2026-12-16.

    Where the saving is. A neighbouring point is a step away, so a delta is one
    or two digits where an absolute coordinate is six or seven, and a step along
    one axis writes the other as a single `0`. Measured on the owner's own
    layout: 59,903,256 bytes absolute against 35,463,368 relative over the same
    3,626,986 points, and 1.70x on an unrelated layout whose geometry is a long
    serpentine rather than a pillar array, so the ratio is not an artefact of one
    file's shape. It is the same picture either way, which is the whole reason
    this is the economy to spend: nothing about the drawing changes.

    WHY THE SUBPATH START STAYS ABSOLUTE. A relative `m` is measured from the
    current point, and after `z` that is the start of the subpath just closed,
    so a hole's position would depend on the hull's. One absolute pair per
    subpath costs about 9% of the points here and buys subpaths that cannot
    corrupt each other.

    WHY THE CURSOR IS THE ROUNDED POSITION AND NOT THE TRUE ONE. Each delta is
    quantised to 0.01 um. Subtracting unrounded positions leaves every one of
    those roundings in the path and they accumulate; tracking where the renderer
    actually is keeps every point inside half a quantum of the truth however
    long the path. `tests/test_path_encoding.py` walks a 50,000-point sawtooth
    to hold that, because a drift of hundredths of a micron is invisible in a
    screenshot and wrong in a layout a designer measures against.
    """

    def ring_d(points) -> str:
        # flip Y: GDS is Y-up, SVG is Y-down
        start_x = round(points[0].x * dbu, 2)
        start_y = round(-(points[0].y * dbu), 2)
        head = f"M {_trim(start_x)},{_trim(start_y)}"
        if len(points) == 1:
            return f"{head} z"
        cursor_x, cursor_y = start_x, start_y
        steps = []
        for p in points[1:]:
            dx = round(round(p.x * dbu, 2) - cursor_x, 2)
            dy = round(round(-(p.y * dbu), 2) - cursor_y, 2)
            steps.append(f"{_trim(dx)},{_trim(dy)}")
            cursor_x += dx
            cursor_y += dy
        return f"{head} l " + " ".join(steps) + " z"

    hull_pts = list(polygon.each_point_hull())
    if not hull_pts:
        return ""
    parts = [ring_d(hull_pts)]
    for h in range(polygon.holes()):
        hole_pts = list(polygon.each_point_hole(h))
        if hole_pts:
            parts.append(ring_d(hole_pts))
    return " ".join(parts)


def analyze_layers_and_svg(file_path: str) -> dict:
    """Returns per-layer area+bbox (in um, real GDS orientation), an SVG
    string with one <g data-layer="L:D"> group per layer (all layers
    present; the frontend toggles visibility per the user's layer
    selection), the overall bbox across all layers, and the centre of every
    alignment mark on layer 99 (`_align_mark_centres`).
    """
    layout = kdb.Layout()
    layout.read(file_path)
    return _analyze_layout(layout, file_path)


_GROUP_PATH = re.compile(r'<g data-layer="([^"]+)" class="gds-layer"><path d="([^"]*)"')


def reanalyze_layers(
    file_path: str, changed_keys: list[str], base_layers: list[dict], base_svg: str
) -> dict:
    """`analyze_layers_and_svg` of a file whose `changed_keys` layers are the
    only ones that differ from a layout already analysed as `base_layers` and
    `base_svg`, with every other layer's area and drawing taken from that base.
    정렬 마크 추가 is the caller: its marks change layer 99/0 and nothing else,
    and the union of every other layer is what a full analysis spends its time
    on.

    The answer is the full analysis's, to the byte, because only the union and
    its drawing are reused; tests/test_reanalyze.py holds that. Each layer's
    colour and the order of the groups still come off this file, and they have
    to: klayout writes layers back in an order of its own, so a rewritten file
    can colour every layer differently from its source. The bbox and the ceiling
    are cheap and are computed as they always are.

    A layer is reused only where the full analysis would have read its area off
    the union. A base whose document is empty crossed the ceiling, so some of its
    areas came off tiles and none of them can stand in for a union; such a base
    reuses nothing. Past the ceiling in this file a layer is measured on tiles
    again, which is the cheap path.

    THE PNG IS DRAWN AGAIN, AND IT IS MOST OF WHAT IS LEFT: 0.90 s of 0.94 s on
    a synthetic two-layer grating that takes 15.1 s in full. The picture paints
    the marker layer, so the source's picture is not the marked file's. It
    would not be even with 99 hidden, which it was when this was measured:
    adding marks to a file that had none moved 4 edge pixels of the painted
    layers, and a rewritten file whose layer order moved recolours whole layers.
    """
    changed = _parse_layer_keys(changed_keys)
    drawn = dict(_GROUP_PATH.findall(base_svg))
    known: dict[str, tuple[float, str]] = {}
    if base_svg:
        for entry in base_layers:
            if (entry["layer"], entry["datatype"]) not in changed:
                key = f"{entry['layer']}:{entry['datatype']}"
                known[key] = (entry["area_um2"], drawn.get(key, ""))
    layout = kdb.Layout()
    layout.read(file_path)
    return _analyze_layout(layout, file_path, known)


# How far every shape on layer 99 grows before the merge that makes one mark of
# a cross and its brackets: gaps under twice this close. The site's own mark
# (apps/web/lib/beta/align-marks.ts) keeps its brackets 200 µm off the arms.
# Measured on the lab's old template, its 2708 polygons read as the 4 marks
# they are at 250 µm and as 20 pieces at 50 µm.
_MARK_JOIN_UM = 250.0
_MARK_LAYER = 99


def _align_mark_centres(region: "kdb.Region", dbu: float) -> list[dict]:
    """Each mark on `region` as the centre of its piece's box, to the nanometre,
    top row first and then left to right, which is the order P, Q, R, S read in."""
    pieces = region.sized(round(_MARK_JOIN_UM / dbu)).merged()
    centres = []
    for piece in pieces.each():
        box = piece.bbox()
        centres.append(
            {
                "x_um": round((box.left + box.right) / 2 * dbu, 3) + 0.0,
                "y_um": round((box.bottom + box.top) / 2 * dbu, 3) + 0.0,
            }
        )
    return sorted(centres, key=lambda c: (-c["y_um"], c["x_um"]))


def _analyze_layout(
    layout: "kdb.Layout",
    source_path: str | None = None,
    known: dict[str, tuple[float, str]] | None = None,
) -> dict:
    """Same as `analyze_layers_and_svg`, but operating on an already-loaded
    (possibly in-memory-built, never touching disk) `kdb.Layout` — used to
    render the converted output of `convert_negative_to_positive` with the
    exact same per-layer SVG/bbox logic as a freshly-uploaded file.

    `known` is `reanalyze_layers`'s: a layer key's area and path data, used in
    place of the union for a layer the SVG still draws.
    """
    dbu = layout.dbu

    layer_results = []
    svg_groups = []
    paint_keys: set[str] = set()
    overall_box: list[float] | None = None
    # The thumbnail's frame. The field blocks stay in the numbers and out of
    # this, because the owner reads the thumbnail as the pattern's own extent
    # and a field block several times wider left the pattern a small island.
    painted_box: list[float] | None = None
    svg_vertices = 0
    svg_abandoned = False
    marks = kdb.Region()

    for idx, layer_index in enumerate(layout.layer_indexes()):
        info = layout.get_info(layer_index)
        region = _layer_region(layout, layer_index)
        vertices = _vertex_count(region)
        if vertices == 0:
            continue
        if info.layer == _MARK_LAYER:
            marks += region
        # Whether this layer is drawn is settled before its area, because that is
        # what decides whether the area needs a union at all. A degenerate layer
        # of zero area now spends its vertices on this budget where it used to
        # skip out first, which is what drawing it would have cost.
        svg_vertices += vertices
        if svg_vertices > _SVG_VERTEX_CEILING:
            svg_abandoned = True
        layer_key = _layer_key(info)
        reused = None if svg_abandoned or known is None else known.get(layer_key)
        if reused is None:
            area_um2, merged = _area_and_union(region, dbu, not svg_abandoned)
        else:
            area_um2, merged = reused[0], None
        if area_um2 <= 0:
            continue

        box = region.bbox()
        xmin, ymin = box.left * dbu, box.bottom * dbu
        xmax, ymax = box.right * dbu, box.top * dbu

        overall_box = _grown(overall_box, xmin, ymin, xmax, ymax)

        color = _LAYER_COLORS[idx % len(_LAYER_COLORS)]
        path_d = ""
        if reused is not None:
            path_d = reused[1]
        elif not svg_abandoned:
            tolerance_dbu = _SVG_SMOOTH_TOLERANCE_UM / dbu
            union = merged if merged is not None else region.merged()
            simplified = union.smoothed(tolerance_dbu, True)
            path_d = " ".join(d for d in (_polygon_path_d(p, dbu) for p in simplified.each()) if d)

        if info.layer not in _PREVIEW_HIDDEN_LAYERS:
            paint_keys.add(layer_key)
            painted_box = _grown(painted_box, xmin, ymin, xmax, ymax)
        if path_d:
            path_el = (
                f'<path d="{path_d}" fill="{color}" fill-opacity="0.55" '
                f'stroke="{color}" stroke-width="0" fill-rule="evenodd" />'
            )
            svg_groups.append(f'<g data-layer="{layer_key}" class="gds-layer">{path_el}</g>')

        layer_results.append(
            {
                "layer": info.layer,
                "datatype": info.datatype,
                "area_um2": area_um2,
                "bbox": {"xmin": xmin, "ymin": ymin, "xmax": xmax, "ymax": ymax},
            }
        )

    layer_results.sort(key=lambda r: (r["layer"], r["datatype"]))

    if overall_box is None:
        overall_box = [0.0, 0.0, 0.0, 0.0]
    xmin, ymin, xmax, ymax = overall_box

    svg_ymin = -ymax
    width = max(xmax - xmin, 1e-6)
    height = max(ymax - ymin, 1e-6)
    pad = max(width, height) * 0.02
    view_box = f"{xmin - pad:.4f} {svg_ymin - pad:.4f} {width + 2 * pad:.4f} {height + 2 * pad:.4f}"

    # A partial document would claim the layers it did reach are the whole
    # layout, so a layout that crossed the ceiling has no SVG at all.
    svg = (
        ""
        if svg_abandoned
        else f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}">'
        + "".join(svg_groups)
        + "</svg>"
    )

    return {
        "layers": layer_results,
        "svg": svg,
        "png_base64": _render_png(
            layout,
            source_path,
            kdb.DBox(*(painted_box or overall_box)),
            frozenset(paint_keys),
        ),
        "overall_bbox": {"xmin": xmin, "ymin": ymin, "xmax": xmax, "ymax": ymax},
        "align_marks": _align_mark_centres(marks, dbu),
    }


# Must match FIELD_SIZE_UM in apps/web/components/LayoutGridPreview.tsx — this
# is the same 1000um e-beam field grid used there to compute the minimal
# bounding box, reused here purely for reporting/preview framing (which
# field(s) this pattern falls into), not for the exposure geometry itself.
# `measure_geometry` reports against the same grid, so a pattern lands in the
# same fields whichever of the two a caller asks.
_FIELD_SIZE_UM = 1000.0


def _occupied_fields(pattern: "kdb.Region", pitch_dbu: int, dbu: float) -> list[dict]:
    """The grid cells `pattern` has area in, row by row, with that area.

    A cell index is floor(coordinate / pitch) against absolute zero, the same
    anchoring `convert_negative_to_positive` reports as grid_bounds, so two
    layouts measured independently agree on where the field boundaries sit.
    """
    # Only a cell some polygon's bounding box reaches can hold area, so the
    # candidates come from the polygons rather than from a dense scan of the
    # pattern's own grid rectangle. One stray far-off polygon spans a huge
    # number of cells while occupying two of them, and a dense scan would
    # spend the whole request on the empty ones in between.
    candidates: set[tuple[int, int]] = set()
    for polygon in pattern.each():
        poly_box = polygon.bbox()
        for iy in range(poly_box.bottom // pitch_dbu, poly_box.top // pitch_dbu + 1):
            for ix in range(poly_box.left // pitch_dbu, poly_box.right // pitch_dbu + 1):
                candidates.add((ix, iy))

    occupied = []
    for ix, iy in sorted(candidates, key=lambda cell: (cell[1], cell[0])):
        cell_box = kdb.Box(ix * pitch_dbu, iy * pitch_dbu, (ix + 1) * pitch_dbu, (iy + 1) * pitch_dbu)
        # Overlapping polygons, within one layer or across two, must not count
        # twice. klayout's merged semantics make this the area of their union.
        area_dbu = (pattern & kdb.Region(cell_box)).area()
        if area_dbu <= 0:
            continue
        occupied.append({"ix": ix, "iy": iy, "area_um2": area_dbu * (dbu**2)})
    return occupied


def measure_geometry(file_path: str, layer_keys: list[str], field_size_um: float | None = None) -> dict:
    """Field-grid occupancy and centred extent for the selected layers.

    Measures only. Nothing here decides whether a number is acceptable; that
    belongs to whoever compares it against an equipment slot.
    """
    layout = kdb.Layout()
    layout.read(file_path)
    return _measure_layout(layout, layer_keys, field_size_um)


def _measure_layout(layout: "kdb.Layout", layer_keys: list[str], field_size_um: float | None) -> dict:
    """Two numbers a caller cannot get from per-layer area and bounding box.

    `fields` is which cells of the e-beam field grid the pattern touches, and
    how much pattern area sits in each. A field costs settling time whether it
    holds one polygon or a thousand, so the count of touched cells is the
    useful figure and a bounding box over them is not: a pattern can span many
    cells while leaving most of them empty.

    `extent` is the pattern's own centre and how far it reaches from there.
    The half extents are what a plus-or-minus constraint compares against. The
    absolute bbox stays alongside them, because half extents alone do not say
    where on the wafer the pattern sits.

    An empty `layer_keys` measures every layer that has area, which is what
    `_analyze_layout` already reports on. A selection matters because an
    exposure writes the layers a designer picked: a frame or label layer
    nobody exposes would otherwise inflate both numbers.
    """
    if field_size_um is None:
        field_size_um = _FIELD_SIZE_UM
    if field_size_um <= 0:
        raise ValueError("field_size_um must be > 0")

    dbu = layout.dbu
    pitch_dbu = round(field_size_um / dbu)
    if pitch_dbu < 1:
        raise ValueError(f"field_size_um must be at least one database unit ({dbu} um)")

    selected = _parse_layer_keys(layer_keys)
    present = {(layout.get_info(li).layer, layout.get_info(li).datatype) for li in layout.layer_indexes()}
    missing = selected - present
    if missing:
        raise ValueError(f"file has no layer(s): {sorted(missing)}")

    # A region from `_layer_region` reads its polygons back out of `layout`
    # rather than copying them, so it empties itself the moment `layout` is
    # collected. Every use below happens inside this call, which the argument
    # keeps alive.
    pattern = kdb.Region()
    measured: list["kdb.LayerInfo"] = []
    for layer_index in layout.layer_indexes():
        info = layout.get_info(layer_index)
        if selected and (info.layer, info.datatype) not in selected:
            continue
        region = _layer_region(layout, layer_index)
        if region.area() <= 0:
            continue
        measured.append(info)
        pattern += region

    measured.sort(key=lambda info: (info.layer, info.datatype))
    result = {
        "dbu": dbu,
        "selected_layers": [_layer_key(info) for info in measured],
    }

    if pattern.is_empty():
        return {
            **result,
            "extent": None,
            "fields": {"pitch_um": field_size_um, "count": 0, "index_bounds": None, "occupied": []},
        }

    box = pattern.bbox()
    xmin, ymin = box.left * dbu, box.bottom * dbu
    xmax, ymax = box.right * dbu, box.top * dbu

    occupied = _occupied_fields(pattern, pitch_dbu, dbu)

    return {
        **result,
        "extent": {
            "bbox_um": {"xmin": xmin, "ymin": ymin, "xmax": xmax, "ymax": ymax},
            "center_um": {"x": (xmin + xmax) / 2, "y": (ymin + ymax) / 2},
            "half_width_um": (xmax - xmin) / 2,
            "half_height_um": (ymax - ymin) / 2,
        },
        "fields": {
            "pitch_um": field_size_um,
            "count": len(occupied),
            "index_bounds": {
                "ix_min": min(cell["ix"] for cell in occupied),
                "ix_max": max(cell["ix"] for cell in occupied),
                "iy_min": min(cell["iy"] for cell in occupied),
                "iy_max": max(cell["iy"] for cell in occupied),
            },
            "occupied": occupied,
        },
    }


def convert_negative_to_positive(file_path: str, layer_keys: list[str], isolation_gap_um: float) -> dict:
    """Converts the selected negative-resist waveguide-line layers into the
    equivalent positive-resist exposure pattern; every other layer in the
    file is carried through unchanged into the output, so the result is a
    normal multi-layer GDS again (just with the selected layers replaced).

    In negative resist, the drawn polygon (the waveguide line itself) is what
    stays after development, so exposing exactly the line works. In positive
    resist, exposed area is *removed*, so to keep the waveguide itself intact
    it must stay unexposed — but rather than exposing the entire surrounding
    field (which would blow up e-beam write time for no reason), only a thin
    isolation-gap-wide moat immediately around the waveguide is exposed. That
    moat opens an isolation trench that separates the waveguide from the
    surrounding material; everything beyond it is left untouched, same as
    the waveguide itself.

    The moat is `buffered - waveguide`, where `buffered = waveguide.sized(gap)`
    (isotropic outward buffer) — the ring between the original outline and
    the gap-offset outline, not the whole field. This is computed separately
    per selected layer (each keeps its own ring around its own geometry).
    """
    if not layer_keys:
        raise ValueError("적어도 하나의 레이어를 선택해야 합니다")
    if isolation_gap_um <= 0:
        raise ValueError("isolation_gap_um must be > 0")

    selected = _parse_layer_keys(layer_keys)

    layout = kdb.Layout()
    layout.read(file_path)
    dbu = layout.dbu
    gap_dbu = round(isolation_gap_um / dbu)

    found = {(layout.get_info(li).layer, layout.get_info(li).datatype) for li in layout.layer_indexes()}
    missing = selected - found
    if missing:
        raise ValueError(f"file has no layer(s): {sorted(missing)}")

    out_layout = kdb.Layout()
    out_layout.dbu = dbu
    out_top = out_layout.create_cell("TOP")

    for layer_index in layout.layer_indexes():
        info = layout.get_info(layer_index)
        region = _layer_region(layout, layer_index).merged()
        if region.is_empty():
            continue

        if (info.layer, info.datatype) in selected:
            buffered = region.sized(gap_dbu)
            out_region = (buffered - region).merged()
            if out_region.is_empty():
                raise ValueError(
                    f"isolation_gap_um이 너무 작아 layer {info.layer}:{info.datatype}에 노광할 영역이 없습니다"
                )
        else:
            out_region = region

        out_layer_index = out_layout.layer(info.layer, info.datatype)
        out_top.shapes(out_layer_index).insert(out_region)

    analyzed = _analyze_layout(out_layout)
    xmin, ymin, xmax, ymax = (
        analyzed["overall_bbox"]["xmin"],
        analyzed["overall_bbox"]["ymin"],
        analyzed["overall_bbox"]["xmax"],
        analyzed["overall_bbox"]["ymax"],
    )
    grid_bounds = {
        "leftUm": math.floor(xmin / _FIELD_SIZE_UM) * _FIELD_SIZE_UM,
        "bottomUm": math.floor(ymin / _FIELD_SIZE_UM) * _FIELD_SIZE_UM,
        "rightUm": math.ceil(xmax / _FIELD_SIZE_UM) * _FIELD_SIZE_UM,
        "topUm": math.ceil(ymax / _FIELD_SIZE_UM) * _FIELD_SIZE_UM,
    }

    with tempfile.NamedTemporaryFile(suffix=".gds", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        out_layout.write(tmp_path)
        gds_bytes = Path(tmp_path).read_bytes()
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    return {
        "layers": analyzed["layers"],
        "svg": analyzed["svg"],
        "overall_bbox": analyzed["overall_bbox"],
        "grid_bounds": grid_bounds,
        "gds_base64": base64.b64encode(gds_bytes).decode("ascii"),
    }


def parse_polygons(raw: bytes) -> list[list[tuple[float, float]]]:
    """`[[[x, y], ...], ...]` in micrometres, each polygon three points or more
    and every coordinate a finite number, or a ValueError saying which part is
    not."""
    try:
        data = json.loads(raw)
    except ValueError as e:
        raise ValueError(f"polygons are not JSON: {e}")
    if not isinstance(data, list):
        raise ValueError("polygons must be a list")
    polygons: list[list[tuple[float, float]]] = []
    for index, points in enumerate(data):
        if not isinstance(points, list) or len(points) < 3:
            raise ValueError(f"polygon {index} needs three points or more")
        polygon: list[tuple[float, float]] = []
        for point in points:
            if (
                not isinstance(point, list)
                or len(point) != 2
                or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in point)
                or not all(math.isfinite(v) for v in point)
            ):
                raise ValueError(f"polygon {index} has a point that is not two finite numbers")
            polygon.append((float(point[0]), float(point[1])))
        polygons.append(polygon)
    return polygons


def add_polygons_to_layer(
    file_path: str,
    polygons_um: list[list[tuple[float, float]]],
    layer: int,
    datatype: int,
    clear_existing: bool,
) -> bytes:
    """The file again with `polygons_um` drawn on `layer`/`datatype`, and
    nothing else about it changed: every other layer, the cell hierarchy and
    the database unit come back as they were read. With `clear_existing` the
    layer is emptied first, in every cell.

    THE POLYGONS GO INTO EVERY TOP CELL. A designer writes one top cell at a
    time, and `_layer_region` reads a file with several as one combined layout,
    so each of them carries the marks and the combined reading draws them once.
    A file with no cell at all gets one, so an empty layout still takes marks.

    Written in the format the file came in, by its suffix.
    """
    layout = kdb.Layout()
    layout.read(file_path)
    index = layout.layer(layer, datatype)
    if clear_existing:
        layout.clear_layer(index)
    tops = list(layout.top_cells()) or [layout.create_cell("TOP")]
    shapes = [kdb.DPolygon([kdb.DPoint(x, y) for x, y in points]) for points in polygons_um]
    for top in tops:
        target = top.shapes(index)
        for shape in shapes:
            target.insert(shape)

    with tempfile.NamedTemporaryFile(suffix=Path(file_path).suffix, delete=False) as tmp:
        tmp_path = tmp.name
    try:
        layout.write(tmp_path)
        return Path(tmp_path).read_bytes()
    finally:
        Path(tmp_path).unlink(missing_ok=True)
