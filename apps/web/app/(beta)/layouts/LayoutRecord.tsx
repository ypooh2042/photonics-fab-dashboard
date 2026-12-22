"use client";

import { useLanguage } from "@/components/LanguageContext";
import { RECORD, RECORD_CONTROLS, RECORD_FACTS, RECORD_NAME } from "@/lib/beta/record-shape";
import { FACT_SEPARATOR, unbroken, withUnit } from "@/lib/beta/fact-run";
import { extentRatio, patternRegion, previewBox } from "@/lib/beta/layout-extent";
import { displayLayoutName } from "@/lib/beta/layout-name";
import type { ShelfLayout } from "@/lib/beta/layout-shelf";
import { DownloadIcon } from "../glyphs";
import LayoutPreview from "../LayoutPreview";
import DeleteLayoutButton from "./DeleteLayoutButton";
import LayoutAnalysisStatus from "./LayoutAnalysisStatus";
import LayoutToolsMenu from "./LayoutToolsMenu";
import LayoutUsers from "./LayoutUsers";

/**
 * One layout, in whichever of the two shapes the reader asked for.
 *
 * THE PREVIEW IS WHAT THE READER ASKED FOR, AND THE SHAPE FOLLOWS THE VIEW
 * RATHER THAN THE RECORD. This used to take a `Density` and choose between a
 * row and a card by asking what one layout says, which D73 found was the wrong
 * question: the two shapes painted the same face, and what actually differed
 * was whether the head shared a line. It takes the reader's own view now, which
 * is the only thing that ever decided it, and lib/beta/record-shape.ts holds
 * why the shape belongs to the container. The shelf stands its records side by
 * side and the list stacks them, so one gets a stacked head with a preview
 * under it and the other a lined head with no preview at all. That is the whole
 * reason a reader asks for the list: 레이아웃 서른 개의 이름을 훑는 일에
 * 미리보기 서른 장은 방해물이다.
 *
 * THE CONTROLS SIT ON THE NAME'S LINE IN THE CARD.
 * 삭제 버튼과 다운로드 버튼 위쪽으로 갖고오기. The card used to end in a
 * `.record-actions` run below a 300px preview, so the button that deletes a
 * layout stood most of a screen away from the name of the layout it deletes.
 *
 * THE LINED RECORD PUTS ALL OF THEM IN ITS CONTROL TRACK, and the one that made
 * this a rule is D45. A lined record has no 위쪽 to bring anything to, it is
 * already one line, and the tracks belong to the list rather than to the record
 * so that every record's controls stand at one x.
 *
 * THREE: the ⁝, the download and the can, leaving the destructive control at the
 * end. The ⁝ holds 파일 정보, 노광 시간 계산, 레지스트 타입 변환 and 정렬 마크
 * 추가, which were or would have been glyphs of their own; the owner asked for
 * fewer buttons because the record had too many. The pen that stood beside the
 * name went into 파일 정보 on the owner's word, `그 수정 버튼을 ⁝버튼 아래로
 * 넣자`, and LayoutInfoDialog.tsx holds the rename now. The cut-card figures
 * below were measured on the three controls the card had before any of them.
 *
 * THE FLOWS HANG OFF BOTH SHAPES, not off the card alone. A listed layout is
 * the same record with the picture taken away, and a reader who swapped to the
 * list to scan thirty names is the reader most likely to be asking which of
 * them anything still uses.
 *
 * A CUT CARD OFFERS NOTHING TO PRESS, and that is measured rather than tasteful.
 * `drive reach` takes every `a[href]` and `button` under the scope, filters them
 * on `offsetParent` alone and intersects each against every clipping ancestor,
 * so a control inside the cut reports a `shownWidth` under its `boxWidth`, which
 * is the exact reading that condemned a strip on this surface once already.
 * The card carries 18px of dead space at each edge, which is `--space-md` plus
 * its border, so a cut shallower than that reaches neither the name's first
 * glyph nor the trailing glyph cells. Measured at 1920, a 56px cut leaves the
 * three controls of the day at 20, 10 and 0 of 20px.
 *
 * THE CUT THAT MATTERS IS ON THE LEADING EDGE, and it is the one the window
 * shape never had. A window only ever cut a card on its right, where the
 * controls go first and the name survives. With the strip at its end the
 * leftmost card is cut the other way round: measured at 1440, 252 of 356px with
 * its name cut to 64 of 150px and, before this rule, all of the controls live at
 * 20px with the red 삭제 among them.
 *
 * Not drawing the controls is what fixes that; `drive reach` filters on
 * `offsetParent` and would list an `inert` button just the same. `inert` is
 * still here for what it adds beside that, which is taking the card's text out
 * of the accessibility tree and out of selection while part of it is off
 * screen.
 *
 * ONE BOOLEAN AND NOT A SIDE, which is where this differs from the window shape
 * it replaces. That shape rendered the neighbour past each edge as a second copy
 * of a record reachable elsewhere, so a cut card always had a side and the side
 * was worth carrying. Here the card the edge cuts is the record itself, the
 * reader reaches it by scrolling to it, and which edge is doing the cutting
 * changes nothing about what the card may offer. Whether it is cut at all is a
 * figure only the browser has; LayoutShelf.tsx measures it and hands it down.
 *
 * THE GRIP STANDS BEFORE THE NAME IN THE LIST ONLY. `목록 -> 제목 앞쪽에 잡고
 * 움직일 수 있는 손잡이`, and then `그 카드형은 드래그 손잡이 안두면 안돼?
 * 리스트형에만 나타나면 좋겠어.` The card reorders by its long press alone, which
 * no keyboard can make, so a keyboard reader reorders from the list, where the
 * grip answers the up and down arrows.
 *
 * A LAYOUT WHOSE ANALYSIS HAS NOT LANDED IS ON THE SHELF ANYWAY, from the
 * moment its upload ends. It has a name, a size and a GDS, so the ⁝, the
 * download and the can are all here, and the ⁝ offers 파일 정보 alone, which is
 * where such a layout is renamed; it has no extent, no picture and no layers,
 * so the region fact, the preview and the tools that read layers are not.
 * LayoutAnalysisStatus.tsx stands where the picture goes.
 */
/**
 * Where this record stands in a reorder, which LayoutShelf.tsx owns.
 *
 * The gesture is handed in rather than built here, because its handlers belong
 * to the one `useListReorder` the shelf holds for the whole list.
 */
interface RecordPlace {
  readonly index: number;
  readonly dragging: boolean;
  readonly drop: "before" | "after" | undefined;
}

type RecordShape =
  | { readonly view: "cards"; readonly reorder: RecordPlace & { readonly hold: React.HTMLAttributes<HTMLElement> } }
  | { readonly view: "list"; readonly reorder: RecordPlace & { readonly grip: React.ReactNode } };

export default function LayoutRecord({
  record,
  view,
  cut,
  reorder,
}: {
  readonly record: ShelfLayout;
  readonly cut?: boolean;
} & RecordShape) {
  const { t } = useLanguage();
  const { layout, usedBy, rowName, rowTail } = record;
  const shown = displayLayoutName(layout.originalFilename);

  /**
   * The record's few short facts, as one run.
   *
   * THE ROW'S OWN TAIL IS D182'S DEFAULT AND IT IS THE OWNER'S CALL TO
   * REPLACE. Three uploads of one file are the same name, the same size, the
   * same extent and the same picture, so nothing on the card told them apart
   * and a reader could only delete one and see which disappeared. The ladder
   * in lib/beta/unique-names.ts had already found what does tell them apart
   * and was handing it to a screen reader alone: the cans answered to `#9`,
   * `#10` and `#11` while all three headings read `fits`. So the record prints
   * it, first, where it sits closest to the name it qualifies, and only on a
   * record that has one.
   *
   * THE UPLOAD TIME WAS TRIED HERE AND IS THE WRONG FACT, which is worth
   * keeping because it is the obvious answer. `formatLabTime` is minute
   * resolution, so the four uploads in the evidence scene printed one string
   * four times and separated nothing; two readers measured that independently.
   * It also cost sixteen characters on all eleven rows to disambiguate four.
   *
   * THE FLOW COUNT IS A FACT WHEN THERE IS NOTHING TO OPEN, which is D180. A
   * layout nothing uses had a sentence of its own, and in a lined record the
   * rule that puts everything acting on a record in the control column put
   * that sentence under the three glyphs, where it read as their caption and
   * gave every row a second line. It is not a control. It is the same kind of
   * thing as the region, so it stands with it, and the chips
   * listing again already does this with `betaChipsNoSteps`.
   * app/(beta)/layouts/LayoutUsers.tsx keeps the disclosure, which is a
   * control and does belong in that column.
   *
   * Protect each corner separately. The whole region can be wider than
   * the card, leaving the final m of µm on its own under overflow-wrap.
   *
   * THE PATTERN REGION IS THE ONE MEASURED FACT, on the owner's word: 바깥에
   * 나와 있는 파일 크기 문구랑 패턴 크기 문구는 삭제하고, 대신에 "패턴 영역"을
   * 추가해서. It is the number a designer copies into JobMaker's 패턴 불러오기,
   * and lib/beta/layout-extent.ts's `patternRegion` says which box it snaps. The
   * file size and the pattern size are in 파일 정보, and the N형/P형 tone the
   * card used to print is gone at the owner's word, 필요없는 기능이야; the
   * column it read is still written.
   *
   * `RECORD_FACTS` ON THE PARAGRAPH IN BOTH SHAPES, which it was not and which
   * `factRun` made visible rather than caused. Korean does not break inside a
   * word and the browser's default pretends it does, so with every space in the
   * run now non-breaking the card broke `전체 크기` after `크` and left one
   * syllable to start the next line. The break pair that answers that is
   * inherited from `.beta-root` and no longer rides on this class, so what the
   * class still decides is the track placement, which is scoped to
   * `.record-list`: one class stays right in both shapes and the list's wrapper
   * `<div>` goes.
   */
  const region = layout.analysis === "ready" ? patternRegion(layout) : null;
  const facts = (
    <p className={`${RECORD_FACTS} meta`}>
      {[
        rowTail && unbroken(rowTail),
        region && [
          unbroken(t("betaLayoutsPatternRegion")),
          unbroken(`(${region.xmin}, ${region.ymin}) ~`),
          withUnit(`(${region.xmax}, ${region.ymax})`, "µm"),
        ].join(" "),
        usedBy.length === 0 && unbroken(t("betaLayoutsUsedByNone")),
      ].filter(Boolean).join(FACT_SEPARATOR)}
    </p>
  );

  const acts = (
    <>
      {/* The ⁝ that holds 파일 정보, 노광 시간 계산, 레지스트 타입 변환 and 정렬
          마크 추가, before the download, which keeps the one destructive control
          last and puts what reads a layout, or makes a second one out of it,
          beside the download that hands it out. Only 파일 정보 changes this
          record, by its name.

          IN EVERY ANALYSIS STATE, because 파일 정보 is where a layout is renamed
          and a layout still being analysed has a name. LayoutToolsMenu.tsx
          leaves out the rows that read layers until there are layers.

          A CELL COSTS A LONG NAME 28px OF ITS ELLIPSIS BUDGET AND COSTS A SHORT
          NAME NOTHING, measured through `fixtures/shelf-name-budget.mjs` on a
          356px card at 1440 when the card still had four cells: a heading whose
          text wants 681px was given 208px with the four, 236px with the ⁝
          hidden and 320px, the card's whole inner width, with all four hidden.
          The shelf's `flex: 1 1 0` and `text-overflow: ellipsis` absorb the
          difference rather than wrapping. At 400 only the leading card draws
          controls, because every other card is `cut`. The accessible name a
          reader hears is still spelled from the full stored name. */}
      <LayoutToolsMenu layout={layout} subject={rowName} />
      {/* The arrow at the owner's word: 내려받기는 다운로드 아이콘 버튼으로. A
          link and not a button, because what it does is open a URL.

          THE ROW'S NAME AND NOT THE SHOWN ONE, which is D49. Both read the file
          rather than the stored path so a reader hears the record they are on,
          and the two differ only where two records show one name:
          lib/beta/layout-shelf.ts says what `rowName` is. The heading above
          still takes `shown`.

          ABSENT WHILE THE ROW WAITS ON ITS CONVERSION, when there is no GDS of
          this layout's own to hand out yet: lib/beta/layouts.ts's `gdsFileId`. */}
      {layout.gdsFileId === null ? null : (
        <a
          className="icon-btn"
          href={`/api/beta/files/${layout.gdsFileId}`}
          aria-label={`${rowName} · ${t("betaLayoutsDownload")}`}
        >
          <DownloadIcon />
        </a>
      )}
      <DeleteLayoutButton layoutId={layout.id} subject={rowName} />
    </>
  );

  const placed = {
    "data-reorder-row": reorder.index,
    "data-reorder-index": reorder.index,
    "data-dragging": reorder.dragging ? "true" : undefined,
    "data-drop": reorder.drop,
  };

  if (view === "list") {
    return (
      <article className={RECORD} {...placed}>
        {/* D173. The markup reads name, facts, controls, so a screen reader at
            400px hears the facts before the can; D169 had put only the painted
            order right with `order`. The three are grid items in the list's
            tracks, and the grip shares the name's, whose wrapper takes the class
            the list places by. */}
        <div className={`${RECORD_NAME} record-name-run`}>
          {reorder.grip}
          <h2>{shown}</h2>
        </div>
        {facts}
        <div className={RECORD_CONTROLS}>{acts}</div>
        {layout.analysis === "ready" ? null : <LayoutAnalysisStatus layout={layout} subject={rowName} />}
        <LayoutUsers subject={rowName} users={usedBy} />
      </article>
    );
  }

  return (
    <article className={RECORD} inert={cut === true} {...placed} {...reorder.hold}>
      {/* D172: the name takes the record's one voice, and design-system.css's
          ellipsis rule reads `.layout-shelf .record-actions > .record-name`. A
          cut card draws the name alone. */}
      <div className="record-actions">
        <h2 className={RECORD_NAME}>{shown}</h2>
        {cut ? null : acts}
      </div>
      {facts}
      {layout.analysis !== "ready" ? (
        <LayoutAnalysisStatus layout={layout} subject={rowName} />
      ) : layout.previewFileId === null ? (
        <p className="meta">{t("betaLayoutsNoPreview")}</p>
      ) : (
        <LayoutPreview
          fileId={layout.previewFileId}
          className="layout-preview"
          alt={t("betaLayoutsPreviewAlt")}
          ratio={extentRatio(previewBox(layout))}
        />
      )}
      {/* Under the picture rather than above it, because the picture is what the
          card is for and 밑으로 펼쳐서 is where the owner asked the list to go.
          Not on a cut card, because its control is one more thing `drive reach`
          would list at a reduced shown width. */}
      {cut ? null : <LayoutUsers subject={rowName} users={usedBy} />}
    </article>
  );
}
