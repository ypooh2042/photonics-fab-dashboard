"""The PNG preview actually draws the layout.

A preview that renders blank passes every check that only asks for bytes, and
this one did while three settings were wrong, so each case here reads the
pixels back. Fixtures are whole-micrometre rectangles on known layers.
"""

import base64
import io
import tempfile
from pathlib import Path

import klayout.db as kdb
import pytest
from PIL import Image

from app.gds import _LAYER_COLORS, _PNG_PIXELS, _over_white, analyze_layers_and_svg

_DBU = 0.001


def _write(boxes: dict[str, list[tuple[float, float, float, float]]], directory: str) -> str:
    layout = kdb.Layout()
    layout.dbu = _DBU
    top = layout.create_cell("TOP")
    for key, rects in boxes.items():
        layer_num, datatype = (int(part) for part in key.split(":"))
        index = layout.layer(kdb.LayerInfo(layer_num, datatype))
        for xmin, ymin, xmax, ymax in rects:
            top.shapes(index).insert(
                kdb.Box(*[round(v / _DBU) for v in (xmin, ymin, xmax, ymax)])
            )
    path = str(Path(directory) / "fixture.gds")
    layout.write(path)
    return path


def _pixels(png_base64: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(png_base64))).convert("RGB")


def _colour_counts(image: Image.Image) -> dict[tuple[int, int, int], int]:
    counts: dict[tuple[int, int, int], int] = {}
    for pixel in image.get_flattened_data():
        counts[pixel] = counts.get(pixel, 0) + 1
    return counts


@pytest.fixture
def rendered():
    with tempfile.TemporaryDirectory() as directory:
        path = _write({"1:0": [(0, 0, 400, 400)], "2:0": [(600, 0, 1000, 400)]}, directory)
        yield analyze_layers_and_svg(path)["png_base64"]


def test_preview_is_a_png(rendered):
    assert base64.b64decode(rendered)[:8] == b"\x89PNG\r\n\x1a\n"


def test_preview_is_not_blank(rendered):
    image = _pixels(rendered)
    inked = sum(1 for pixel in image.get_flattened_data() if pixel != (255, 255, 255))
    assert inked > image.width * image.height * 0.05


def test_each_layer_is_painted_in_its_own_svg_colour(rendered):
    """The SVG indexes the palette off the layout's layer order. The view lists
    layers in its own, so a position-keyed render would swap these two."""
    counts = {}
    for pixel in _pixels(rendered).get_flattened_data():
        counts[pixel] = counts.get(pixel, 0) + 1
    for index in (0, 1):
        expected = _over_white(_LAYER_COLORS[index])
        assert counts.get(expected, 0) > 1000, f"layer {index} not painted in {expected}"


def test_a_sub_pixel_diagonal_still_draws():
    """A 0.2um line across a 4000um field is a tenth of a pixel wide here.

    It runs diagonally on purpose. A horizontal one covers every pixel along it
    by the same fraction, so it survives on fill alone and proves nothing; a
    diagonal's coverage varies pixel to pixel, which is the case that breaks.
    Measured with the layer frame off, this fixture renders zero ink.
    """
    with tempfile.TemporaryDirectory() as directory:
        layout = kdb.Layout()
        layout.dbu = _DBU
        top = layout.create_cell("TOP")
        index = layout.layer(kdb.LayerInfo(1, 0))
        top.shapes(index).insert(
            kdb.Path(
                [kdb.Point(0, 0), kdb.Point(round(4000 / _DBU), round(2600 / _DBU))],
                round(0.2 / _DBU),
            )
        )
        source = str(Path(directory) / "diagonal.gds")
        layout.write(source)
        image = _pixels(analyze_layers_and_svg(source)["png_base64"])

    touched = sum(
        1
        for y in range(image.height)
        if any(image.getpixel((x, y)) != (255, 255, 255) for x in range(image.width))
    )
    assert touched > 1000, f"the line reaches only {touched} of {image.height} rows"


def test_a_layout_past_the_ceiling_keeps_its_numbers_and_its_png(monkeypatch):
    """Above the ceiling the SVG is not attempted, because at that density it
    comes back as a document no browser opens. Everything else still answers,
    which is the whole reason the PNG exists."""
    monkeypatch.setattr("app.gds._SVG_VERTEX_CEILING", 3)

    with tempfile.TemporaryDirectory() as directory:
        path = _write({"1:0": [(0, 0, 400, 400)], "2:0": [(600, 0, 1000, 400)]}, directory)
        result = analyze_layers_and_svg(path)

    assert result["svg"] == ""
    assert result["png_base64"]
    assert [layer["area_um2"] for layer in result["layers"]] == [160_000.0, 160_000.0]


def test_a_layout_under_the_ceiling_still_draws_its_svg():
    with tempfile.TemporaryDirectory() as directory:
        path = _write({"1:0": [(0, 0, 400, 400)]}, directory)
        result = analyze_layers_and_svg(path)

    assert result["svg"].startswith("<svg")
    assert 'data-layer="1:0"' in result["svg"]


def test_the_marks_are_drawn_and_the_field_blocks_are_not():
    """99 and 100 carry the alignment marks and the template's field blocks.

    A reservation is judged on both, so both stay in `layers` and in
    `overall_bbox`. The picture draws the marks, on the owner's word once a
    designer could add their own: 근데 이렇게 할거면 썸네일에도 마크 사진
    보여주는게 낫겠다. The field blocks stay out, because they would cover the
    pattern whole.
    """
    with tempfile.TemporaryDirectory() as directory:
        path = _write(
            {
                "1:0": [(-2000, -1500, 2000, 1500)],
                "99:0": [(-9500, 5500, -8500, 6500)],
                "100:0": [(-7500, -7500, 7500, 7500)],
            },
            directory,
        )
        result = analyze_layers_and_svg(path)

    assert [(layer["layer"], layer["datatype"]) for layer in result["layers"]] == [
        (1, 0),
        (99, 0),
        (100, 0),
    ]
    assert result["overall_bbox"] == {
        "xmin": -9500.0,
        "ymin": -7500.0,
        "xmax": 7500.0,
        "ymax": 7500.0,
    }

    counts = _colour_counts(_pixels(result["png_base64"]))
    assert counts.get(_over_white(_LAYER_COLORS[0]), 0) > 1000
    assert counts.get(_over_white(_LAYER_COLORS[1]), 0) > 1000, "99:0 was not drawn"
    assert counts.get(_over_white(_LAYER_COLORS[2]), 0) == 0, "100:0 was drawn"


def test_the_frame_is_the_reported_bbox_and_skips_an_arealess_layer():
    """A zero-width path has no area, so it is in neither the areas nor the
    bounding box. Framing the picture on the file instead of on that box let it
    pull the frame five times wider than the layout the numbers describe."""
    with tempfile.TemporaryDirectory() as directory:
        layout = kdb.Layout()
        layout.dbu = _DBU
        top = layout.create_cell("TOP")
        pattern = layout.layer(kdb.LayerInfo(1, 0))
        top.shapes(pattern).insert(kdb.Box(*[round(v / _DBU) for v in (0, 0, 1000, 1000)]))
        hairline = layout.layer(kdb.LayerInfo(5, 0))
        top.shapes(hairline).insert(
            kdb.Path([kdb.Point(0, 0), kdb.Point(round(5000 / _DBU), 0)], 0)
        )
        source = str(Path(directory) / "hairline.gds")
        layout.write(source)
        result = analyze_layers_and_svg(source)

    assert [(layer["layer"], layer["datatype"]) for layer in result["layers"]] == [(1, 0)]
    assert result["overall_bbox"] == {"xmin": 0.0, "ymin": 0.0, "xmax": 1000.0, "ymax": 1000.0}

    counts = _colour_counts(_pixels(result["png_base64"]))
    assert counts.get(_over_white(_LAYER_COLORS[1]), 0) == 0, "the arealess layer was drawn"
    filled = counts.get(_over_white(_LAYER_COLORS[0]), 0)
    assert filled > _PNG_PIXELS * _PNG_PIXELS * 0.8, f"the square covers only {filled} pixels"


def test_a_render_failure_costs_only_the_picture(monkeypatch, caplog):
    """A booking is checked against the areas, and they are computed before the
    drawing starts. A drawing that throws must not take the upload with it."""

    def explode(*args, **kwargs):
        raise RuntimeError("render exploded")

    monkeypatch.setattr("app.gds._draw_png", explode)

    with tempfile.TemporaryDirectory() as directory:
        path = _write({"1:0": [(0, 0, 400, 400)]}, directory)
        result = analyze_layers_and_svg(path)

    assert result["png_base64"] == ""
    assert result["svg"].startswith("<svg")
    assert [layer["area_um2"] for layer in result["layers"]] == [160_000.0]
    assert "render exploded" in caplog.text


def test_the_thumbnail_frames_the_pattern_and_its_marks_and_not_the_field_blocks():
    """The owner reads the thumbnail as the pattern's own extent, marks included
    now that they are drawn. Layer 100 is hidden, and framing on the overall
    box still left room for it, so a pattern inside a wide field block came out
    as a small island. The reported numbers keep it; only the frame drops it."""
    with tempfile.TemporaryDirectory() as directory:
        path = _write(
            {
                "1:0": [(-2000, -1500, 2000, 1500)],
                "99:0": [(1500, 1000, 2500, 2500)],
                "100:0": [(-7500, -7500, 7500, 7500)],
            },
            directory,
        )
        result = analyze_layers_and_svg(path)

    assert result["overall_bbox"] == {
        "xmin": -7500.0,
        "ymin": -7500.0,
        "xmax": 7500.0,
        "ymax": 7500.0,
    }
    image = _pixels(result["png_base64"])
    filled = _colour_counts(image).get(_over_white(_LAYER_COLORS[0]), 0)
    assert filled > _PNG_PIXELS * _PNG_PIXELS * 0.4, f"the pattern covers only {filled} pixels"
    mark = _over_white(_LAYER_COLORS[1])
    columns = [x for x in range(0, _PNG_PIXELS, 8) if image.getpixel((x, _PNG_PIXELS // 2 - 300)) == mark]
    assert columns and max(columns) > _PNG_PIXELS * 0.85, "the frame cut the mark that reaches past the pattern"


def test_a_layout_of_only_template_layers_still_frames_on_the_overall_box():
    with tempfile.TemporaryDirectory() as directory:
        path = _write({"100:0": [(0, 0, 1000, 1000)]}, directory)
        result = analyze_layers_and_svg(path)

    assert result["overall_bbox"] == {"xmin": 0.0, "ymin": 0.0, "xmax": 1000.0, "ymax": 1000.0}
    assert result["png_base64"] != ""
