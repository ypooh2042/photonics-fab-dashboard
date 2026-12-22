"""Area of a union, by either path.

`_area_and_union` answers the same question two ways. A layer that will be
drawn needs the union's geometry anyway, so it merges flat and hands the union
back; a layer nobody draws gets its area off tiles and no union is built. The
tiled path only earns its place if it is the same number rather than a faster
approximation. Every fixture here is built from whole-micrometre rectangles
whose union is known by construction, and every case runs both ways.
"""

import klayout.db as kdb
import pytest

from app.gds import _area_and_union

_DBU = 0.001
_TILE_UM = 500.0

_BOTH_PATHS = pytest.mark.parametrize("draws_svg", [False, True], ids=["tiled", "flat"])


def _region(boxes: list[tuple[float, float, float, float]]) -> "kdb.Region":
    region = kdb.Region()
    for xmin, ymin, xmax, ymax in boxes:
        region.insert(
            kdb.Box(
                round(xmin / _DBU), round(ymin / _DBU), round(xmax / _DBU), round(ymax / _DBU)
            )
        )
    return region


def _area(boxes, draws_svg) -> float:
    return _area_and_union(_region(boxes), _DBU, draws_svg)[0]


@_BOTH_PATHS
def test_disjoint_rectangles_sum(draws_svg):
    boxes = [(0, 0, 100, 100), (200, 0, 300, 100)]
    assert _area(boxes, draws_svg) == pytest.approx(20_000.0)


@_BOTH_PATHS
def test_overlap_is_counted_once(draws_svg):
    """The sum of these two is 20,000. Their union is not."""
    boxes = [(0, 0, 100, 100), (50, 0, 150, 100)]
    assert _area(boxes, draws_svg) == pytest.approx(15_000.0)


@_BOTH_PATHS
def test_shape_wider_than_a_tile_is_not_counted_per_tile(draws_svg):
    """One rectangle spanning three 500um tiles. Tiling without clipping each
    tile's input would report this once per tile it touches."""
    span = _TILE_UM * 2.4
    boxes = [(0, 0, span, 100)]
    assert _area(boxes, draws_svg) == pytest.approx(span * 100)


@_BOTH_PATHS
def test_overlap_across_a_tile_boundary(draws_svg):
    """The overlap itself straddles a tile edge, so a tile that resolved its
    own union independently would still have to agree at the seam."""
    boxes = [(0, 0, 600, 100), (550, 0, 1200, 100)]
    assert _area(boxes, draws_svg) == pytest.approx(120_000.0)


@_BOTH_PATHS
def test_empty_region_has_no_area(draws_svg):
    assert _area([], draws_svg) == pytest.approx(0.0)


def test_tiling_agrees_with_flat_on_a_shape_the_grid_cannot_cut_exactly():
    """A clip at a tile edge snaps to the database grid, so a curve crossing one
    is where tiled and flat part company. They must still agree closely."""
    region = kdb.Region()
    for centre in (400, 900, 1400):
        region.insert(
            kdb.Polygon.ellipse(
                kdb.Box(
                    round((centre - 300) / _DBU),
                    round((centre - 300) / _DBU),
                    round((centre + 300) / _DBU),
                    round((centre + 300) / _DBU),
                ),
                256,
            )
        )

    flat, _ = _area_and_union(region, _DBU, True)
    tiled, _ = _area_and_union(region, _DBU, False)

    assert flat > 0
    assert abs(tiled - flat) / flat < 1e-4


@_BOTH_PATHS
def test_only_the_drawn_path_hands_back_a_union(draws_svg):
    """The caller draws its SVG off the union this returns and merges its own
    when there is none, so handing one back on the tiled path would materialise
    exactly the union tiling exists to avoid."""
    _, union = _area_and_union(_region([(0, 0, 100, 100)]), _DBU, draws_svg)
    assert (union is not None) == draws_svg
