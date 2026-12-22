"""Merging given polygons into a layout's own file.

정렬 마크 추가 draws a designer's alignment marks into their layout. The web half
owns what a mark is and sends its polygons; this half reads the file, puts the
polygons on the marker layer, optionally clears that layer first, and writes
the file back with everything else as it was. So every case reads the output
the way klayout reads it and compares regions, layer by layer, against what
went in: the polygons on the marker layer and the source on every other one.

Fixtures are built in memory and written to throwaway files, so the expected
answer is known by construction.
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

from app.gds import add_polygons_to_layer, parse_polygons
from app.main import add_polygons

_DBU = 0.001
_MARK = (99, 0)

# One cross arm and one bracket of the lab's own mark, in micrometres.
_ARM = [(-2.5, -1500.0), (-2.5, 1500.0), (2.5, 1500.0), (2.5, -1500.0)]
_BRACKET = [(202.5, 202.5), (202.5, 222.5), (207.5, 222.5), (207.5, 207.5), (222.5, 207.5), (222.5, 202.5)]


def _um(value: float, dbu: float = _DBU) -> int:
    return round(value / dbu)


def _box(xmin, ymin, xmax, ymax, dbu=_DBU) -> "kdb.Box":
    return kdb.Box(_um(xmin, dbu), _um(ymin, dbu), _um(xmax, dbu), _um(ymax, dbu))


def _write(layout: "kdb.Layout", suffix: str = ".gds") -> str:
    tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    tmp.close()
    layout.write(tmp.name)
    return tmp.name


def _read(data: bytes, suffix: str = ".gds") -> "kdb.Layout":
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(data)
        tmp.flush()
        layout = kdb.Layout()
        layout.read(tmp.name)
        return layout


def _region(layout: "kdb.Layout", layer: int, datatype: int) -> "kdb.Region":
    index = layout.find_layer(layer, datatype)
    region = kdb.Region()
    if index is None:
        return region
    for top in layout.top_cells():
        region += kdb.Region(top.begin_shapes_rec(index))
    return region


def _polygon_region(polygons, dbu=_DBU) -> "kdb.Region":
    region = kdb.Region()
    for points in polygons:
        region.insert(kdb.DPolygon([kdb.DPoint(x, y) for x, y in points]).to_itype(dbu))
    return region


def _layers(layout: "kdb.Layout") -> set[tuple[int, int]]:
    return {(layout.get_info(i).layer, layout.get_info(i).datatype) for i in layout.layer_indexes()}


def _designed() -> "kdb.Layout":
    """A pattern on 1/0 inside a referenced cell, a second layer at the top,
    and the lab's old marker shapes on 99/0 in both places."""
    layout = kdb.Layout()
    layout.dbu = _DBU
    top = layout.create_cell("CHIP")
    ring = layout.create_cell("RING")
    pattern = layout.layer(1, 0)
    oxide = layout.layer(2, 0)
    marker = layout.layer(*_MARK)
    ring.shapes(pattern).insert(_box(0, 0, 50, 5))
    ring.shapes(marker).insert(_box(-500, -500, -480, -480))
    top.insert(kdb.CellInstArray(ring.cell_index(), kdb.Trans(kdb.Vector(_um(1000), 0))))
    top.insert(kdb.CellInstArray(ring.cell_index(), kdb.Trans(kdb.Vector(_um(-1000), 0))))
    top.shapes(oxide).insert(_box(-2000, -2000, 2000, 2000))
    top.shapes(marker).insert(_box(-9000, 6000, -8990, 6010))
    return layout


def test_the_polygons_land_on_the_marker_layer_exactly():
    source = _write(_designed())

    out = _read(add_polygons_to_layer(source, [_ARM, _BRACKET], *_MARK, clear_existing=True))

    assert (_region(out, *_MARK) ^ _polygon_region([_ARM, _BRACKET])).is_empty()
    assert _region(out, *_MARK).count() == 2


def test_clearing_takes_the_old_marker_shapes_out_of_every_cell():
    source = _write(_designed())

    out = _read(add_polygons_to_layer(source, [_BRACKET], *_MARK, clear_existing=True))

    for cell in out.each_cell():
        index = out.find_layer(*_MARK)
        assert cell.name == "CHIP" or cell.shapes(index).is_empty()
    assert (_region(out, *_MARK) ^ _polygon_region([_BRACKET])).is_empty()


def test_keeping_leaves_the_old_marker_shapes_beside_the_new_ones():
    designed = _designed()
    source = _write(designed)

    out = _read(add_polygons_to_layer(source, [_BRACKET], *_MARK, clear_existing=False))

    expected = _region(designed, *_MARK) + _polygon_region([_BRACKET])
    assert (_region(out, *_MARK) ^ expected).is_empty()


def test_every_other_layer_and_the_hierarchy_come_through_unchanged():
    designed = _designed()
    source = _write(designed)

    out = _read(add_polygons_to_layer(source, [_ARM], *_MARK, clear_existing=True))

    assert _layers(out) == _layers(designed)
    for layer, datatype in _layers(designed) - {_MARK}:
        assert (_region(out, layer, datatype) ^ _region(designed, layer, datatype)).is_empty()
    assert sorted(cell.name for cell in out.each_cell()) == ["CHIP", "RING"]
    assert [top.name for top in out.top_cells()] == ["CHIP"]
    assert out.cell("CHIP").child_instances() == 2
    assert out.dbu == pytest.approx(_DBU)


def test_a_layout_without_the_marker_layer_gains_it():
    layout = kdb.Layout()
    layout.dbu = _DBU
    layout.create_cell("TOP").shapes(layout.layer(1, 0)).insert(_box(0, 0, 10, 10))

    out = _read(add_polygons_to_layer(_write(layout), [_BRACKET], *_MARK, clear_existing=True))

    assert (_region(out, *_MARK) ^ _polygon_region([_BRACKET])).is_empty()


def test_each_top_cell_of_a_file_with_several_gets_the_marks():
    layout = kdb.Layout()
    layout.dbu = _DBU
    for name in ("A", "B"):
        layout.create_cell(name).shapes(layout.layer(1, 0)).insert(_box(0, 0, 10, 10))

    out = _read(add_polygons_to_layer(_write(layout), [_BRACKET], *_MARK, clear_existing=True))

    index = out.find_layer(*_MARK)
    assert sorted(top.name for top in out.top_cells()) == ["A", "B"]
    for top in out.top_cells():
        assert (kdb.Region(top.shapes(index)) ^ _polygon_region([_BRACKET])).is_empty()


def test_a_coarser_database_unit_keeps_the_half_micrometres():
    layout = kdb.Layout()
    layout.dbu = 0.005
    layout.create_cell("TOP").shapes(layout.layer(1, 0)).insert(_box(0, 0, 10, 10, 0.005))

    out = _read(add_polygons_to_layer(_write(layout), [_BRACKET], *_MARK, clear_existing=True))

    assert out.dbu == pytest.approx(0.005)
    assert (_region(out, *_MARK) ^ _polygon_region([_BRACKET], 0.005)).is_empty()


def test_an_oasis_file_comes_back_as_oasis():
    layout = kdb.Layout()
    layout.dbu = _DBU
    layout.create_cell("TOP").shapes(layout.layer(1, 0)).insert(_box(0, 0, 10, 10))

    data = add_polygons_to_layer(_write(layout, ".oas"), [_BRACKET], *_MARK, clear_existing=True)

    assert data[:13] == b"%SEMI-OASIS\r\n"
    assert (_region(_read(data, ".oas"), *_MARK) ^ _polygon_region([_BRACKET])).is_empty()


def test_parse_reads_polygons_of_three_or_more_numeric_points():
    assert parse_polygons(json.dumps([_BRACKET]).encode()) == [_BRACKET]


@pytest.mark.parametrize(
    "raw",
    [
        b"not json",
        b"{}",
        json.dumps([[[0, 0], [1, 1]]]).encode(),
        json.dumps([[[0, 0], [1, "x"], [2, 2]]]).encode(),
        json.dumps([[[0, 0], [1, 1, 1], [2, 2]]]).encode(),
        b"[[[0, 0], [1, 1], [NaN, 2]]]",
    ],
    ids=["not-json", "not-a-list", "two-points", "a-string", "three-numbers", "nan"],
)
def test_parse_refuses_anything_that_is_not_a_list_of_polygons(raw):
    with pytest.raises(ValueError):
        parse_polygons(raw)


def _call(source: str, polygons: bytes, filename: str = "chip.gds", clear: bool = True):
    return asyncio.run(
        add_polygons(
            file=UploadFile(io.BytesIO(Path(source).read_bytes()), filename=filename),
            polygons=UploadFile(io.BytesIO(polygons), filename="polygons.json"),
            layer=_MARK[0],
            datatype=_MARK[1],
            clear_layer=clear,
        )
    )


def test_the_endpoint_answers_the_new_file_as_bytes():
    source = _write(_designed())

    response = _call(source, json.dumps([_BRACKET]).encode())

    assert response.media_type == "application/octet-stream"
    assert (_region(_read(response.body), *_MARK) ^ _polygon_region([_BRACKET])).is_empty()


def test_the_endpoint_refuses_polygons_it_cannot_read_as_a_400():
    source = _write(_designed())

    with pytest.raises(HTTPException) as refused:
        _call(source, b"[[[0, 0]]]")

    assert refused.value.status_code == 400


def test_the_endpoint_refuses_a_file_that_is_not_a_layout_as_a_400():
    source = _write(_designed())

    with pytest.raises(HTTPException) as refused:
        _call(source, json.dumps([_BRACKET]).encode(), filename="chip.txt")

    assert refused.value.status_code == 400
