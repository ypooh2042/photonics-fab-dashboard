"""Build the GDS fixture the exposure-layer recipe uploads.

Run it with the analyzer's own interpreter, which is the one that has klayout:

    services/gds-analyzer/venv/bin/python \
      .claude/skills/verify-fab-dashboard/fixtures/make-exposure-layer-gds.py <outdir>

Every figure here is invented for this file. Nothing is taken from the lab's own
uploads, because this repository is public and a fixture is a published number.

WHY make-booking-gds.py COULD NOT BE USED. Every file it writes has exactly one
pattern layer, and one layer cannot tell a choice of layers from the absence of
one: narrowing to the only layer there is prices the same as not narrowing at
all. This file writes three pattern layers of deliberately different areas plus
the field blocks, so each of the four things the feature has to prove reads as a
different number on the page.

The field blocks are here and they are the sharp one. The design rules recommend
merging a layout with base.gds, which draws a solid 15 x 15 mm square of 1 mm
blocks on layer 100. Counted as pattern that is 225 mm2 and no window would take
the booking, which is why the requirement set excludes the layer and why a
designer naming it has to get nothing rather than get it.
"""

import sys
from pathlib import Path

import klayout.db as kdb

DBU = 0.001  # micrometres per database unit

MARKER_LAYER = (99, 0)
FIELD_BLOCK_LAYER = (100, 0)

#: The four positions kanc_ebeam_v1 states, in micrometres. Outside the 15 mm
#: pattern square and inside the 22 mm chip, which is the whole point of them.
MARKERS_UM = [(-9000, 6000), (-9000, -6000), (9000, -6000), (9000, 6000)]
MARKER_HALF_UM = 1500

LINE_WIDTH_UM = 0.5

#: Three pattern layers, each a run of lines over its own square.
#:
#: Layer 1 is the cheap one and fits the square. Layer 2 is the dear one, four
#: times the area, so choosing it alone costs visibly more than choosing layer 1
#: alone. Layer 3 overruns the 15 mm square on purpose: with no choice stated the
#: whole file is refused by the extent rule, and exposing only 1 and 2 books.
PATTERNS = (
    ((1, 0), 14_800, 200),
    ((2, 0), 14_800, 800),
    ((3, 0), 16_400, 100),
)

#: 1 mm blocks tiling the 15 mm square, which is what base.gds draws.
FIELD_BLOCK_PITCH_UM = 1000
FIELD_BLOCK_EDGE = 15


def _dbu(value: float) -> int:
    return round(value / DBU)


def _lines(cell, layer, extent_um: float, count: int) -> None:
    """Horizontal lines filling a square of `extent_um`, centred on the origin."""
    half = extent_um / 2
    # Spread so the outermost line's own edge lands on the square's edge rather
    # than half a linewidth past it, which would make the measured extent exceed
    # the figure this file names.
    first = -half + LINE_WIDTH_UM / 2
    step = (extent_um - LINE_WIDTH_UM) / (count - 1)
    for index in range(count):
        y = first + index * step
        cell.shapes(layer).insert(
            kdb.Box(
                _dbu(-half),
                _dbu(y - LINE_WIDTH_UM / 2),
                _dbu(half),
                _dbu(y + LINE_WIDTH_UM / 2),
            )
        )


def _markers(cell, layer) -> None:
    for x, y in MARKERS_UM:
        cell.shapes(layer).insert(
            kdb.Box(
                _dbu(x - MARKER_HALF_UM),
                _dbu(y - MARKER_HALF_UM),
                _dbu(x + MARKER_HALF_UM),
                _dbu(y + MARKER_HALF_UM),
            )
        )


def _field_blocks(cell, layer) -> None:
    origin = -FIELD_BLOCK_EDGE * FIELD_BLOCK_PITCH_UM / 2
    for row in range(FIELD_BLOCK_EDGE):
        for column in range(FIELD_BLOCK_EDGE):
            left = origin + column * FIELD_BLOCK_PITCH_UM
            bottom = origin + row * FIELD_BLOCK_PITCH_UM
            cell.shapes(layer).insert(
                kdb.Box(
                    _dbu(left),
                    _dbu(bottom),
                    _dbu(left + FIELD_BLOCK_PITCH_UM),
                    _dbu(bottom + FIELD_BLOCK_PITCH_UM),
                )
            )


def build(path: Path, *, field_blocks: bool) -> None:
    layout = kdb.Layout()
    layout.dbu = DBU
    cell = layout.create_cell("TOP")

    drawn = []
    for spec, extent_um, count in PATTERNS:
        _lines(cell, layout.layer(*spec), extent_um, count)
        drawn.append((f"layer {spec[0]}/{spec[1]}", spec))
    _markers(cell, layout.layer(*MARKER_LAYER))
    drawn.append(("markers", MARKER_LAYER))
    if field_blocks:
        _field_blocks(cell, layout.layer(*FIELD_BLOCK_LAYER))
        drawn.append(("blocks", FIELD_BLOCK_LAYER))
    layout.write(str(path))

    # Reported per layer and never over the whole cell, for the reason
    # make-booking-gds.py states: the cell's own box spans the markers, which sit
    # outside the pattern square on purpose, so a figure taken over every layer
    # calls a 16.4 mm layer 19.1 mm wide.
    for name, (number, datatype) in drawn:
        index = layout.find_layer(number, datatype)
        box = cell.bbox_per_layer(index)
        area_um2 = kdb.Region(cell.begin_shapes_rec(index)).area() * DBU**2
        print(
            f"{path.name:22} {name:12}"
            f" extent {box.width() * DBU / 1000:7.3f} x {box.height() * DBU / 1000:7.3f} mm"
            f"  area {area_um2:12.1f} um^2  = {area_um2 / 1e6:8.3f} mm^2"
        )


def main(outdir: str) -> int:
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    # Three pattern layers and the markers, which is the file every assertion
    # about choosing and pricing layers is read off.
    build(out / "three-layers.gds", field_blocks=False)
    # The same file merged with the template, which is what a designer following
    # the design rules actually uploads.
    build(out / "three-layers-merged.gds", field_blocks=True)
    return 0


def require_outdir() -> str:
    """The output directory, which this script never defaults.

    IT USED TO DEFAULT TO THE WORKING DIRECTORY, and its sibling
    make-booking-gds.py was disarmed for that on the evening two agents ran it
    from the repository root and dropped six binary .gds files into a public
    repo, where `git add -A` picks them up. This one was left armed and a
    verification run found it. Same hazard, same repo, so the same refusal.
    """
    if len(sys.argv) < 2:
        print(__doc__, file=sys.stderr)
        sys.exit("an output directory is required; this script never writes to the working directory")
    return sys.argv[1]


if __name__ == "__main__":
    sys.exit(main(require_outdir()))
