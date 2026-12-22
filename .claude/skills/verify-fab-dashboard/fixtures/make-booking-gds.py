"""Build the GDS fixtures the booking recipe uploads.

Run it with the analyzer's own interpreter, which is the one that has klayout:

    services/gds-analyzer/venv/bin/python \
      .claude/skills/verify-fab-dashboard/fixtures/make-booking-gds.py <outdir>

Every figure here is invented for this file. Nothing is taken from the lab's own
uploads, because this repository is public and a fixture is a published number.

One file per rule of kanc_ebeam_v1 plus one that satisfies all of them, so the
booking preflight can be driven to each refusal in turn through the real page.
The pattern is drawn as thin lines rather than a filled square on purpose: a
real layout on this surface writes a small fraction of its own area, and a
filled square would price an exposure in hours and hide the one defect this
unit exists to prevent.
"""

import sys
from pathlib import Path

import klayout.db as kdb

DBU = 0.001  # micrometres per database unit
PATTERN_LAYER = (1, 0)
MARKER_LAYER = (99, 0)

#: The four positions kanc_ebeam_v1 states, in micrometres. Outside the 15 mm
#: pattern square and inside the 22 mm chip, which is the whole point of them.
MARKERS_UM = [(-9000, 6000), (-9000, -6000), (9000, -6000), (9000, 6000)]
MARKER_HALF_UM = 1500

#: 200 lines half a micrometre wide. Area comes out at 1.48e6 um^2, which prices
#: to a reservation in the low tens of minutes at a sane dose and current.
LINE_COUNT = 200
LINE_WIDTH_UM = 0.5
PATTERN_EXTENT_UM = 14800


def _um(value: float) -> int:
    return round(value / DBU)


def _lines(cell, layer, extent_um: float, centre_x_um: float = 0.0) -> None:
    """Horizontal lines filling a square of `extent_um`, centred on the origin."""
    half = extent_um / 2
    # Spread so the outermost line's own edge lands on the square's edge rather
    # than half a linewidth past it, which would make the measured extent
    # exceed the figure this file names.
    first = -half + LINE_WIDTH_UM / 2
    step = (extent_um - LINE_WIDTH_UM) / (LINE_COUNT - 1)
    for index in range(LINE_COUNT):
        y = first + index * step
        cell.shapes(layer).insert(
            kdb.Box(
                _um(centre_x_um - half),
                _um(y - LINE_WIDTH_UM / 2),
                _um(centre_x_um + half),
                _um(y + LINE_WIDTH_UM / 2),
            )
        )


def _markers(cell, layer, positions_um) -> None:
    for x, y in positions_um:
        cell.shapes(layer).insert(
            kdb.Box(
                _um(x - MARKER_HALF_UM),
                _um(y - MARKER_HALF_UM),
                _um(x + MARKER_HALF_UM),
                _um(y + MARKER_HALF_UM),
            )
        )


def build(path: Path, *, extent_um=PATTERN_EXTENT_UM, centre_x_um=0.0, markers=MARKERS_UM) -> None:
    layout = kdb.Layout()
    layout.dbu = DBU
    cell = layout.create_cell("TOP")
    pattern = layout.layer(*PATTERN_LAYER)
    _lines(cell, pattern, extent_um, centre_x_um)
    if markers:
        _markers(cell, layout.layer(*MARKER_LAYER), markers)
    layout.write(str(path))

    # Reported per layer and never over the whole cell. The cell's own box spans
    # the markers, which sit outside the pattern square on purpose, so a figure
    # taken over every layer says a 16.4 mm pattern is 19.1 mm wide and says a
    # pattern shifted 2 mm is centred, because the symmetric markers dominate
    # it. That is the same mistake lib/beta/slot-fit.ts unions the pattern
    # layers to avoid, and printing it the wrong way here would hide it.
    for name, (number, datatype) in (("pattern", PATTERN_LAYER), ("markers", MARKER_LAYER)):
        index = layout.find_layer(number, datatype)
        if index is None:
            print(f"{path.name:24} {name:8} absent")
            continue
        box = cell.bbox_per_layer(index)
        area_um2 = kdb.Region(cell.begin_shapes_rec(index)).area() * DBU**2
        print(
            f"{path.name:24} {name:8}"
            f" extent {box.width() * DBU / 1000:7.3f} x {box.height() * DBU / 1000:7.3f} mm"
            f"  centre ({(box.left + box.right) / 2 * DBU / 1000:+8.3f},"
            f" {(box.bottom + box.top) / 2 * DBU / 1000:+8.3f}) mm"
            f"  area {area_um2:12.1f} um^2"
        )


def main(outdir: str) -> int:
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)

    # Satisfies every rule.
    build(out / "fits.gds")

    # One file per rule it breaks.
    build(out / "too-wide.gds", extent_um=16_400)
    build(out / "off-centre.gds", extent_um=10_000, centre_x_um=2_000)
    build(out / "no-markers.gds", markers=[])
    # THE TRAP: markers moved inside the pattern square, which is where a
    # designer who had not read the note would put them.
    build(
        out / "markers-inside.gds",
        markers=[(-6000, 4000), (-6000, -4000), (6000, -4000), (6000, 4000)],
    )

    # Breaks every rule at once, for the flow that is never booked and is
    # therefore bound by none of them.
    build(out / "breaks-everything.gds", extent_um=40_000, centre_x_um=9_000, markers=[])
    return 0


if __name__ == "__main__":
    # THE OUTPUT DIRECTORY IS REQUIRED, AND IT USED TO DEFAULT TO THE WORKING
    # DIRECTORY. Run without an argument from the repository root, this wrote
    # six binary .gds files straight into a public repository, where `git add -A`
    # picks them up. Two agents hit it in one evening and one of them nearly
    # committed them. A default that is harmless in a scratch directory and
    # harmful in the one place this script is most likely to be run from is not
    # a default worth having, so it refuses instead.
    if len(sys.argv) < 2:
        print(__doc__, file=sys.stderr)
        sys.exit("an output directory is required; this script never writes to the working directory")
    sys.exit(main(sys.argv[1]))
