import tempfile
from pathlib import Path

from fastapi import FastAPI, UploadFile, HTTPException, Form, Response
from pydantic import BaseModel, TypeAdapter, ValidationError

from app.gds import (
    add_polygons_to_layer,
    analyze_layers_and_svg,
    convert_negative_to_positive,
    measure_geometry,
    parse_polygons,
    reanalyze_layers,
)

LAYOUT_SUFFIXES = (".gds", ".gds2", ".oas")

app = FastAPI(title="fab-dashboard GDS analyzer")


class BBox(BaseModel):
    xmin: float
    ymin: float
    xmax: float
    ymax: float


class LayerArea(BaseModel):
    layer: int
    datatype: int
    area_um2: float
    bbox: BBox


class MarkCentre(BaseModel):
    x_um: float
    y_um: float


class AnalyzeResponse(BaseModel):
    layers: list[LayerArea]
    svg: str
    # Empty when this build cannot draw one. The web half reads that as "no
    # PNG" and stores the SVG, which is what it did before this field existed.
    png_base64: str = ""
    overall_bbox: BBox
    # Every alignment mark on layer 99, `_align_mark_centres`'s answer.
    align_marks: list[MarkCentre]


class GridBounds(BaseModel):
    leftUm: float
    bottomUm: float
    rightUm: float
    topUm: float


class ConvertPositiveResponse(BaseModel):
    layers: list[LayerArea]
    svg: str
    overall_bbox: BBox
    grid_bounds: GridBounds
    gds_base64: str


class Point(BaseModel):
    x: float
    y: float


class Extent(BaseModel):
    bbox_um: BBox
    center_um: Point
    half_width_um: float
    half_height_um: float


class FieldIndexBounds(BaseModel):
    ix_min: int
    ix_max: int
    iy_min: int
    iy_max: int


class OccupiedField(BaseModel):
    ix: int
    iy: int
    area_um2: float


class FieldGrid(BaseModel):
    pitch_um: float
    count: int
    index_bounds: FieldIndexBounds | None
    occupied: list[OccupiedField]


class GeometryResponse(BaseModel):
    """`extent` and `index_bounds` are null when the selected layers hold no
    area: a pattern that is not there has no centre and spans no fields."""

    dbu: float
    selected_layers: list[str]
    extent: Extent | None
    fields: FieldGrid


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/analyze", response_model=AnalyzeResponse)
async def analyze(file: UploadFile):
    if not file.filename or not file.filename.lower().endswith(LAYOUT_SUFFIXES):
        raise HTTPException(status_code=400, detail="expected a .gds/.gds2/.oas file")

    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            result = analyze_layers_and_svg(tmp.name)
        except Exception as e:  # klayout raises plain RuntimeError/Exception on bad files
            raise HTTPException(status_code=400, detail=f"failed to parse GDS: {e}")

    return result


_BASE_LAYERS = TypeAdapter(list[LayerArea])


@app.post("/reanalyze", response_model=AnalyzeResponse)
async def reanalyze(
    file: UploadFile,
    base_svg: UploadFile,
    changed: list[str] = Form(...),
    base_layers: str = Form(...),
):
    """`/analyze` of a layout that differs from an analysed one only on the
    `changed` layers, given that analysis as `base_layers` and `base_svg`. The
    answer is `/analyze`'s; `reanalyze_layers` says what is reused and why it is
    the same answer.

    THE BASE DOCUMENT IS A FILE PART for `/add-polygons`'s reason: Starlette
    refuses a form field over 1 MB, and a layout's document runs to tens of MB.
    """
    if not file.filename or not file.filename.lower().endswith(LAYOUT_SUFFIXES):
        raise HTTPException(status_code=400, detail="expected a .gds/.gds2/.oas file")
    try:
        layers = [entry.model_dump() for entry in _BASE_LAYERS.validate_json(base_layers)]
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=f"base_layers: {e}")
    try:
        svg = (await base_svg.read()).decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="base_svg is not UTF-8")

    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            result = reanalyze_layers(tmp.name, changed, layers, svg)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:  # klayout raises plain RuntimeError/Exception on bad files
            raise HTTPException(status_code=400, detail=f"failed to parse GDS: {e}")

    return result


@app.post("/convert-positive", response_model=ConvertPositiveResponse)
async def convert_positive(
    file: UploadFile,
    layers: list[str] = Form(...),
    isolation_gap_um: float = Form(...),
):
    if not file.filename or not file.filename.lower().endswith(LAYOUT_SUFFIXES):
        raise HTTPException(status_code=400, detail="expected a .gds/.gds2/.oas file")

    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            result = convert_negative_to_positive(tmp.name, layers, isolation_gap_um)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:  # klayout raises plain RuntimeError/Exception on bad files
            raise HTTPException(status_code=400, detail=f"failed to convert GDS: {e}")

    return result


@app.post("/add-polygons")
async def add_polygons(
    file: UploadFile,
    polygons: UploadFile,
    layer: int = Form(...),
    datatype: int = Form(...),
    clear_layer: bool = Form(False),
):
    """The layout with the given polygons merged onto one layer, as the file's
    own bytes. 정렬 마크 추가 is its caller: the web half owns the marks'
    geometry and sends it here as polygons, so this knows nothing about marks.

    THE POLYGONS ARRIVE AS A FILE PART AND NOT A FORM FIELD, because Starlette
    refuses a form field over 1 MB and four marks at the largest cross the web
    half allows are about 3 MB of JSON.

    THE ANSWER IS THE BYTES AND NOT JSON. Nothing about the result is measured
    here; the web half's queue sends it to `/reanalyze` next, against the
    source's own analysis, and a layout can be hundreds of megabytes, which base64 inside JSON would make a third
    larger on its way back.
    """
    if not file.filename or not file.filename.lower().endswith(LAYOUT_SUFFIXES):
        raise HTTPException(status_code=400, detail="expected a .gds/.gds2/.oas file")
    try:
        shapes = parse_polygons(await polygons.read())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            data = add_polygons_to_layer(tmp.name, shapes, layer, datatype, clear_layer)
        except Exception as e:  # klayout raises plain RuntimeError/Exception on bad files
            raise HTTPException(status_code=400, detail=f"failed to add polygons: {e}")

    return Response(content=data, media_type="application/octet-stream")


@app.post("/geometry", response_model=GeometryResponse)
async def geometry(
    file: UploadFile,
    layers: list[str] | None = Form(None),
    field_size_um: float | None = Form(None),
):
    if not file.filename or not file.filename.lower().endswith(LAYOUT_SUFFIXES):
        raise HTTPException(status_code=400, detail="expected a .gds/.gds2/.oas file")

    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            result = measure_geometry(tmp.name, layers or [], field_size_um)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:  # klayout raises plain RuntimeError/Exception on bad files
            raise HTTPException(status_code=400, detail=f"failed to measure GDS: {e}")

    return result
