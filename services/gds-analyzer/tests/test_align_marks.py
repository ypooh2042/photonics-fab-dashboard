"""Where a layout's alignment marks are, read off layer 99.

파일 정보 shows the centres so a designer booking an aligned exposure can copy
them into the step instead of opening KLayout. A mark is a cross with a grid of
brackets around it, hundreds of polygons with gaps between them, so the reading
grows every shape on layer 99 by 250 µm, merges, and takes each merged piece as
one mark at the centre of its box.

The marks here are the site's own: `_lab_mark` draws what
apps/web/lib/beta/align-marks.ts's `markTemplate` draws, and the file is
written by `add_polygons_to_layer`, which is what 정렬 마크 추가 sends them
through. Nothing here reads a real layout; this repository is public.
"""

import tempfile

import klayout.db as kdb
import pytest

from app.gds import add_polygons_to_layer, analyze_layers_and_svg

_BRACKET_OUTER = 20.0
_BRACKET_LINE = 5.0
_BRACKET_PITCH = 100.0
_BRACKET_KEEP_OUT = 200.0


def _cross(size: float, width: float) -> list[tuple[float, float]]:
    h, a = size / 2, width / 2
    return [(-a, -h), (-a, -a), (-h, -a), (-h, a), (-a, a), (-a, h), (a, h), (a, a), (h, a), (h, -a), (a, -a), (a, -h)]


def _bracket(x: float, y: float) -> list[tuple[float, float]]:
    sx = 1 if x > 0 else -1
    sy = 1 if y > 0 else -1
    half = _BRACKET_OUTER / 2
    cx, cy = x - half * sx, y - half * sy
    fx, fy = x + half * sx, y + half * sy
    ix, iy = cx + _BRACKET_LINE * sx, cy + _BRACKET_LINE * sy
    return [(cx, cy), (cx, fy), (ix, fy), (ix, iy), (fx, iy), (fx, cy)]


def _lab_mark(cx: float, cy: float, size: float = 3000.0, width: float = 5.0, brackets: bool = True):
    """align-marks.ts's `markTemplate` moved to (cx, cy)."""
    polygons = [_cross(size, width)]
    if brackets:
        offsets = []
        at = width / 2 + _BRACKET_KEEP_OUT + _BRACKET_OUTER / 2
        while at + _BRACKET_OUTER / 2 <= size / 2:
            offsets.append(at)
            at += _BRACKET_PITCH
        for x in offsets:
            for y in offsets:
                polygons += [_bracket(x, y), _bracket(-x, y), _bracket(-x, -y), _bracket(x, -y)]
    return [[(x + cx, y + cy) for x, y in polygon] for polygon in polygons]


_CORNERS = {"P": (-9000.0, 6000.0), "Q": (9000.0, 6000.0), "R": (-9000.0, -6000.0), "S": (9000.0, -6000.0)}


def _pattern(directory: str) -> str:
    layout = kdb.Layout()
    layout.dbu = 0.001
    top = layout.create_cell("TOP")
    top.shapes(layout.layer(1, 0)).insert(kdb.DBox(-2000, -1000, 2000, 1000))
    top.shapes(layout.layer(100, 0)).insert(kdb.DBox(-10000, -10000, 10000, 10000))
    path = f"{directory}/pattern.gds"
    layout.write(path)
    return path


def _marks_of(polygons, datatype: int = 0) -> list[dict]:
    with tempfile.TemporaryDirectory() as directory:
        source = _pattern(directory)
        marked = f"{directory}/marked.gds"
        with open(marked, "wb") as out:
            out.write(add_polygons_to_layer(source, polygons, 99, datatype, True))
        return analyze_layers_and_svg(marked)["align_marks"]


def test_the_fixture_is_the_sites_own_mark():
    """677 polygons a mark at 3000 / 5 with brackets, which is 2708 for four:
    the count the lab's old template carries on 99/0."""
    assert len(_lab_mark(0, 0)) == 677


@pytest.mark.parametrize("brackets", [True, False])
@pytest.mark.parametrize(
    "letters",
    [("P", "Q"), ("R", "S"), ("P", "Q", "R"), ("Q", "R", "S"), ("P", "Q", "R", "S")],
)
def test_each_mark_reads_back_at_its_centre(letters, brackets):
    polygons = [p for letter in letters for p in _lab_mark(*_CORNERS[letter], brackets=brackets)]

    found = _marks_of(polygons)

    expected = sorted((_CORNERS[letter] for letter in letters), key=lambda c: (-c[1], c[0]))
    assert found == [{"x_um": x, "y_um": y} for x, y in expected]


def test_the_order_is_top_row_first_then_left_to_right():
    polygons = [p for letter in "SRQP" for p in _lab_mark(*_CORNERS[letter])]

    assert [(m["x_um"], m["y_um"]) for m in _marks_of(polygons)] == [
        _CORNERS["P"],
        _CORNERS["Q"],
        _CORNERS["R"],
        _CORNERS["S"],
    ]


def test_a_centre_between_micrometres_keeps_its_fraction():
    assert _marks_of(_lab_mark(-1234.5, 987.25, size=1000)) == [{"x_um": -1234.5, "y_um": 987.25}]


def test_two_marks_closer_than_250_um_read_as_one():
    """Arm tips 400 µm apart: each grows 250 µm, so the two pieces touch and
    merge. A mark is told apart from its neighbour by the gap, and a gap this
    narrow is the one a mark's own brackets leave."""
    polygons = _lab_mark(0, 0, size=1000, brackets=False) + _lab_mark(1400, 0, size=1000, brackets=False)

    assert _marks_of(polygons) == [{"x_um": 700.0, "y_um": 0.0}]


def test_two_marks_far_enough_apart_read_as_two():
    polygons = _lab_mark(0, 0, size=1000, brackets=False) + _lab_mark(1600, 0, size=1000, brackets=False)

    assert _marks_of(polygons) == [{"x_um": 0.0, "y_um": 0.0}, {"x_um": 1600.0, "y_um": 0.0}]


def test_no_layer_99_is_no_marks():
    with tempfile.TemporaryDirectory() as directory:
        assert analyze_layers_and_svg(_pattern(directory))["align_marks"] == []


def test_layer_99_on_another_datatype_still_counts():
    assert _marks_of(_lab_mark(*_CORNERS["Q"]), datatype=5) == [{"x_um": 9000.0, "y_um": 6000.0}]


def test_every_datatype_of_99_reads_as_one_region():
    """Half a mark on 99/0 and the other half on 99/1 is one mark, not two."""
    mark = _lab_mark(*_CORNERS["P"], brackets=False)[0]
    left = [(x, y) for x, y in mark]
    with tempfile.TemporaryDirectory() as directory:
        layout = kdb.Layout()
        layout.dbu = 0.001
        top = layout.create_cell("TOP")
        top.shapes(layout.layer(99, 0)).insert(kdb.DPolygon([kdb.DPoint(x, y) for x, y in left]))
        top.shapes(layout.layer(99, 1)).insert(kdb.DBox(-9000 + 600, 6000 - 2.5, -9000 + 1500, 6000 + 2.5))
        path = f"{directory}/split.gds"
        layout.write(path)

        assert analyze_layers_and_svg(path)["align_marks"] == [{"x_um": -9000.0, "y_um": 6000.0}]


_TYPED = [(-8765.432, 6123.789), (8765.432, 6123.789), (-8765.432, -6123.789), (9234.567, -5876.211)]


def _typed_marks(centres, size, width, brackets):
    return [p for cx, cy in centres for p in _lab_mark(cx, cy, size=size, width=width, brackets=brackets)]


@pytest.mark.parametrize("size", [1000.0, 3000.0, 10000.0])
@pytest.mark.parametrize("width", [5.0, 50.0])
@pytest.mark.parametrize("brackets", [True, False])
@pytest.mark.parametrize("count", [2, 3, 4])
def test_marks_the_site_drew_read_back_at_the_centres_typed(size, width, brackets, count):
    """정렬 마크 추가's own marks come back where the designer typed them, to
    the nanometre, which is why the site keeps no copy of what was typed."""
    typed = _TYPED[:count]

    found = _marks_of(_typed_marks(typed, size, width, brackets))

    assert found == [{"x_um": x, "y_um": y} for x, y in sorted(typed, key=lambda c: (-c[1], c[0]))]


def test_an_old_mark_kept_beside_new_ones_is_read_too():
    """With the old marks kept, layer 99 holds all of them, and every one is a
    mark in the file a machine would see."""
    with tempfile.TemporaryDirectory() as directory:
        source = _pattern(directory)
        first = f"{directory}/first.gds"
        with open(first, "wb") as out:
            out.write(add_polygons_to_layer(source, _lab_mark(0.0, 9000.0, size=1000), 99, 0, True))
        marked = f"{directory}/marked.gds"
        typed = _typed_marks(_TYPED[:2], 3000.0, 5.0, True)
        with open(marked, "wb") as out:
            out.write(add_polygons_to_layer(first, typed, 99, 0, False))

        assert analyze_layers_and_svg(marked)["align_marks"] == [
            {"x_um": 0.0, "y_um": 9000.0},
            {"x_um": -8765.432, "y_um": 6123.789},
            {"x_um": 8765.432, "y_um": 6123.789},
        ]
