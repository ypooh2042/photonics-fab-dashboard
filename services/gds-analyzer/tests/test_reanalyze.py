"""Analysing a layout again after one layer changed, reusing the rest.

정렬 마크 추가 changes the marker layer and nothing else, and analysing the
marked file from scratch re-pays the union of every other layer. So the
analyzer takes the source's own answer as a base and reuses each unchanged
layer's area and drawing. The contract is that the result is the answer a
full analysis of the same file gives, to the byte; every case here checks
exactly that, over fixtures built so the file's own layer order moves when it
is rewritten.
"""

import asyncio
import io
import json
import tempfile
from pathlib import Path

import klayout.db as kdb
import pytest
from fastapi import HTTPException
from starlette.datastructures import UploadFile

from app import gds
from app.gds import add_polygons_to_layer, analyze_layers_and_svg, reanalyze_layers
from app.main import AnalyzeResponse, reanalyze

_MARK_KEYS = ["99:0"]
_MARKS = [
    [(-2.5, -150.0), (-2.5, 150.0), (2.5, 150.0), (2.5, -150.0)],
    [(397.5, -150.0), (397.5, 150.0), (402.5, 150.0), (402.5, -150.0)],
    [(-150.0, -2.5), (-150.0, 2.5), (150.0, 2.5), (150.0, -2.5)],
]


def _write(layout: "kdb.Layout", directory: str, name: str) -> str:
    path = f"{directory}/{name}"
    layout.write(path)
    return path


def _slanted(x: float, y: float, length: float, angle_step: int) -> "kdb.DPolygon":
    """A thin bar at an arbitrary angle, so the union is real work."""
    dx, dy = length, length * 0.37 * angle_step
    return kdb.DPolygon([kdb.DPoint(x, y), kdb.DPoint(x + dx, y + dy), kdb.DPoint(x + dx, y + dy + 0.4), kdb.DPoint(x, y + 0.4)])


def _source(directory: str, order: list[tuple[int, int]], cells: int, old_marks: bool) -> str:
    """Layers created in `order`, with sub-cells drawing the later ones, which is
    the shape that makes klayout write the layers back in a different order."""
    layout = kdb.Layout()
    layout.dbu = 0.001
    indexes = [layout.layer(layer, datatype) for layer, datatype in order]
    top = layout.create_cell("TOP")
    for n, index in enumerate(indexes):
        for k in range(6):
            top.shapes(index).insert(_slanted(n * 50.0, k * 3.0, 1230.0 + n, n + 1))
    for c in range(cells):
        sub = layout.create_cell(f"SUB{c}")
        for index in indexes[::-1][: 1 + c]:
            sub.shapes(index).insert(kdb.DBox(0, 0, 10 * (c + 1), 5))
        top.insert(kdb.CellInstArray(sub.cell_index(), kdb.Trans(kdb.Point(0, -20000 * (c + 1)))))
    if old_marks:
        top.shapes(layout.layer(99, 0)).insert(kdb.DBox(-900, -900, -880, -700))
    return _write(layout, directory, "source.gds")


def _marked(directory: str, source: str, clear: bool) -> str:
    path = f"{directory}/marked.gds"
    with open(path, "wb") as out:
        out.write(add_polygons_to_layer(source, _MARKS, 99, 0, clear))
    return path


def _same(result: dict, expected: dict) -> None:
    """Equal to the byte, except an area read off tiles. The tiles are summed in
    whatever order the threads finish, so a full analysis past the ceiling does
    not repeat its own last bit (measured: 2956.7206 and 2956.7206000000006 from
    one region). The tolerance is far inside the gap between a tiled area and a
    union's, which on these fixtures is several parts per million."""
    assert {k: v for k, v in result.items() if k != "layers"} == {k: v for k, v in expected.items() if k != "layers"}
    assert [{**entry, "area_um2": None} for entry in result["layers"]] == [
        {**entry, "area_um2": None} for entry in expected["layers"]
    ]
    for got, want in zip(result["layers"], expected["layers"]):
        assert got["area_um2"] == pytest.approx(want["area_um2"], rel=1e-12, abs=0)


def _layer_order(path: str) -> list[tuple[int, int]]:
    layout = kdb.Layout()
    layout.read(path)
    return [(layout.get_info(i).layer, layout.get_info(i).datatype) for i in layout.layer_indexes()]


_ORDERS = [
    [(3, 0), (1, 0), (2, 0)],
    [(10, 0), (2, 5), (2, 0), (7, 0)],
    [(1, 0), (100, 0), (4, 0)],
]


@pytest.mark.parametrize("order", _ORDERS)
@pytest.mark.parametrize("cells", [0, 3])
@pytest.mark.parametrize(("old_marks", "clear"), [(False, True), (True, True), (True, False)])
def test_matches_a_full_analysis_of_the_marked_file(order, cells, old_marks, clear):
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, order, cells, old_marks)
        base = analyze_layers_and_svg(source)
        marked = _marked(directory, source, clear)

        assert reanalyze_layers(marked, _MARK_KEYS, base["layers"], base["svg"]) == analyze_layers_and_svg(marked)


def test_the_fixture_does_move_the_layer_order():
    """Without this the colour and group-order half of the contract is untested."""
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[0], 3, False)
        before = [key for key in _layer_order(source) if key != (99, 0)]
        after = [key for key in _layer_order(_marked(directory, source, True)) if key != (99, 0)]
        assert before != after


@pytest.mark.parametrize("cells", [0, 3])
def test_a_source_past_the_ceiling_still_matches(monkeypatch, cells):
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[1], cells, True)
        monkeypatch.setattr(gds, "_SVG_VERTEX_CEILING", 40)
        base = analyze_layers_and_svg(source)
        assert base["svg"] == ""
        marked = _marked(directory, source, True)

        _same(reanalyze_layers(marked, _MARK_KEYS, base["layers"], base["svg"]), analyze_layers_and_svg(marked))


def test_marks_that_cross_the_ceiling_still_match(monkeypatch):
    """The marker layer comes first here, so every layer after it crosses the
    ceiling in the marked file and is measured on tiles rather than reused."""
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, [(99, 0), *_ORDERS[1]], 0, False)
        layout = kdb.Layout()
        layout.read(source)
        vertices = sum(gds._vertex_count(gds._layer_region(layout, i)) for i in layout.layer_indexes())
        monkeypatch.setattr(gds, "_SVG_VERTEX_CEILING", vertices + 4)
        base = analyze_layers_and_svg(source)
        assert base["svg"] != ""
        marked = _marked(directory, source, False)
        assert _layer_order(marked)[0] == (99, 0)
        expected = analyze_layers_and_svg(marked)
        assert expected["svg"] == ""

        _same(reanalyze_layers(marked, _MARK_KEYS, base["layers"], base["svg"]), expected)


def test_an_unchanged_layer_is_taken_from_the_base_and_a_listed_one_is_not():
    """The base is trusted for what did not change, which is the whole saving;
    a listed layer is measured again whatever the base says about it."""
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[0], 0, True)
        base = analyze_layers_and_svg(source)
        doctored = [
            {**entry, "area_um2": entry["area_um2"] + 1000.0}
            for entry in base["layers"]
        ]
        marked = _marked(directory, source, True)

        result = reanalyze_layers(marked, _MARK_KEYS, doctored, base["svg"])

        areas = {(entry["layer"], entry["datatype"]): entry["area_um2"] for entry in result["layers"]}
        truth = {(entry["layer"], entry["datatype"]): entry["area_um2"] for entry in analyze_layers_and_svg(marked)["layers"]}
        assert areas[(3, 0)] == truth[(3, 0)] + 1000.0
        assert areas[(99, 0)] == truth[(99, 0)]



def _call(marked: str, base: dict, base_layers: str | None = None):
    return asyncio.run(
        reanalyze(
            file=UploadFile(io.BytesIO(Path(marked).read_bytes()), filename="marked.gds"),
            base_svg=UploadFile(io.BytesIO(base["svg"].encode("utf-8")), filename="base.svg"),
            changed=_MARK_KEYS,
            base_layers=json.dumps(base["layers"]) if base_layers is None else base_layers,
        )
    )


def test_the_endpoint_answers_what_analyze_answers():
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[1], 3, True)
        base = analyze_layers_and_svg(source)
        marked = _marked(directory, source, False)

        assert _call(marked, base) == analyze_layers_and_svg(marked)


def test_the_endpoint_refuses_a_base_it_cannot_read_as_a_400():
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[0], 0, False)
        base = analyze_layers_and_svg(source)

        with pytest.raises(HTTPException) as refused:
            _call(source, base, base_layers='[{"layer": 1}]')

        assert refused.value.status_code == 400


def test_the_marks_are_read_off_the_marked_file_and_not_the_base():
    """The base's old mark is cleared and the three new bars sit within 250 µm
    of each other, so they read as one mark at the centre of their box."""
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[0], 0, True)
        base = analyze_layers_and_svg(source)
        assert base["align_marks"] == [{"x_um": -890.0, "y_um": -800.0}]
        marked = _marked(directory, source, True)

        result = reanalyze_layers(marked, _MARK_KEYS, base["layers"], base["svg"])

        assert result["align_marks"] == [{"x_um": 126.25, "y_um": 0.0}]


def test_the_response_model_carries_the_marks():
    """FastAPI serialises the answer through `response_model`, which drops a
    key the model does not declare."""
    with tempfile.TemporaryDirectory() as directory:
        source = _source(directory, _ORDERS[0], 0, True)
        answer = analyze_layers_and_svg(_marked(directory, source, False))

        sent = AnalyzeResponse.model_validate(answer).model_dump()

        assert sent["align_marks"] == answer["align_marks"]
        assert len(sent["align_marks"]) == 2
