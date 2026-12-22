"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { CassetteWindow } from "@/lib/beta/cassette";
import { shownMarkers } from "@/lib/beta/alignment-markers";
import {
  bandHolds,
  bandRect,
  canvasBand,
  canvasFrame,
  canvasPointMm,
  chipRect,
  dropPointUm,
  heldMoveUm,
  markerCross,
  placementCentre,
  placementRect,
  xTicks,
  yTicks,
  type CanvasBand,
} from "@/lib/beta/loading-canvas";
import { isTypingTarget, placementKey } from "@/lib/beta/loading-clipboard";
import type { DrawnChip, DrawnJob, DrawnPlacement } from "@/lib/beta/loading-view";
import type { PlacementId } from "@/lib/beta/ebeam-jobs";
import ChipMarkCrosses from "./ChipMarkCrosses";

/**
 * ONE CASSETTE WINDOW, AT 1 mm TO 12 px, WITH EVERY JOB THAT SHOOTS IT.
 *
 * `캔버스는 이 window의 모든 Job 배치를 함께 그립니다. 선택된 Job 것만이
 * 아닙니다. Job끼리 겹치는 것을 피하는 게 한 Job만 보는 것보다 중요하기
 * 때문입니다.` lib/beta/loading-view.ts is where that is enforced; this draws
 * what it answers.
 *
 * IT IS A DROP TARGET AND ITS MARKS ARE CONTROLS.
 * `오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고 (별도의 배치버튼 없음), 배치
 * 후에 그 윈도우 창 안에서 더블클릭해갖고 배치 파라미터들을 정하거든.` So a
 * pointer released over this element places the pattern being dragged where it
 * let go, and a mark inside it opens that placement's parameters on a double
 * click.
 *
 * AND A MARK THAT IS ALREADY HERE CAN BE PICKED UP AGAIN: `윈도우에 배치된 패턴
 * 드래그드롭으로 옮길 수 있게 해주고`. A pattern could be dropped and then only
 * moved by typing two numbers into a popup, which is not how anybody uses the
 * machine this screen rehearses.
 *
 * AND SEVERAL OF THEM CAN BE CARRIED AT ONCE, which is the real tool's own
 * gesture: `그 윈도우에서 패턴 선택을 할 때 해당 Job이 선택되어 있을 경우에만
 * 선택되게 해주고, 클릭 선택도 되고 드래그 영역 선택으로도 선택 가능하게 해줘.
 * 드래그해서 여러 패턴 한꺼번에 이동하는것도 가능하게 해줘.`
 *
 * THREE THINGS ON THIS SCREEN ARE CALLED A SELECTION AND A READER HAS TO BE ABLE
 * TO TELL THEM APART. Which Job is being edited, which mark the keyboard is on,
 * and which patterns are chosen. Each gets a channel of its own and no channel
 * is shared, because two of them drawn the same way is a reader looking at one
 * and reading it as the other:
 *
 *   the Job      stroke weight, 0.12 against 0.06, and a bold letter, both in
 *                that Job's own ink. Every mark of the Job carries it at once.
 *   the keyboard stroke weight again but at 0.35, from the stylesheet's `:focus`
 *                rule, on exactly one mark.
 *   the pick     a wash of the Job's ink INSIDE the shape, which is a channel
 *                nothing else on this drawing uses. It is the right one for the
 *                question the pick answers -- `which of these will move` -- a
 *                question about a set rather than about one shape, and a fill
 *                reads across several shapes at a glance where a border weight
 *                has to be compared edge by edge.
 *
 * So a mark can be all three at once and each is still legible: a thick-stroked,
 * washed, bold letter in the Job's colour.
 *
 * THE PICK BELONGS TO THE Job AND THAT IS WHY IT IS KEYED RATHER THAN CLEARED.
 * `해당 Job이 선택되어 있을 경우에만.` The builder gives this component a `key`
 * of the Job being edited, so changing the Job unmounts the pick along with it.
 * An effect watching the Job id would be a second rule about the same question,
 * which is the mistake `LoadingBuilder`'s own docblock refuses for `selectedJob`,
 * and a filter would leave the set to come back when the reader returned.
 *
 * THE MARKS ARE FOCUSABLE AND ANSWER Enter, and that is not decoration. A double
 * click has no keyboard spelling at all, so a parameters dialog reachable only
 * that way is a dialog a reader without a pointer can never open. Each mark is
 * therefore a `role="button"` with a `tabIndex`, carrying the letter and the Job
 * in its name, and the placement list beside the drawing offers the same dialog
 * behind a pen.
 *
 * NEITHER THE PICK NOR THE BAND HAS A KEYBOARD SPELLING, WHICH IS A DECISION.
 * Enter and Space still open the parameters, unchanged, because a pick a reader
 * cannot then act on is a worse offer than the dialog it replaced: there is no
 * keyboard drag on this drawing and `PlacementMark` says why there are no arrow
 * keys either. What the keyboard has instead is the better path to the same
 * OUTCOME -- the dialog reaches any coordinate at all, to the three decimals of
 * micrometre the owner asked the boxes to keep, one placement at a time -- where
 * every gesture here lands on a multiple of the drag grid. The modifier below is
 * pointer-only for the same reason the drag it feeds is.
 *
 * WHAT IS PICKED ANSWERS Ctrl+C, Ctrl+V AND Delete, and that does not undo the
 * paragraph above: the keys act on a pick a pointer made. `윈도우에서 패턴 누르고
 * Ctrl+C/V, Delete 했을때 복사/붙여넣기, 삭제 가능하도록.` They are heard on the
 * document rather than on this element, because after a band the focus is still
 * on the body, which is the reader the gesture is most for. So the listener
 * steps aside wherever a key is somebody else's: a text box, a select, editable
 * text, an open dialog, and a Ctrl+C over selected page text. A paste picks what
 * it made, so the reader can carry it straight off its source.
 *
 * SO THE ROOT IS A `group` AND IT USED TO BE AN `img`. An image with controls
 * inside it is a contradiction a screen reader resolves by hiding the controls:
 * `role="img"` tells it the subtree is a picture and its contents are not to be
 * walked. The alt sentence survives as this element's own name.
 *
 * THE ARITHMETIC IS NOT HERE. lib/beta/loading-canvas.ts holds the frame, the
 * ruler table, the two rectangle mappings, the drop point, the band's own
 * region and how far a carried group travels, including the one sign change
 * between a window's upward y and SVG's downward one. What is left here is the
 * spelling of elements, the order they are painted in, and which gesture a press
 * belongs to.
 *
 * THE TICKS ARE PAINTED LAST so a chip's pale fill never covers the ruler, which
 * is the old canvas's own ordering and the reason a reader can still read a
 * coordinate off a full window. The alignment crosses go between the chips and
 * the placements, which `JobMarkers` argues for where it is drawn.
 */

/**
 * HOW FAR A POINTER TRAVELS BEFORE A PRESS IS A DRAG, in screen pixels, which is
 * the number every toolkit calls a slop.
 *
 * IT IS NOT A NICETY, IT PROTECTS A TYPED COORDINATE. A placement may sit at
 * `1234.567`, and the grid is the gesture's. Without a slop, the two presses of
 * the DOUBLE CLICK that opens the parameters dialog would each commit a move, so
 * opening the dialog on a precisely placed pattern would destroy the figure the
 * reader opened it to read. Below the slop the gesture writes nothing at all and
 * stays a click.
 *
 * IT GUARDS BOTH GESTURES NOW, and for the band it answers a different question:
 * which of the two meanings a press on the empty drawing had. Under the slop it
 * is a click that clears the pick; over it, it is a region.
 *
 * THE PICK IS NOT UNDER THIS GUARD, and that is deliberate rather than an
 * oversight. The slop exists to keep a double click from WRITING, and a pick
 * writes nothing: it is screen state that the release may or may not turn into a
 * command. A press therefore chooses its mark immediately, so the drag that
 * press begins already knows what it is carrying, and the double click's two
 * clicks both choose the same single mark and leave the set where the first one
 * put it.
 *
 * IT IS IN PIXELS AND NOT IN MICROMETRES on purpose. A micrometre test would
 * pass at the grid's own boundaries, where a hand's jitter of one pixel crosses
 * a grid line and reads as a 100 µm move.
 */
const DRAG_SLOP_PX = 5;

/** How far a group has been carried, which is what the release commits and what the drawing shows. */
interface CarriedBy {
  readonly dxUm: number;
  readonly dyUm: number;
}

/**
 * Placed patterns being carried by hand.
 *
 * `by` BEING NULL IS THE WHOLE STATE MACHINE. Null is armed: the pointer is down
 * on a mark and has not yet travelled a slop, so the gesture is still a click.
 * Set is dragging: it holds how far the group is drawn from where it sits AND
 * what the release writes, which are deliberately one field. A release that
 * recomputed the figure could answer differently from the last frame the reader
 * saw -- the box is re-measured and may be null by then -- and the screen would
 * show one position while the database took another. This way the arrangement
 * that is committed is the arrangement that was on the screen.
 *
 * `ids` IS DECIDED AT THE PRESS AND NOT READ AT THE RELEASE, for the same
 * reason and one more: `setPicked` in the press handler has not landed by the
 * time the release runs, so a set read then would be the set from before the
 * press. What the gesture carries is settled when it starts.
 *
 * `held` IS THE GRABBED MARK'S OWN CENTRE, which is what the grid catches.
 * `heldMoveUm` says why the landing rather than each mark's own centre is what
 * snaps.
 */
interface MarkDrag {
  readonly ids: readonly PlacementId[];
  readonly fromX: number;
  readonly fromY: number;
  readonly held: { readonly centerXUm: number; readonly centerYUm: number };
  readonly by: CarriedBy | null;
}

/**
 * A region being drawn over the drawing to choose patterns with.
 *
 * `band` BEING NULL IS ARMED, exactly as `MarkDrag`'s `by` is, and for the same
 * reason: a press on the drawing is a click until it has travelled a slop. The
 * two meanings it then has are different enough to be worth naming -- a click
 * clears the pick and is also where a pattern dragged out of the list lands --
 * so the state is what says which happened rather than the handler guessing from
 * the distance a second time.
 *
 * `add` IS READ AT THE PRESS BECAUSE A MODIFIER CAN BE LET GO MID-GESTURE. A
 * reader who releases Shift before the mouse button would otherwise have the
 * band replace the set they were adding to.
 */
interface BandDrag {
  readonly fromX: number;
  readonly fromY: number;
  readonly add: boolean;
  readonly band: CanvasBand | null;
}

const NOTHING_PICKED: ReadonlySet<PlacementId> = new Set();

/** What the keys do to the picked placements; the builder holds the clipboard because it outlives this drawing. */
export interface PlacementKeys {
  readonly copy: (ids: readonly PlacementId[]) => void;
  /** Answers the placements the paste made, which become the pick. */
  readonly paste: () => Promise<readonly PlacementId[]>;
  readonly remove: (ids: readonly PlacementId[]) => Promise<void>;
}

/**
 * Shift, Control or Command, any of the three, meaning add to what is already
 * picked.
 *
 * THREE KEYS FOR ONE MEANING, which is a choice about who has to remember
 * something. Shift extends in most lists and Control or Command toggles one
 * member in most canvases, and there is no ordering on this drawing for the
 * first of those to extend ALONG, so toggling is the only thing either could
 * mean here. Accepting all three costs one expression and means a reader coming
 * off any other tool is right the first time, where picking one would make the
 * other two do nothing with no way to find out why.
 */
function adds(event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean {
  return event.shiftKey || event.ctrlKey || event.metaKey;
}

function toggled(held: ReadonlySet<PlacementId>, id: PlacementId): ReadonlySet<PlacementId> {
  const next = new Set(held);
  if (!next.delete(id)) next.add(id);
  return next;
}

export default function WindowCanvas({
  win,
  chips,
  jobs,
  onDrop,
  onMovePlacements,
  onOpenPlacement,
  keys,
}: {
  readonly win: CassetteWindow;
  readonly chips: readonly DrawnChip[];
  /** Every Job in this window, selected or not. A caller cannot pass a filtered list without saying so at the call site. */
  readonly jobs: readonly DrawnJob[];
  /** Where a pointer let go over the drawing, in the window's own micrometres. */
  readonly onDrop: (at: { readonly centerXUm: number; readonly centerYUm: number }) => void;
  /**
   * How far a group of marks already on the drawing was carried, or null in a
   * loading this reader may not edit.
   *
   * NULL RATHER THAN A FLAG BESIDE A HANDLER, so there is no state where the
   * drawing believes it may move a mark and has nothing to move it with. No
   * gesture starts at all when this is null -- not the drag, not the pick and
   * not the band -- which is what keeps a read-only reader from watching
   * patterns follow their pointer and then spring back, and from building a
   * selection whose only purpose is to feed a command they cannot send.
   */
  readonly onMovePlacements:
    | ((ids: readonly PlacementId[], by: CarriedBy) => void)
    | null;
  readonly onOpenPlacement: (id: PlacementId) => void;
  /** Null where nothing may be written, like `onMovePlacements`, and then no key is taken. */
  readonly keys: PlacementKeys | null;
}) {
  const { t } = useLanguage();
  const frame = canvasFrame(win);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<MarkDrag | null>(null);
  const [band, setBand] = useState<BandDrag | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<PlacementId>>(NOTHING_PICKED);

  /**
   * The patterns a gesture may choose, which is the Job being edited and nothing
   * else. `해당 Job이 선택되어 있을 경우에만 선택되게 해주고.`
   */
  const editing = jobs.find((job) => job.selected) ?? null;

  /**
   * The pick, less anything that has stopped being a placement of this Job.
   *
   * A ROW CAN LEAVE UNDER THE SET. The placement list beside the drawing deletes
   * one, and a stale id would then refuse every later group move whole, because
   * `movePlacements` answers not_found for an id that names no row and refuses
   * the batch with it. Filtering on read is one expression; the alternative is a
   * second rule somewhere else about when the set is pruned.
   */
  const chosen =
    editing === null
      ? []
      : editing.placements.filter((placement) => picked.has(placement.id));

  useEffect(() => {
    if (keys === null || editing === null) return;
    const ids = editing.placements
      .filter((placement) => picked.has(placement.id))
      .map((placement) => placement.id);
    function onKey(event: KeyboardEvent) {
      const action = placementKey(event);
      if (action === null || event.defaultPrevented) return;
      if (isTypingTarget(event.target instanceof Element ? event.target : null)) return;
      if (document.querySelector("dialog[open]") !== null || keys === null) return;
      if (action === "paste") {
        event.preventDefault();
        if (event.repeat) return;
        void keys.paste().then((made) => {
          if (made.length > 0) setPicked(new Set(made));
        });
        return;
      }
      if (ids.length === 0) return;
      if (action === "copy") {
        if (!(window.getSelection()?.isCollapsed ?? true)) return;
        event.preventDefault();
        keys.copy(ids);
        return;
      }
      event.preventDefault();
      if (event.repeat) return;
      setPicked(NOTHING_PICKED);
      void keys.remove(ids);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, editing, picked]);

  /**
   * Both gestures follow the pointer from here, and each asks the library its
   * own question.
   *
   * THE DRAG ASKS HOW FAR THE POINTER HAS TRAVELLED and not where it is, which
   * is the defect the owner met in the gesture this replaces: `현재 배치된
   * 위치에서 출발하는게 아닌것같어.` `heldMoveUm`'s own block holds the measured
   * figures. The band asks for the pointer's position, unsnapped, because a
   * region is not a coordinate anything is stored at.
   */
  function moveTo(clientX: number, clientY: number) {
    const box = svg.current?.getBoundingClientRect();
    if (box === undefined) return;

    if (drag !== null) {
      if (drag.by === null && travelledUnderSlop(drag, clientX, clientY)) return;
      const carrying = drag.ids.flatMap((id) => {
        const placement = editing?.placements.find((candidate) => candidate.id === id);
        return placement === undefined ? [] : [placement];
      });
      setDrag({
        ...drag,
        by: heldMoveUm(
          win,
          box,
          { clientX: drag.fromX, clientY: drag.fromY },
          { clientX, clientY },
          drag.held,
          carrying,
        ),
      });
      return;
    }

    if (band !== null) {
      if (band.band === null && travelledUnderSlop(band, clientX, clientY)) return;
      setBand({
        ...band,
        band: canvasBand(
          canvasPointMm(win, box, band.fromX, band.fromY),
          canvasPointMm(win, box, clientX, clientY),
        ),
      });
    }
  }

  /**
   * The release, measured against this element's own box.
   *
   * `onPointerUp` AND NOT `onDrop`, because the gesture is pointer events, which
   * PatternList.tsx says. Not because a synthetic mouse cannot make `drop`: it
   * can, measured on 2026-12-17.
   *
   * THREE GESTURES END HERE AND THE STATE SAYS WHICH. A group being carried
   * writes; a band chooses; neither being in flight means the pointer went down
   * somewhere else, which is the pattern list, and that release is a drop. The
   * caller is never handed an ending it would have to work out the meaning of.
   */
  function release(clientX: number, clientY: number) {
    if (drag !== null) {
      setDrag(null);
      // A press that never travelled a slop is a click, and a click here is half
      // of the double click that opens the parameters. It has already chosen its
      // mark; writing nothing is the whole of what is left for this case to do.
      if (drag.by !== null) onMovePlacements?.(drag.ids, drag.by);
      return;
    }

    if (band !== null) {
      setBand(null);
      const region = band.band;
      if (region !== null) {
        const caught = (editing?.placements ?? []).filter((placement) =>
          bandHolds(region, placement),
        );
        setPicked(
          band.add
            ? new Set([...picked, ...caught.map((placement) => placement.id)])
            : new Set(caught.map((placement) => placement.id)),
        );
        return;
      }
      // A press on the empty drawing that stayed a click. `빈 곳 누르기` is the
      // pointer's way out of a selection, and it is the one a hand reaches for
      // first, which is why it clears rather than needing a key. A modifier says
      // the reader is adjusting a set rather than leaving it.
      if (!band.add) setPicked(NOTHING_PICKED);
    }

    const at = pointAt(clientX, clientY);
    if (at === null) return;
    onDrop(at);
  }

  /**
   * A press on one of the Job's own marks, which chooses before it carries.
   *
   * A PLAIN PRESS ON A MARK THAT IS NOT PICKED REPLACES THE SET, AND ON ONE THAT
   * IS LEAVES IT ALONE. Replacing rather than toggling is what every drawing tool
   * does, and here it also settles the question of where a click ends and a
   * double click begins without a timer: both clicks of a double click choose the
   * same single mark, so the set is identical before and after and the dialog
   * opens over a pick that never flickered. Toggling on a plain press would pick
   * on the first click and unpick on the second, which is a wrong end state as
   * often as a right one.
   *
   * Leaving a picked mark's set alone is what makes a group draggable: after
   * choosing three, pressing any one of the three plainly carries all three.
   *
   * A MODIFIER PRESS ADJUSTS AND CARRIES NOTHING. The alternative is a gesture
   * that can remove the very mark it is about to drag by, which has no sensible
   * answer. Press again without the modifier to carry what is now picked.
   */
  function press(placement: DrawnPlacement, clientX: number, clientY: number, add: boolean) {
    if (add) {
      setPicked(toggled(picked, placement.id));
      return;
    }
    // Pressing a mark that is already chosen leaves the set exactly as it is,
    // rather than writing an equal one: a fresh Set is a new object, so React
    // would re-render the whole drawing for a press that changed nothing.
    const carrying = picked.has(placement.id) ? chosen : [placement];
    if (!picked.has(placement.id)) setPicked(new Set([placement.id]));
    setDrag({
      ids: carrying.map((mark) => mark.id),
      fromX: clientX,
      fromY: clientY,
      held: placement,
      by: null,
    });
  }

  /** Where a pattern coming out of the list lands, which is the one gesture whose cursor IS the centre. */
  function pointAt(clientX: number, clientY: number) {
    const box = svg.current?.getBoundingClientRect();
    return box === undefined ? null : dropPointUm(win, box, clientX, clientY);
  }

  return (
    <svg
      ref={svg}
      className="loading-canvas"
      viewBox={frame.viewBox}
      width={frame.widthPx}
      height={frame.heightPx}
      role="group"
      aria-label={`${t("betaLoadingCanvasAlt")} ${t("betaLoadingCanvasDropTarget")}`}
      data-moving={drag !== null && drag.by !== null ? "true" : undefined}
      data-banding={band !== null && band.band !== null ? "true" : undefined}
      data-chosen={chosen.length === 0 ? undefined : String(chosen.length)}
      onPointerDown={(event) => {
        // A press that began on a mark stopped propagating, so reaching this is
        // itself the fact that the press was on the empty drawing.
        if (onMovePlacements === null || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setBand({ fromX: event.clientX, fromY: event.clientY, add: adds(event), band: null });
      }}
      onPointerMove={(event) => moveTo(event.clientX, event.clientY)}
      onPointerUp={(event) => release(event.clientX, event.clientY)}
      onPointerCancel={() => {
        setDrag(null);
        setBand(null);
      }}
      onKeyDown={(event) => {
        /* ESCAPE REACHES THIS FROM A FOCUSED MARK AND FROM NOWHERE ELSE, which
           is as far as it is worth taking. A press on a mark focuses it in
           Chromium without matching `:focus-visible`, which the stylesheet's own
           block records, so the reader who has just chosen a pattern is exactly
           the reader this covers. After a BAND the focus is still on the body and
           this never fires; the way out there is the empty-space click, which is
           the gesture a hand reaches for first and which is a pointer away.
           Making the root focusable to close that gap would put the whole drawing
           in the tab order, which this file deliberately spends on the marks, and
           a document-level listener would also eat the Escape that closes the
           parameters dialog and take the reader's selection with it. */
        if (event.key !== "Escape" || picked.size === 0) return;
        event.stopPropagation();
        setPicked(NOTHING_PICKED);
      }}
    >
      <rect
        x={frame.leftMm}
        y={frame.topMm}
        width={frame.widthMm}
        height={frame.heightMm}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.15}
      />
      {chips.map((chip) => {
        const box = chipRect(win, chip);
        return (
          <g key={`chip-${chip.id}`}>
            <rect x={box.x} y={box.y} width={box.width} height={box.height} fill={chip.fill} />
            {/* Inside its own top-left corner, which is where a chip's name goes
                on the machine's screen. `hanging` so the glyph sits under the
                edge rather than across it. */}
            <text x={box.x + 0.4} y={box.y + 1} fontSize={1} dominantBaseline="hanging">
              {chip.name}
            </text>
          </g>
        );
      })}
      {/* THE MARKERS GO OVER THE CHIPS AND UNDER THE PLACEMENTS. A cross is a
          reference frame rather than content: it has to be visible over a chip's
          pale fill, and a pattern dropped on top of one has to be visible over
          it.

          AND ONLY THE SELECTED JOB'S, WHICH IS THE ONE PLACE THIS DRAWING DOES
          NOT SHOW EVERY JOB AT ONCE. The rule above it -- every Job's placements
          together, `Job끼리 겹치는 것을 피하는 게 한 Job만 보는 것보다 중요하기
          때문입니다` -- is an argument about COLLISION: two patterns in one window
          must not be allowed to overlap unseen. Markers collide with nothing.
          They are not exposed, and two Jobs sharing one set of marks means two
          identical crosses at one coordinate rather than a conflict to spot.

          MEASURED, BECAUSE THE FIRST VERSION DREW THEM ALL. Shot at 1440 with
          two Jobs on window B, one carrying all four markers and one the default
          pair: at P and Q the second Job's amber cross painted exactly over the
          first's red one and only the amber was visible, so the drawing said
          Job1 had R and S alone and Job2 had P and Q alone. Both statements are
          false, and nothing about the stack told a reader to doubt them. */}
      {jobs
        .filter((job) => job.selected)
        .map((job) => (
          <JobMarkers key={`markers-${job.id}`} job={job} />
        ))}
      {/* Its placements' chip marks, under the same two rules: over the chips,
          under the placements, and the selected Job's alone. */}
      {jobs
        .filter((job) => job.selected)
        .map((job) => (
          <ChipMarkCrosses key={`chip-marks-${job.id}`} job={job} />
        ))}
      {jobs.flatMap((job) =>
        job.placements.map((placement) => (
          <PlacementMark
            key={`placement-${placement.id}`}
            job={job}
            placement={placement}
            carriedBy={drag !== null && drag.ids.includes(placement.id) ? drag.by : null}
            picked={job.selected && picked.has(placement.id)}
            onPress={
              // ONLY THE SELECTED JOB'S MARKS ANSWER A POINTER, which is the
              // division the placement list already makes: `a coordinate is an
              // edit, and an edit belongs to the Job the radio holds`. Every
              // Job's patterns are drawn so a reader can see what they would
              // collide with, and they overlap heavily, so a gesture that took
              // whichever mark was painted last would act on another Job's
              // pattern on the way to one's own. A mark of a Job that is not
              // selected also opens no dialog on a double click, because the
              // list the dialog is drawn from holds only the selected Job's.
              onMovePlacements === null || !job.selected
                ? null
                : (clientX, clientY, add) =>
                    press(placement, clientX, clientY, add)
            }
            onOpen={() => onOpenPlacement(placement.id)}
          />
        )),
      )}
      {band === null || band.band === null ? null : (
        <rect className="loading-band" {...bandRect(band.band)} />
      )}
      {xTicks(win).map((tick) => (
        <g key={`x-${tick.edge}-${tick.mm}`}>
          <line
            x1={tick.mm}
            y1={tick.edgeMm}
            x2={tick.mm}
            y2={tick.edgeMm + tick.inward * tick.innerMm}
            stroke="#888"
            strokeWidth={tick.innerStroke}
            strokeDasharray="0.4 0.35"
          />
          {tick.outerMm === 0 ? null : (
            <>
              <line
                x1={tick.mm}
                y1={tick.edgeMm}
                x2={tick.mm}
                y2={tick.edgeMm - tick.inward * tick.outerMm}
                stroke="currentColor"
                strokeWidth={tick.outerStroke}
              />
              <text
                x={tick.mm}
                y={tick.edgeMm - tick.inward * (tick.outerMm + 0.9)}
                fontSize={0.8}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="currentColor"
                opacity={0.7}
              >
                {tick.label}
              </text>
            </>
          )}
        </g>
      ))}
      {yTicks(win).map((tick) => (
        <line
          key={`y-${tick.mm}`}
          x1={frame.leftMm}
          y1={tick.mm}
          x2={frame.leftMm + tick.innerMm}
          y2={tick.mm}
          stroke="#888"
          strokeWidth={tick.innerStroke}
          strokeDasharray="0.4 0.35"
        />
      ))}
    </svg>
  );
}

/** Whether a press is still a click, which is the one question both gestures ask the same way. */
function travelledUnderSlop(
  from: { readonly fromX: number; readonly fromY: number },
  clientX: number,
  clientY: number,
): boolean {
  return Math.hypot(clientX - from.fromX, clientY - from.fromY) < DRAG_SLOP_PX;
}

/**
 * One Job's alignment crosses.
 *
 * THEY ARE NOT CONTROLS, WHICH IS THE WHOLE DIFFERENCE FROM `PlacementMark`. A
 * placement is dragged, double-clicked and reached by Tab, because a reader
 * positions one by hand; a marker is set in the Job's own popup and drawn here.
 * So this is a `role="img"` with every cross named in one label, rather than four
 * stops in the tab order that open nothing.
 *
 * WHICH IS NOT THE CONTRADICTION THE FILE'S OWN DOCBLOCK REFUSES. That paragraph
 * is about the ROOT: an `img` there hid the placement marks, which are controls.
 * Nothing inside this group is a control, so the subtree a screen reader skips
 * holds nothing it could have reached, and the one label is the whole of what
 * there is to say.
 *
 * THE INK IS THE JOB'S, which is how the crosses say whose they are now that
 * only one Job's are drawn: they match the colour that Job's placements and its
 * radio already carry. There is no selected-versus-not weight on them, because
 * the unselected ones are not on the drawing to tell apart. Nor does the stroke
 * carry anything: it is already clamped to the drawing's finest line --
 * `markerCross` says why 5 µm cannot be drawn to scale -- so bending it again
 * would leave nothing on screen that is the marker's own width.
 */
function JobMarkers({ job }: { readonly job: DrawnJob }) {
  const { t } = useLanguage();
  const shown = shownMarkers(job.markers);

  return (
    <g
      role="img"
      aria-label={`${job.name} · ${t("betaLoadingMarkers")} ${shown
        .map((marker) => marker.letter)
        .join(", ")}`}
    >
      {shown.map((marker) => {
        const cross = markerCross(job.markers, marker.at);
        return (
          <g key={marker.letter}>
            <line
              x1={cross.x - cross.armMm}
              y1={cross.y}
              x2={cross.x + cross.armMm}
              y2={cross.y}
              stroke={job.accent}
              strokeWidth={cross.strokeMm}
            />
            <line
              x1={cross.x}
              y1={cross.y - cross.armMm}
              x2={cross.x}
              y2={cross.y + cross.armMm}
              stroke={job.accent}
              strokeWidth={cross.strokeMm}
            />
            <text
              x={cross.letterX}
              y={cross.letterY}
              fontSize={0.9}
              dominantBaseline="auto"
              fill={job.accent}
            >
              {marker.letter}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/**
 * One placed pattern in the drawing, and the control that opens its parameters.
 *
 * THE HIT AREA IS THE RECTANGLE WHERE THERE IS ONE AND A DISC WHERE THERE IS NOT.
 * A pattern whose chip carries no drawing has no frame -- lib/beta/pattern-frame.ts
 * answers null for it -- so it is its letter at its coordinate and claims no
 * extent. A letter alone is about 1.4 mm of glyph, which at this
 * scale is 17 px and is not a target anybody hits twice in a row, so an invisible
 * disc stands behind it. The rectangle needs none: it is already the pattern's own
 * size.
 *
 * A MARK OF A JOB THAT IS NOT BEING EDITED TAKES NO POINTER AT ALL, AND THAT IS A
 * MEASURED FIX RATHER THAN TIDYING. These rectangles are `fill="transparent"`,
 * which is painted for hit-testing where `fill="none"` is not, and a 21 mm pattern
 * covers 42% of a 50 mm window, so they lie over one another several deep.
 * Measured on the unit 240 scene at 1440 against the previous build: a press
 * aimed at the selected Job's own pattern landed on another Job's rectangle,
 * which has no handler, and NOTHING HAPPENED -- no drag, no focus, no refusal.
 * The gesture simply did not exist at that point on the drawing. `pointer-events`
 * is the honest answer, because a mark that cannot be picked, cannot be carried
 * and opens no dialog is ink. It keeps its place in the tab order and its name,
 * which is the only account another Job's pattern gives of itself: the placement
 * list beside the drawing holds the selected Job's alone.
 *
 * THERE IS NO ARROW-KEY MOVE, AND THAT IS A DECISION RATHER THAN AN OMISSION.
 * The dialog behind Enter is the keyboard's way to move a placement, and it is
 * the BETTER way rather than a consolation: it reaches any coordinate at all,
 * including the three decimals of micrometre the owner asked the boxes to keep,
 * where arrows can only ever land on multiples of the drag grid. Arrows would
 * also have to swallow the keys that scroll `.loading-canvas-scroll`, which is
 * the container this drawing sits in, so a reader who tabbed onto a mark could
 * no longer scroll the drawing with the keyboard. Measured: the walk reaches the
 * first mark on 42 Tabs and Enter opens the dialog, so the path exists and is
 * short enough to be real.
 *
 * THE DISC CARRIES A STROKE OF ZERO WIDTH, WHICH IS NOT THE SAME AS NO STROKE.
 * Focus is shown by the stylesheet raising `stroke-width` on whichever shape is
 * here, and a width on a shape with no stroke colour paints nothing, so a
 * letterless placement would be the one mark a reader could focus and not see.
 * The colour is the Job's, like the rectangle's, so the ring says whose pattern
 * it is at the moment it appears.
 *
 * THE PICK IS A FILL AND NOT A WEIGHT, which the file's own docblock argues for:
 * focus already owns the stroke, and a reader cannot be asked to tell two
 * thicknesses apart across six shapes at once. `fillOpacity` is low enough that
 * the chip's own tint and the pattern's edges both still read through it, which
 * matters most on the 40 mm pattern whose rectangle is four fifths of the window.
 */
function PlacementMark({
  job,
  placement,
  carriedBy,
  picked,
  onPress,
  onOpen,
}: {
  readonly job: DrawnJob;
  readonly placement: DrawnPlacement;
  /** How far this mark is being carried right now, or null when it is sitting still. */
  readonly carriedBy: CarriedBy | null;
  readonly picked: boolean;
  /** Takes the press that chooses this mark and may begin a drag, or null for a mark a pointer may not touch. */
  readonly onPress: ((clientX: number, clientY: number, add: boolean) => void) | null;
  readonly onOpen: () => void;
}) {
  const { t } = useLanguage();
  // Drawn where the pointer has it, which is also what the release will commit.
  const shown =
    carriedBy === null
      ? placement
      : {
          centerXUm: placement.centerXUm + carriedBy.dxUm,
          centerYUm: placement.centerYUm + carriedBy.dyUm,
        };
  const centre = placementCentre(shown);
  const box = placement.frame === null ? null : placementRect(shown, placement.frame);

  return (
    <g
      className={job.selected ? "loading-mark" : "loading-mark loading-mark-other"}
      role="button"
      tabIndex={0}
      aria-label={`${placement.letter} · ${job.name} · ${t("betaLoadingEditPlacement")}`}
      data-moving={carriedBy === null ? undefined : "true"}
      data-picked={picked ? "true" : undefined}
      onPointerDown={(event) => {
        if (onPress === null || event.button !== 0 || !event.isPrimary) return;
        // THE PRESS STOPS HERE, so the root does not also read it as the start of
        // a selection band. Only this one event: the moves and the release still
        // bubble to the root, which is where both gestures are driven from.
        event.stopPropagation();
        // IT CAPTURES THE POINTER, AND `PatternList` DELIBERATELY DOES NOT.
        // That file's own comment records why: a captured pointer retargets
        // every later event to the capturing element, so the row capturing it
        // stole the release from the drawing and both measured drops landed at
        // the window's centre. The difference is where the gesture ENDS. That
        // one crosses two columns and has to be released on the drawing; this
        // one begins and ends inside the same `<svg>`, so a retargeted release
        // still fires on this `<g>` and still bubbles to the root's own
        // handler. What capture buys here is the release that happens when the
        // pointer has left the drawing, which without it never arrives at all
        // and leaves a mark stuck to the cursor.
        event.currentTarget.setPointerCapture(event.pointerId);
        onPress(event.clientX, event.clientY, adds(event));
      }}
      onDoubleClick={onOpen}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
      }}
    >
      {box === null ? (
        <circle
          cx={centre.x}
          cy={centre.y}
          r={1.4}
          fill={picked ? job.accent : "transparent"}
          fillOpacity={picked ? 0.25 : undefined}
          stroke={job.accent}
          strokeWidth={0}
        />
      ) : (
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill={picked ? job.accent : "transparent"}
          fillOpacity={picked ? 0.18 : undefined}
          stroke={job.accent}
          strokeWidth={job.selected ? 0.12 : 0.06}
        />
      )}
      {/* A SOLID DISC UNDER THE LETTER IS WHAT MAKES A PICK COUNTABLE, and the
          wash above is not, which I learned by looking rather than by reasoning.
          A pattern is 21mm across in a 50mm window, so these rectangles lie three
          and four deep over a chip that is itself pale red, and an 18% red fill on
          two of them reads as one slightly darker region whose darkest part is
          where the two OVERLAP. The frame showed something had changed and would
          not say which two patterns it was.

          THE DISC ALSO SITS ON THE POINT THE RULE TESTS. A band catches a mark by
          its centre and a move moves that centre, so the one pixel that decides
          both is the one now carrying the ink. The letter reverses out in
          whichever of black or white reads on that Job's own accent, which
          `jobAccentInk` computes and whose docblock holds the two measurements
          that sent me there. */}
      {picked ? (
        <circle cx={centre.x} cy={centre.y} r={1.15} fill={job.accent} />
      ) : null}
      <text
        x={centre.x}
        y={centre.y}
        fontSize={1.4}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={picked ? job.accentInk : job.accent}
        fontWeight={job.selected ? "bold" : "normal"}
      >
        {placement.letter}
      </text>
    </g>
  );
}
