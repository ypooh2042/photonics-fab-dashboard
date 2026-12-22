"""Field-grid occupancy and centred extent.

Every fixture is built in memory and written to a throwaway GDS, so the
expected answer is known by construction rather than copied from a run of the
code under test. Coordinates are whole micrometres against a 0.001 um database
unit, which round-trips through GDS exactly.
"""

import tempfile

import klayout.db as kdb
import pytest

from app.gds import convert_negative_to_positive, measure_geometry

_DBU = 0.001
_PITCH_UM = 1000.0


def _um(value: float) -> int:
    return round(value / _DBU)


def _build(shapes: dict[str, list[tuple[float, float, float, float]]], top_cells: int = 1) -> kdb.Layout:
    """`{"1:0": [(xmin, ymin, xmax, ymax), ...]}` in um, split round-robin over
    `top_cells` top cells so a multi-top file can be built the same way."""
    layout = kdb.Layout()
    layout.dbu = _DBU
    tops = [layout.create_cell(f"TOP{i}") for i in range(top_cells)]
    for key, boxes in shapes.items():
        layer_s, _, datatype_s = key.partition(":")
        layer_index = layout.layer(int(layer_s), int(datatype_s))
        for n, (xmin, ymin, xmax, ymax) in enumerate(boxes):
            tops[n % top_cells].shapes(layer_index).insert(
                kdb.Box(_um(xmin), _um(ymin), _um(xmax), _um(ymax))
            )
    return layout


def _measure(layout: kdb.Layout, layers: list[str] | None = None, field_size_um: float | None = None) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".gds") as tmp:
        layout.write(tmp.name)
        return measure_geometry(tmp.name, layers or [], field_size_um)


def _cells(result: dict) -> list[tuple[int, int]]:
    return [(cell["ix"], cell["iy"]) for cell in result["fields"]["occupied"]]


def _area_of(result: dict, ix: int, iy: int) -> float:
    return next(c["area_um2"] for c in result["fields"]["occupied"] if (c["ix"], c["iy"]) == (ix, iy))


def _bounds_product(result: dict) -> int:
    b = result["fields"]["index_bounds"]
    return (b["ix_max"] - b["ix_min"] + 1) * (b["iy_max"] - b["iy_min"] + 1)


def test_pattern_inside_one_cell_occupies_that_cell():
    result = _measure(_build({"1:0": [(100, 200, 300, 500)]}))

    assert _cells(result) == [(0, 0)]
    assert result["fields"]["count"] == 1
    assert result["fields"]["pitch_um"] == _PITCH_UM
    assert result["fields"]["index_bounds"] == {"ix_min": 0, "ix_max": 0, "iy_min": 0, "iy_max": 0}
    assert _area_of(result, 0, 0) == pytest.approx(200 * 300)
    assert result["extent"]["bbox_um"] == {"xmin": 100.0, "ymin": 200.0, "xmax": 300.0, "ymax": 500.0}
    assert result["extent"]["half_width_um"] == pytest.approx(100.0)
    assert result["extent"]["half_height_um"] == pytest.approx(150.0)
    assert result["dbu"] == _DBU
    assert result["selected_layers"] == ["1:0"]


def test_pattern_straddling_a_boundary_occupies_both_cells_with_split_area():
    result = _measure(_build({"1:0": [(900, 100, 1100, 300)]}))

    assert _cells(result) == [(0, 0), (1, 0)]
    assert _area_of(result, 0, 0) == pytest.approx(100 * 200)
    assert _area_of(result, 1, 0) == pytest.approx(100 * 200)


def test_a_hole_in_the_middle_leaves_occupancy_short_of_the_index_bounds():
    boxes = [
        (ix * 1000 + 100, iy * 1000 + 100, ix * 1000 + 900, iy * 1000 + 900)
        for iy in range(3)
        for ix in range(3)
        if (ix, iy) != (1, 1)
    ]
    result = _measure(_build({"1:0": boxes}))

    assert (1, 1) not in _cells(result)
    assert result["fields"]["count"] == 8
    assert _bounds_product(result) == 9
    assert result["fields"]["count"] < _bounds_product(result)
    assert result["extent"]["bbox_um"] == {"xmin": 100.0, "ymin": 100.0, "xmax": 2900.0, "ymax": 2900.0}


def test_a_hole_inside_one_polygon_leaves_its_cell_unoccupied():
    """The ring is a single polygon, so its bounding box covers the gap. Only
    measuring area per cell can tell that the middle cell holds nothing."""
    layout = kdb.Layout()
    layout.dbu = _DBU
    ring = kdb.Polygon(kdb.Box(0, 0, _um(3000), _um(3000)))
    ring.insert_hole(kdb.Box(_um(1000), _um(1000), _um(2000), _um(2000)))
    assert ring.holes() == 1
    assert ring.bbox() == kdb.Box(0, 0, _um(3000), _um(3000))
    layout.create_cell("TOP").shapes(layout.layer(1, 0)).insert(ring)

    result = _measure(layout)
    assert (1, 1) not in _cells(result)
    assert result["fields"]["count"] == 8
    assert _bounds_product(result) == 9
    assert sum(cell["area_um2"] for cell in result["fields"]["occupied"]) == pytest.approx(8 * 1000 * 1000)


def test_an_off_centre_pattern_reports_its_own_centre_not_the_origin():
    result = _measure(_build({"1:0": [(5000, -3000, 7000, 1000)]}))

    assert result["extent"]["center_um"] == {"x": pytest.approx(6000.0), "y": pytest.approx(-1000.0)}
    assert result["extent"]["half_width_um"] == pytest.approx(1000.0)
    assert result["extent"]["half_height_um"] == pytest.approx(2000.0)
    # An edge sitting exactly on x=7000 or y=1000 holds no area in the cell past it.
    assert sorted(_cells(result)) == [(5, -3), (5, -2), (5, -1), (5, 0), (6, -3), (6, -2), (6, -1), (6, 0)]


def test_cell_indices_are_floored_against_absolute_zero_so_they_go_negative():
    result = _measure(_build({"1:0": [(-2500, -1500, -1200, -600)]}))

    assert sorted(_cells(result)) == [(-3, -2), (-3, -1), (-2, -2), (-2, -1)]
    assert _area_of(result, -3, -2) == pytest.approx(500 * 500)
    assert _area_of(result, -2, -2) == pytest.approx(800 * 500)
    assert _area_of(result, -3, -1) == pytest.approx(500 * 400)
    assert _area_of(result, -2, -1) == pytest.approx(800 * 400)
    assert result["extent"]["center_um"] == {"x": pytest.approx(-1850.0), "y": pytest.approx(-1050.0)}


def test_excluding_the_widest_layer_shrinks_both_the_extent_and_the_field_count():
    layout = _build({"1:0": [(0, 0, 5000, 1000)], "3:0": [(100, 100, 400, 400)]})

    narrow = _measure(layout, ["3:0"])
    assert narrow["selected_layers"] == ["3:0"]
    assert narrow["fields"]["count"] == 1
    assert narrow["extent"]["bbox_um"] == {"xmin": 100.0, "ymin": 100.0, "xmax": 400.0, "ymax": 400.0}

    whole = _measure(layout)
    assert whole["selected_layers"] == ["1:0", "3:0"]
    assert whole["fields"]["count"] == 5
    assert whole["extent"]["bbox_um"] == {"xmin": 0.0, "ymin": 0.0, "xmax": 5000.0, "ymax": 1000.0}
    # 3:0 sits inside 1:0, so the overlap must not be counted twice.
    assert _area_of(whole, 0, 0) == pytest.approx(1000 * 1000)


def test_an_empty_selection_measures_every_layer_that_has_area():
    layout = _build({"1:0": [(0, 0, 5000, 1000)], "3:0": [(100, 100, 400, 400)]})

    assert _measure(layout, []) == _measure(layout, ["1:0", "3:0"])


def test_a_layer_the_file_does_not_have_is_refused():
    layout = _build({"1:0": [(0, 0, 100, 100)]})

    with pytest.raises(ValueError):
        _measure(layout, ["7:0"])


def test_either_layer_key_spelling_names_the_same_layer():
    layout = _build({"1:0": [(0, 0, 100, 100)], "3:0": [(2000, 2000, 2100, 2100)]})

    assert _measure(layout, ["3/0"]) == _measure(layout, ["3:0"])


def test_a_malformed_layer_key_is_refused():
    layout = _build({"1:0": [(0, 0, 100, 100)]})

    with pytest.raises(ValueError):
        _measure(layout, ["bogus"])


def test_a_coarser_pitch_regroups_the_same_pattern():
    layout = _build({"1:0": [(0, 0, 1000, 1000)]})

    fine = _measure(layout, field_size_um=500.0)
    assert fine["fields"]["pitch_um"] == 500.0
    assert sorted(_cells(fine)) == [(0, 0), (0, 1), (1, 0), (1, 1)]
    assert _area_of(fine, 0, 0) == pytest.approx(500 * 500)

    coarse = _measure(layout, field_size_um=2000.0)
    assert sorted(_cells(coarse)) == [(0, 0)]
    assert _area_of(coarse, 0, 0) == pytest.approx(1000 * 1000)


@pytest.mark.parametrize("field_size_um", [0.0, -1000.0, _DBU / 2])
def test_a_pitch_that_cannot_index_a_grid_is_refused(field_size_um):
    layout = _build({"1:0": [(0, 0, 100, 100)]})

    with pytest.raises(ValueError):
        _measure(layout, field_size_um=field_size_um)


def test_a_file_with_no_area_has_no_extent_and_no_fields():
    layout = kdb.Layout()
    layout.dbu = _DBU
    layout.create_cell("TOP")
    layout.layer(1, 0)

    result = _measure(layout)
    assert result["extent"] is None
    assert result["fields"] == {"pitch_um": _PITCH_UM, "count": 0, "index_bounds": None, "occupied": []}
    assert result["selected_layers"] == []


def test_a_zero_area_shape_widens_the_bbox_but_occupies_no_field():
    """A collapsed shape is drawn geometry with nothing to expose, so it moves
    the bounding box, which is what /analyze's overall_bbox already reports,
    while occupying no field. That makes `extent` and `fields` describe
    different edges, and it is the one case where they can disagree."""
    layout = _build({"1:0": [(5000, 0, 6000, 1000), (-11000, 0, -11000, 1000)]})

    result = _measure(layout)
    assert result["extent"]["bbox_um"]["xmin"] == -11000.0
    assert _cells(result) == [(5, 0)]
    assert result["fields"]["index_bounds"]["ix_min"] == 5


def test_geometry_from_every_top_cell_counts():
    one_top = _build({"1:0": [(100, 100, 200, 200), (3100, 3100, 3200, 3200)]}, top_cells=1)
    two_tops = _build({"1:0": [(100, 100, 200, 200), (3100, 3100, 3200, 3200)]}, top_cells=2)

    split = _measure(two_tops)
    assert sorted(_cells(split)) == [(0, 0), (3, 3)]
    assert split["fields"] == _measure(one_top)["fields"]


def test_convert_positive_still_refuses_the_same_layer_keys():
    layout = _build({"1:0": [(0, 0, 100, 100)]})
    with tempfile.NamedTemporaryFile(suffix=".gds") as tmp:
        layout.write(tmp.name)

        with pytest.raises(ValueError, match="invalid layer key"):
            convert_negative_to_positive(tmp.name, ["bogus"], 1.0)
        with pytest.raises(ValueError, match="file has no layer"):
            convert_negative_to_positive(tmp.name, ["7:0"], 1.0)
        with pytest.raises(ValueError):
            convert_negative_to_positive(tmp.name, [], 1.0)

        converted = convert_negative_to_positive(tmp.name, ["1:0"], 1.0)
        assert converted["grid_bounds"] == {
            "leftUm": -1000.0,
            "bottomUm": -1000.0,
            "rightUm": 1000.0,
            "topUm": 1000.0,
        }
