"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { analysisInProgress } from "@/lib/beta/layout-analysis-state";
import { RECORD_LIST } from "@/lib/beta/record-shape";
import {
  cardIsWhole,
  rememberLayoutView,
  WHOLE_CARD_RATIO,
  type LayoutView,
  type ShelfLayout,
} from "@/lib/beta/layout-shelf";
import type { LayoutEntry } from "@/lib/beta/layouts";
import { reorderedBy } from "@/lib/beta/loading-view";
import { CardsIcon, ChevronLeftIcon, ChevronRightIcon, ListIcon } from "../glyphs";
import ReorderHandle from "../loadings/ReorderHandle";
import { useListReorder } from "../loadings/useListReorder";
import { useStripPlace } from "../useStripPlace";
import LayoutRecord from "./LayoutRecord";
import LayoutUpload from "./LayoutUpload";
import { LAYOUT_RULES_ANCHOR } from "../slots/notices/layout-rules-anchor";
import { ShelfLayoutsContext } from "./MadeLayoutTitle";

/**
 * The shelf of layouts, and the one row of chrome that drives it.
 *
 * 레이아웃은 기본적으로 카드형으로 해서 가로나열. "<", ">" 버튼으로 레이아웃
 * 카드들 왔다갔다 할 수 있음.
 *
 * A SNAP STRIP AND NOT A WINDOW, which is the decision the whole shape turns on
 * and which the owner made by looking at both: A안 좋은데. Four shapes before it
 * each rendered a fixed count of cards and let the server pick the count, and
 * 보여주는 카드 개수를 고정해야 하는 이유가 뭐야? 스와이퍼 쓰는 경우에 가변적으로
 * 변하는 경우 많잖아 is the question that ended them. Every card is in the
 * document on the first byte, the strip snaps by one card, and however many fit
 * at the reader's width is how many he sees. There is no count in any language
 * on either side.
 *
 * WHAT THE EARLIER SHAPE WAS DEFENDING, and how this keeps it. A strip is the
 * build this surface has already shipped and been caught by: `drive reach`
 * measured four of six nav destinations at zero shown width, every one of them
 * still tabbable, with the document reporting no overflow at all because
 * `scrollbar-width: none` leaves the document exactly as wide as the window. The
 * window shape answered that by construction, since a card off screen was not in
 * the document. This one answers it with two things instead: Tab into an
 * off-screen card scrolls it fully into view before the focus ring is shown, and
 * a card the edge cuts draws no controls at all. The first is the browser's and
 * survives `overflow-x: hidden`, measured on the baseline at 0 to 2361 at 1440
 * and 0 to 3258 at 400. design-system.css holds what the snap costs the second.
 *
 * It no longer answers it with a scrollbar. The strip draws none, and what says
 * the row continues is the arrow, which is in the document exactly while its own
 * direction still travels. design-system.css says why the bar went and what a
 * touch reader pays for it.
 *
 * WHERE THE CHOSEN VIEW IS REMEMBERED, and it is remembered across a reload: in
 * a `layoutView` cookie, written here and read by the page on the server. The
 * shape is a standing preference rather than a gesture, so a designer who works
 * from the list should not re-press this button every morning. The server
 * renders the chosen shape, which is why there is no flash of cards before the
 * list, and the same state lives in React beside the cookie so a press costs no
 * round trip. That second half is components/LanguageContext.tsx's pattern and
 * not BetaThemeToggle.tsx's: the theme has to go back to the server because the
 * whole document is drawn from it, and this draws one section.
 *
 * The reader's place along the strip is not remembered, and the difference is
 * the point. Which shape you read in is a preference. Where you had got to is a
 * position in one sitting, and a place restored onto a list that has changed
 * underneath it is worse than starting at the front.
 *
 * THE LIST IS NOT A STRIP. A reader asks for the list to scan thirty names, and
 * a horizontal row with arrows is the card shape's answer to a problem the list
 * does not have. So the arrows and the position are card-view chrome and are not
 * rendered beside the list; nothing focusable disappears under a press, because
 * the press that changes the shape lands on the toggle and the toggle stays.
 *
 * THE TRAVEL IS A SCROLL AND NOT AN ANIMATION. "<" ">" 버튼 눌렀을 시
 * 애니메이션으로 넘어갔으면 좋겠음. The window shape keyed a grid on its cursor
 * so a keyframe could run on a fresh element, and carried a separate box to clip
 * that keyframe because an element's own overflow does not clip its own
 * transformed box. None of that exists here: nothing remounts, the cards never
 * move, and what the press changes is the scroll offset.
 *
 * THE ARROWS FLOAT OVER THE CARDS AND COST THE ROW NO WIDTH. 화살표 버튼은 좀
 * 더 큰 모서리둥근사각형에 넣고 레이아웃 카드 위에 오버레이로 뜨게 해서 레이아웃
 * 카드 영역이 더 넓은 곳에서 보이게. Two shapes before this one each put the
 * leftover width somewhere the reader could see it: first in trailing white past
 * the third card, then in two arrow tracks that pushed the row to the middle of
 * its own column. An arrow out of flow takes neither, and here there is no
 * leftover left to place: the strip is as wide as its column at every width and
 * the cards fill it from the leading edge.
 *
 * THE DESIGNER SETS THE ORDER. `카드-> 꾹 눌러서 드래그 이동, 목록 -> 제목
 * 앞쪽에 잡고 움직일 수 있는 손잡이 만들기.` One `useListReorder` serves both
 * shapes, along the row for cards and down the column for the list, and every
 * move sends the whole order; lib/beta/layouts.ts's `setLayoutOrder` says what
 * the server does with it. The cards move at once and the page reads the stored
 * order back after the write lands, so a drop does not jump back for the length
 * of a round trip.
 *
 * A HELD CARD NEAR EITHER END OF THE STRIP MOVES THE STRIP ONE CARD AT A TIME,
 * because no gesture scrolls it, and without that a card could only ever be
 * dropped among the cards already in view.
 */

/**
 * Named once so the two arrows and the track cannot drift apart.
 *
 * Beside the screen reader, `drive reach`'s carrier clause reads this link to
 * find the control that stands in for the scrollbar the strip no longer draws.
 */
const STRIP_ID = "layout-shelf-track";

/**
 * Which cards the column is showing whole.
 *
 * A CUT CARD OFFERS NOTHING TO PRESS, which the window shape did on the server
 * because it chose where its edge fell. A strip's edge is wherever the column
 * ends, so the only thing that knows is the browser.
 *
 * What it buys is one state the window never had, where the shelf's end cuts a
 * card on its leading edge and leaves a live delete beside a name nobody can
 * read. LayoutRecord.tsx holds that measurement, and this hook is only how the
 * card is told.
 *
 * AN OBSERVER AND NOT A SCROLL-DRIVEN TIMELINE. A `view(inline)` timeline was
 * tried and gets the last card wrong: the final card's three controls faded to
 * 0.45, 0.28 and 0.11 while the card was fully on screen, because the timeline's
 * range does not end where the scrollport does.
 *
 * Keyed on the ids `records` is already keyed on, so a reorder or a delete
 * cannot leave this naming a card that is not there.
 */
function useWholeCards(track: HTMLDivElement | null, records: readonly ShelfLayout[]) {
  /**
   * EVERY CARD UNTIL THE BROWSER SAYS OTHERWISE, which is the one guess here
   * that is right where a reader can see it. The server renders this too and
   * cannot measure a column it is not looking at, so starting from the empty set
   * would send HTML in which no card has a pen, a download or a can, and then
   * grow them a frame after hydration on every card on screen. That is the pop
   * the fixed count was defending against, arriving from the other side.
   *
   * Starting from all of them is wrong only for the cards the column is cutting,
   * and all but one of those is off screen, so what the first frame overstates
   * is the controls on the single card at the edge.
   */
  const [whole, setWhole] = useState<ReadonlySet<number>>(() => new Set(records.map((r) => r.layout.id)));

  useEffect(() => {
    const el = track;
    if (!el) return;
    // The track's children are what `records.map` rendered, in that order, in
    // the commit this effect runs after, so the two are one list read twice and
    // the index is the join. A `data-` attribute would be a second spelling of
    // an identity both sides already hold.
    const cards = [...el.children].map((node, index) => ({ node, id: records[index].layout.id }));
    const seen = new Map<Element, number>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target, entry.intersectionRatio);
        setWhole((was) => {
          const next = new Set<number>();
          for (const card of cards) {
            if (cardIsWhole(seen.get(card.node) ?? 0)) next.add(card.id);
          }
          // A smooth scroll crosses the threshold several times per press, so a
          // new set per crossing would re-render ten cards to say the same
          // thing.
          if (was.size === next.size && [...next].every((id) => was.has(id))) return was;
          return next;
        });
      },
      // Zero as well as the figure, so a card leaving the column entirely is a
      // crossing this hears about rather than one it has to infer.
      { root: el, threshold: [0, WHOLE_CARD_RATIO] },
    );
    for (const card of cards) watch.observe(card.node);
    return () => watch.disconnect();
  }, [track, records]);

  return whole;
}

/**
 * 2 s. A 13 KB test layout analyzes in about 0.6 s, measured, so a small
 * upload's card turns into its picture within one tick of landing; the owner's
 * largest takes 106 s, which is about fifty reads of a page that answers from
 * SQLite.
 */
const ANALYSIS_POLL_MS = 2000;

/**
 * Reads the page again while any layout on it is still in the analysis queue,
 * and stops once none is. A failed card does not count: nothing changes it
 * until the reader presses something, and that press refreshes on its own.
 *
 * `router.refresh()` AND NOT A STATUS ROUTE, because the page's own server read
 * is already what draws a ready card, its preview and its extent included. A
 * route answering states would be a second reader of the same rows and the card
 * would still need this read to draw what changed. Next's use-router docs say
 * a refresh merges the new payload "without losing unaffected client-side React
 * (e.g. `useState`) or browser state", so a rename box being typed in or an
 * open dialog survives one.
 *
 * 정렬 마크 추가 and 레지스트 타입 변환 hear their new layout's answer through
 * the same read: `ShelfLayoutsContext` hands them these records. Their own
 * refresh after 확인 brings the new row in unfinished, which is what starts
 * this polling.
 */
function useRefreshWhileAnalyzing(analyzing: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!analyzing) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ANALYSIS_POLL_MS);
    return () => clearInterval(timer);
  }, [analyzing, router]);
}

/**
 * An order the page has asked for and the server may not have answered yet.
 *
 * `basis` is the `records` it was made against. Once the write lands, a new
 * `records` from the server is the truth and this stops applying; while it is
 * in flight it applies to whatever `records` the analysis poll brings.
 */
interface AskedOrder {
  readonly basis: readonly ShelfLayout[];
  readonly ids: readonly number[];
  readonly inFlight: boolean;
}

function inAskedOrder(records: readonly ShelfLayout[], asked: AskedOrder | null): readonly ShelfLayout[] {
  if (asked === null || (!asked.inFlight && asked.basis !== records)) return records;
  const byId = new Map(records.map((record) => [record.layout.id as number, record]));
  const named = asked.ids.flatMap((id) => byId.get(id) ?? []);
  const namedIds = new Set(asked.ids);
  // A layout the order does not name arrived after it was asked for, and a new
  // layout's place is the front, which is where the server puts it too.
  return [...records.filter((record) => !namedIds.has(record.layout.id)), ...named];
}

export default function LayoutShelf({
  records,
  initialView,
  meter,
}: {
  readonly records: readonly ShelfLayout[];
  /** From the cookie, on the server, so the first bytes are already the right shape. */
  readonly initialView: LayoutView;
  /** The storage allowance, rendered by the page and placed under this header. */
  readonly meter: React.ReactNode;
}) {
  const { t } = useLanguage();
  const [view, setView] = useState<LayoutView>(initialView);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  // Destructured rather than held as one object, because `react-hooks/refs`
  // reads a member access on a value that carries a ref as a read of the ref
  // itself and errors on `strip.ref` in the JSX.
  const {
    ref: stripRef,
    strip: stripEl,
    backRef: stripBackRef,
    forwardRef: stripForwardRef,
    sync: stripSync,
    travel: stripTravel,
    toStart: stripToStart,
    holdFocus: stripHoldFocus,
    ...strip
  } = useStripPlace(records.length);
  const router = useRouter();
  const [asked, setAsked] = useState<AskedOrder | null>(null);
  const shown = inAskedOrder(records, asked);
  const whole = useWholeCards(stripEl, shown);
  useRefreshWhileAnalyzing(records.some((record) => analysisInProgress(record.layout.analysis)));
  const byId = useMemo(
    () => new Map<number, LayoutEntry>(records.map((record) => [record.layout.id, record.layout])),
    [records],
  );

  async function sendOrder(from: number, toPosition: number) {
    const ids = reorderedBy(shown, from, toPosition).map((record) => record.layout.id as number);
    setFailure(null);
    setAsked({ basis: records, ids, inFlight: true });
    const result = await postBeta<{ order: number[] }>("/api/beta/layouts/order", { order: ids });
    if (!result.ok) {
      setAsked(null);
      setFailure(result.failure);
      return;
    }
    setAsked({ basis: records, ids, inFlight: false });
    router.refresh();
  }

  const reorder = useListReorder({
    count: shown.length,
    editable: true,
    onMove: (from, toPosition) => void sendOrder(from, toPosition),
    axis: view === "cards" ? "x" : "y",
    onEdge: view === "cards" ? stripTravel : undefined,
  });
  // `reorder.listRef` inline is refused by `react-hooks/refs`; useListReorder.ts says why.
  const { listRef } = reorder;
  // The track is both the strip `useStripPlace` measures and the list the drag
  // measures, so one element answers both refs.
  const trackRef = useCallback(
    (node: HTMLDivElement | null) => {
      stripRef(node);
      listRef(node);
    },
    [stripRef, listRef],
  );

  function placeOf(index: number) {
    return {
      index,
      dragging: reorder.draggingAt === index,
      drop:
        reorder.dropBefore === index ? ("before" as const) : reorder.dropAfter === index ? ("after" as const) : undefined,
    };
  }

  function flip(next: LayoutView) {
    setView(next);
    rememberLayoutView(next);
  }

  return (
    <ShelfLayoutsContext value={byId}>
      {/* The owner, 2026-12-21: "내 레이아웃 목록" 제목 아래에 놔줘. The link hangs
          off the heading the way 공정 장비 알아보는 법 hangs off its own, and the
          rules arrive open (LayoutRulesDisclosure). An upload's refusal comes
          under the two, so it opens without pushing the link away from its
          heading. */}
      <div className="shelf-lead">
        <div className="head-with-link">
          <div className="shelf-head">
            <h1 className="display-md">{t("betaLayoutsHeading")}</h1>
            <LayoutUpload onUploaded={stripToStart} onFailure={setFailure} />

            <span className="shelf-head-end">
              {view === "cards" && records.length > 0 ? (
                /* A live region, because the only thing a press moves is the cards,
                   and focus stays on the arrow. Without it an icon-only pager tells
                   a keyboard reader nothing about where they now are. It stays on
                   the heading line while the arrows went down to the shelf, because
                   it is a readout and not a control: a reader looks for it once and
                   reaches for them repeatedly. */
                <span className="meta" aria-live="polite">
                  {strip.leading + 1} / {records.length}
                </span>
              ) : null}

              {/* ONE BUTTON WITH TWO FACES, for the reason BetaThemeToggle.tsx
                  gives: a button per face drops a keyboard reader's focus on the
                  press that hides the one they were standing on. One face is in the
                  document at a time rather than both with the stylesheet choosing,
                  which the theme control cannot do because a reader who has picked
                  nothing is a media query and only CSS can read one. Here the page
                  already knows the shape, so the name is whatever is rendered and
                  nothing hidden contributes to it. No `aria-pressed` either: the two
                  names carry the state the way every other toggle on this surface
                  does, and a control that says 목록으로 while also reporting itself
                  pressed is answering one question twice. */}
              <button
                className="icon-btn"
                type="button"
                aria-label={view === "cards" ? t("betaLayoutsViewOnCards") : t("betaLayoutsViewOnList")}
                onClick={() => flip(view === "cards" ? "list" : "cards")}
              >
                {view === "cards" ? <ListIcon /> : <CardsIcon />}
              </button>
            </span>
          </div>
          <div>
            <Link className="text-link head-link" href={`/slots/notices#${LAYOUT_RULES_ANCHOR}`}>
              {t("betaLayoutRulesHeading")}
            </Link>
          </div>
        </div>
        {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        {meter}
      </div>

      {records.length === 0 ? <p className="notice">{t("betaLayoutsEmpty")}</p> : null}

      {view === "cards" ? (
        <div className="layout-slider">
          {/* BOTH ARROWS BEFORE THE TRACK, and the grid areas are why that costs
              nothing to look at. The order used to be back, track, forward, and
              the track holds every card, so the forward arrow was whatever the
              last tab stop happened to be: measured at 1440 with ten layouts on
              the build before the cut-card rule, where every card still drew its
              controls, it was the 42nd of 42. A keyboard reader had to walk
              every control on every card to reach the control that moves them.
              Here it is the 11th of 20. */}
          {strip.canBack ? (
            <button
              className="shelf-arrow"
              type="button"
              data-step="back"
              ref={stripBackRef}
              aria-controls={STRIP_ID}
              aria-label={`${t("betaLayoutsSubject")} · ${t("betaLayoutsShelfBack")}`}
              onFocus={() => stripHoldFocus("back")}
              onBlur={() => stripHoldFocus(null)}
              onClick={() => stripTravel("back")}
            >
              <ChevronLeftIcon />
            </button>
          ) : null}

          {/* EACH ARROW EXISTS WHILE ITS OWN DIRECTION STILL TRAVELS, which is
              both of the owner's last two refinements out of one condition;
              `stripReach` in lib/beta/layout-shelf.ts is where that condition
              and its reasoning live. There is no `aria-disabled` and no dimming
              left, because a spent arrow is not a state any more, it is an
              absence. `useStripPlace` holds what that costs, which is one
              focus move. */}
          {strip.canForward ? (
            <button
              className="shelf-arrow"
              type="button"
              data-step="forward"
              ref={stripForwardRef}
              aria-controls={STRIP_ID}
              aria-label={`${t("betaLayoutsSubject")} · ${t("betaLayoutsShelfForward")}`}
              onFocus={() => stripHoldFocus("forward")}
              onBlur={() => stripHoldFocus(null)}
              onClick={() => stripTravel("forward")}
            >
              <ChevronRightIcon />
            </button>
          ) : null}

          {/* No clip and no key. The clip existed because a keyframe translated
              the shelf past the column's edge; here the cards do not move at all
              and `overflow-x: hidden` is both the clip and the travel, because a
              hidden box is still a scroll container. What it is not is reachable
              by a gesture, so the arrows are the only way along it.

              `tabIndex={-1}` adds no tab stop and is not decoration; the focus
              effect in `useStripPlace` says what it is for. */}
          <div
            className="layout-shelf"
            id={STRIP_ID}
            ref={trackRef}
            tabIndex={-1}
            onScroll={stripSync}
          >
            {shown.map((record, index) => (
              <LayoutRecord
                key={record.layout.id}
                record={record}
                view="cards"
                // Never the held card, which carries the pointer: an inert card
                // would drop the drag the moment the strip carried it past the
                // edge.
                cut={!whole.has(record.layout.id) && reorder.draggingAt !== index}
                reorder={{ ...placeOf(index), hold: reorder.holdHandlers }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className={`${RECORD_LIST} layout-rows`} ref={listRef}>
          {shown.map((record, index) => (
            <LayoutRecord
              key={record.layout.id}
              record={record}
              view="list"
              reorder={{
                ...placeOf(index),
                grip: (
                  <ReorderHandle
                    index={index}
                    name={`${t("betaLayoutsOrderHandle")} ${record.rowName}`}
                    dragging={reorder.draggingAt === index}
                    {...reorder.handlers}
                  />
                ),
              }}
            />
          ))}
        </div>
      )}
    </ShelfLayoutsContext>
  );
}
