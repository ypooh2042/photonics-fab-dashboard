"""What `_polygon_path_d` writes has to describe the polygon it was given.

The encoding went from absolute `M x,y L x,y` to relative `M x,y l dx,dy` on
2026-12-16, measured at 1.69x fewer bytes on the owner's own layout and 1.70x on
an unrelated one. Relative deltas buy that by spending exactness: a delta is
rounded, and a cursor that tracks the unrounded position accumulates every one
of those roundings along the path. These tests are the guard on that, because a
drift of a few hundredths of a micron is invisible in a screenshot and wrong in
a layout a designer measures against.
"""

import re

import klayout.db as kdb

from app.gds import _polygon_path_d

_DBU = 0.001
# Half of the 0.01 um the format quantises to, which is the best any rounding can
# do, plus a float epsilon: a coordinate landing exactly on a half-quantum
# boundary, as 349.685 does, is off by 0.005 whichever way it goes.
_TOLERANCE_UM = 0.005 + 1e-9


def _walk(d: str) -> list[list[tuple[float, float]]]:
    """The absolute points an SVG renderer would land on, subpath by subpath."""
    rings: list[list[tuple[float, float]]] = []
    for chunk in d.split("M")[1:]:
        body = chunk.replace("z", "").replace("Z", "")
        head, _, tail = body.partition("l")
        x, y = (float(v) for v in head.strip().split(","))
        ring = [(x, y)]
        for pair in re.findall(r"-?[\d.]+,-?[\d.]+", tail):
            dx, dy = (float(v) for v in pair.split(","))
            x, y = x + dx, y + dy
            ring.append((x, y))
        rings.append(ring)
    return rings


def _expected(points) -> list[tuple[float, float]]:
    return [(p.x * _DBU, -(p.y * _DBU)) for p in points]


def _assert_rings_match(d: str, expected: list[tuple[float, float]]) -> None:
    walked = _walk(d)
    assert len(walked) == 1, f"one subpath expected, got {len(walked)}"
    assert len(walked[0]) == len(expected), (
        f"{len(expected)} points expected, got {len(walked[0])}"
    )
    for i, ((gx, gy), (ex, ey)) in enumerate(zip(walked[0], expected)):
        assert abs(gx - ex) <= _TOLERANCE_UM, f"point {i} x drifted {gx - ex:.4f} um"
        assert abs(gy - ey) <= _TOLERANCE_UM, f"point {i} y drifted {gy - ey:.4f} um"


def test_a_box_lands_on_its_own_corners():
    box = kdb.Polygon(kdb.Box(0, 0, 3000, 2000))
    _assert_rings_match(_polygon_path_d(box, _DBU), _expected(box.each_point_hull()))


def test_the_y_axis_is_flipped():
    box = kdb.Polygon(kdb.Box(1000, 5000, 2000, 7000))
    ys = [y for _, y in _walk(_polygon_path_d(box, _DBU))[0]]
    assert max(ys) <= 0, f"GDS is Y-up and SVG is Y-down, so every y should be <= 0: {ys}"


def test_a_hole_is_its_own_subpath():
    ring = kdb.Polygon(kdb.Box(0, 0, 10000, 10000))
    ring.insert_hole(kdb.Box(3000, 3000, 7000, 7000))
    walked = _walk(_polygon_path_d(ring, _DBU))
    assert len(walked) == 2, f"hull plus one hole expected, got {len(walked)} subpaths"


def test_a_long_path_does_not_drift():
    """The one failure mode relative deltas introduce, and the reason the cursor
    tracks the rounded position. A sawtooth puts a rounding on every single step,
    so an implementation that subtracts unrounded positions walks away from the
    truth instead of oscillating around it.

    Bounded error is not the same claim as no drift, and only the second one is
    about this design. So this compares the error near the end of the path
    against the error near the start: under drift the tail is worse, and under a
    rounded cursor the two are the same however long the path.
    """
    points = [kdb.Point(i * 7, (i % 2) * 3 + i) for i in range(50_000)]
    polygon = kdb.Polygon(points)
    expected = _expected(polygon.each_point_hull())
    walked = _walk(_polygon_path_d(polygon, _DBU))[0]
    assert len(walked) > 1000, f"the hull collapsed to {len(walked)} points"

    def worst(lo: int, hi: int) -> float:
        return max(
            max(abs(gx - ex), abs(gy - ey))
            for (gx, gy), (ex, ey) in zip(walked[lo:hi], expected[lo:hi])
        )

    head, tail = worst(0, 500), worst(len(walked) - 500, len(walked))
    assert tail <= _TOLERANCE_UM, f"tail is off by {tail:.4f} um"
    assert tail <= head + 1e-9, f"error grew from {head:.4f} um to {tail:.4f} um along the path"


def test_a_degenerate_ring_is_still_valid_svg():
    single = kdb.Polygon([kdb.Point(1234, 5678)])
    d = _polygon_path_d(single, _DBU)
    assert "l z" not in d and not d.rstrip().endswith("l"), f"lineto with no argument: {d!r}"
