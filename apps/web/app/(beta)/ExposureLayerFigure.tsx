"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import LayoutGridPreview, { type FigureOverlay, type RegionOutline } from "@/components/LayoutGridPreview";
import { useLanguage } from "@/components/LanguageContext";
import { layerExtentSvg, layerFigure, type LayerExtent } from "@/lib/beta/exposure-layer-pick";
import { cursorText, type CursorReading } from "@/lib/cursor-readout";
import type { DictKey } from "@/lib/i18n";

/**
 * The layout's layers drawn, with the chosen ones revealed, and the sentence
 * that says which of the two drawings a reader is looking at.
 *
 * `이 리스트 선택 팝업 오른쪽 섹션에 레이어별 이미지가 뜨게 해서, 사용자가
 * 레이어를 선택하는 것에 따라서 어떤 패턴들이 노광되는지 이미지로 확인할 수
 * 있게 하면 좋을 것 같아.`
 *
 * ONE FIGURE AND TWO DIALOGS, which is why this is its own file.
 * `ExposureLayerPickDialog` chose it for a step's dose and `ExposureTimeDialog`
 * now asks the same thing of a layout with no chip anywhere near it. What is
 * shared is not the markup: it is the three interlocking sentences below and the
 * tab-wide document slot, and a second copy of either is a copy that drifts.
 * `LayoutGridPreview` does the showing in both cases, hiding every `g.gds-layer`
 * through a stylesheet rule and revealing the keys it is handed, so a tick list's
 * answer is redrawn with no second mode anywhere.
 *
 * FETCHED AND NOT RENDERED IN, because the document is as large as the layout is
 * dense and a page that holds many of these would carry every one of them in its
 * own HTML. The caller hands over a file id and the bytes come down the download
 * route the previews already use. Nothing waits for it: the rectangles draw on
 * the same frame the element opens on and the patterns replace them when they
 * land, so a slow or refused fetch costs the designer the shapes and never the
 * figure.
 *
 * THE DOCUMENT GOES IN INLINE AND THAT IS DELIBERATE. `LayoutPreview` is an
 * `<img>` for a stated reason, which is that an SVG referenced that way cannot
 * run script where the same bytes injected into this document could. This one is
 * injected, because a figure whose groups toggle has to be part of the document
 * for a stylesheet rule to reach them. What makes it safe is the producer rather
 * than the sink: `services/gds-analyzer/app/gds.py` writes the document out of
 * integers and path data with no uploaded string anywhere in it, and the
 * fallback below is built here from the same kind of numbers. Nothing a designer
 * types reaches either one.
 */
export default function ExposureLayerFigure({
  open,
  measured,
  patternFileId,
  shown,
  blankNote = "betaFlowExposureLayersAllTemplate",
  outline = null,
  overlay = null,
}: {
  /** Whether the dialog holding this is open, which is the only thing that asks for the document. */
  readonly open: boolean;
  /** Every layer the layout draws, as its analysis measured them. The frame is all of them, so a tick reveals rather than reframes; only an `outline` or an `overlay` reaching past them grows it. */
  readonly measured: readonly LayerExtent[];
  /**
   * The layout's stored per-layer polygon document, as the id of the file that
   * holds it. Null for a layout stored without one, which leaves the figure on
   * its rectangles.
   */
  readonly patternFileId: number | null;
  /** Which groups to reveal, as the analyzer's own `L:D` keys. `figureLayerKeys` is what builds this. */
  readonly shown: Set<string>;
  /**
   * The sentence over a frame with nothing revealed, which belongs to the dialog
   * and not to the figure.
   *
   * IT IS A PROP BECAUSE THE BLANK FRAME MEANS DIFFERENT THINGS. On a dose's
   * list an empty `shown` can only be the template, because an empty tick list
   * is every pattern layer and the template's two are not: the default below says so,
   * and the comment at the render site measured it. The tone conversion's list
   * holds no template layers at all and nothing is ticked when it opens, so the
   * default would tell a designer their selection is all markers when they have
   * made no selection. One sentence covering both would have to be vague enough
   * to be useless on either.
   *
   * Null says nothing, which is 정렬 마크 추가's: its figure is the layout and
   * the marks over it, so a layout whose only layer is the marker layer, with
   * that layer going, is a blank frame under marks and not a selection to explain.
   */
  readonly blankNote?: DictKey | null;
  /**
   * The region a pattern pick loads, dashed over the drawing. Only the JobMaker's
   * pattern fields pass one: `그 내가 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽
   * 레이아웃에 점선으로 테두리 표현을 해주면 좋겠는데.`
   */
  readonly outline?: RegionOutline | null;
  /** 정렬 마크 추가's marks over the drawing, where they will land. */
  readonly overlay?: FigureOverlay | null;
}) {
  const { t } = useLanguage();
  /**
   * The fallback figure, built once per layout rather than once per tick.
   *
   * What this saves is the building, which is all it can honestly claim:
   * LayoutGridPreview's own note records, measured, that its
   * `dangerouslySetInnerHTML` re-applies on unrelated parent re-renders, which
   * is exactly why it hides layers with a stylesheet rule rather than by
   * touching the nodes. So a tick is a rule change either way, and the frame
   * being the whole layout is what keeps the document itself constant.
   */
  const extents = useMemo(() => layerExtentSvg(measured), [measured]);
  const arrived = usePatternDocument(open, patternFileId);
  const figure = layerFigure(arrived, extents);
  const [cursor] = useState(cursorChannel);

  if (figure.kind === "none") {
    return (
      <div className="layer-pick-figure">
        <p className="step-sum">{t("previewUnavailable")}</p>
      </div>
    );
  }
  return (
    /* `showFieldGrid={false}`, for its documented reason and for a second one.
       The documented one is that this is not a GDS pattern drawing; the second
       is that the grid's own explanation renders through Tailwind's `dark:`
       variant, which follows `prefers-color-scheme` while this surface's theme
       follows its own `data-theme`, so a reader who picked dark on a light
       system would get that sentence in black on the parchment.
       `gridBounds={null}` because the red rectangle it draws is a slot's field
       grid and no slot is in hand on either surface that opens this. */
    <div className="layer-pick-figure">
      <LayoutGridPreview
        svg={figure.svg}
        visibleLayerKeys={shown}
        gridBounds={null}
        showFieldGrid={false}
        outline={outline}
        overlay={overlay}
        onCursor={cursor.publish}
      />
      {/* THE ONE STATE WHERE THE LIST AND THE FIGURE SAY DIFFERENT THINGS, and
          the only one where the figure draws nothing at all. Ticking 99/0 and
          100/0 and nothing else leaves the list reading `2 개 레이어` over an
          empty grey frame: measured on the harness, nought visible groups and
          nought paths. A blank frame reads as a broken figure, and the true
          reading is the opposite, that this selection writes no pattern, which
          is what the booking gate's `exposedGroups` already decides by dropping
          those two.

          `shown` and not the ticks, so the same sentence covers the other way
          in: a layout drawing nothing but the lab's template has no pattern
          layer for an empty list to write, and that figure is blank with
          nothing ticked. */}
      {shown.size === 0 && blankNote !== null ? <p className="step-sum">{t(blankNote)}</p> : null}
      {/* Said on the figure rather than left for a reader to assume, and it is
          two sentences because there are two figures. Over the layout's own
          polygons the extent sentence would be a lie, and over the rectangles
          the pattern one would be. Which figure is up is the one thing a reader
          cannot tell by looking, since both are coloured shapes in a frame at
          the same scale. */}
      <CursorLine channel={cursor} />
      <p className="step-sum">
        {t(
          figure.kind === "patterns"
            ? "betaFlowExposureLayersPatternNote"
            : "betaFlowExposureLayersFigureNote",
        )}
      </p>
    </div>
  );
}

/**
 * The pointer's reading, held outside React state so that a move re-renders the
 * one line that prints it. In this component's state it would render the whole
 * figure on every pointer move.
 */
interface CursorChannel {
  readonly publish: (reading: CursorReading | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly current: () => CursorReading | null;
}

function cursorChannel(): CursorChannel {
  let reading: CursorReading | null = null;
  const listeners = new Set<() => void>();
  return {
    publish: (next) => {
      reading = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current: () => reading,
  };
}

const NO_READING = () => null;

/**
 * `커서 위치 (x, y) µm`, directly above the caption. Off the figure it keeps its
 * line with the no-value mark, so the caption under it does not jump as the
 * pointer comes and goes.
 */
function CursorLine({ channel }: { readonly channel: CursorChannel }) {
  const { t } = useLanguage();
  const reading = useSyncExternalStore(channel.subscribe, channel.current, NO_READING);
  if (reading === null) return <p className="step-sum">{t("betaFigureCursorNone")}</p>;
  const { x, y } = cursorText(reading);
  return <p className="step-sum">{t("betaFigureCursorAt").replace("{x}", x).replace("{y}", y)}</p>;
}

interface PatternDocument {
  readonly fileId: number;
  readonly svg: string;
}

/**
 * The last pattern document this tab fetched, held outside React.
 *
 * ONE SLOT, BECAUSE A CHIP HAS ONE LAYOUT. Every card on a flow mounts its own
 * dialog and asks for the same document: a chip with eight e-beam doses across
 * two steps has one per card, and component state is per instance. Measured on
 * the verification harness with a 3,004,028-byte document, two cards and one
 * session: two requests and 6,008,056 bytes, which is 22.9 MB for eight. The
 * route sends `private, no-store`, so the browser cannot be the cache even
 * though the bytes are identical.
 *
 * ONE SLOT AND NOT ONE PER SURFACE, which is what moving this out of the chip
 * dialog bought. The layouts page mounts one of these per record, so a shelf of
 * eleven layouts would otherwise be a second cache of the same size beside the
 * first. A designer who opens the calculator on a layout and then the step
 * dialog on a chip drawn from it now fetches once.
 *
 * KEYED BY FILE ID, WHICH CANNOT GO STALE. A layout_files row names bytes that
 * are written once and never rewritten, so the same id is the same
 * document for as long as the row lives. One slot rather than a map because
 * switching a chip's layout should drop the old document rather than keep both,
 * and nothing on either page wants two at once.
 *
 * It outlives the dialogs and dies with the tab, which is the whole of its
 * lifetime: no eviction, no invalidation, and nothing on the server to keep in
 * step with it.
 */
let heldDocument: PatternDocument | null = null;

/**
 * The layout's own patterns, read out of the tab's one slot at render.
 *
 * READ AND NOT COPIED INTO STATE, which is what makes the slot reach the other
 * instances. A copy in this instance's state is a copy the next one cannot see,
 * and seeding state from the slot inside the effect is a synchronous setState
 * that `react-hooks/set-state-in-effect` refuses for its own reason. The state
 * here exists only to re-render the instance whose fetch landed; an instance
 * that mounts afterwards reads the slot on its first render and asks for
 * nothing.
 *
 * MATCHED ON THE FILE ID, because the layout under this component can change:
 * ChipLayout's dialog is on the chip page and a `router.refresh` after it
 * re-renders with a different id. Matching is what keeps the new layout's figure
 * from being drawn out of the old layout's document, which is the one wrong
 * answer that looks right.
 */
function usePatternDocument(open: boolean, patternFileId: number | null): string | null {
  const [, setArrival] = useState(0);

  // Once the element is open and not on every render of the page behind it: a
  // chip with eight doses mounts eight of these and a page load should not fetch
  // a megabyte nobody has asked to see. Abandoned rather than ignored when the
  // element closes mid-flight, so the next opening asks again instead of
  // holding a figure the designer never got.
  useEffect(() => {
    if (!open || patternFileId === null || heldDocument?.fileId === patternFileId) return;
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/beta/files/${patternFileId}`, { signal: abort.signal });
        if (!response.ok) return;
        heldDocument = { fileId: patternFileId, svg: await response.text() };
        setArrival((landed) => landed + 1);
      } catch {
        // The figure stays on its rectangles. A refused or aborted fetch is not
        // a thing to tell the designer about, because the figure they are
        // looking at is still true; `betaFlowExposureLayersFigureNote` is what
        // says which one it is.
      }
    })();
    return () => abort.abort();
  }, [open, patternFileId]);

  return heldDocument?.fileId === patternFileId ? heldDocument.svg : null;
}
