"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { EbeamJobCommand, JobId, Loading, PatternSlot } from "@/lib/beta/ebeam-jobs";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { displayLayoutName } from "@/lib/beta/layout-name";
import { layerRun, reorderedBy } from "@/lib/beta/loading-view";
import { patternKey, patternRef } from "@/lib/beta/loading-pattern-list";
import DeleteButton from "../DeleteButton";
import { PenIcon, PlusIcon } from "../glyphs";
import PatternEditDialog from "./PatternEditDialog";
import PatternPickDialog from "./PatternPickDialog";
import ReorderHandle from "./ReorderHandle";
import { useListReorder } from "./useListReorder";

/**
 * `패턴 목록`. What a Job may be told to shoot, in the order the reader put them.
 *
 * THE LIST IS A SELECTION NOW. `a, b, c .... 여기에 기본적으로 패턴을 불러와주는건
 * 좋은데, 지우고 재선택 할 수 있도록 해주면 좋겠어. 노광을 안 할 수도 있는거니까
 * 시간 모자라서.` The default is unchanged, so a loading nobody has curated still
 * fills itself; the `+` loads one back and the can on each row drops one.
 * lib/beta/loading-list-state.ts holds how the two states are told apart.
 *
 * A ROW IS A FILE LOADED INTO THE MACHINE AND ITS SOURCE IS ONE OF TWO. A booked
 * flow step on somebody's chip, or one of this person's own uploads.
 * lib/beta/loading-pattern-list.ts carries the union and why identity is
 * `patternKey` rather than a bare id; what lands here is that every piece of
 * row state keyed on a pattern -- the React key, the armed delete, the three
 * commands -- is keyed on that string. A bare id would make step 1 and layout 1
 * one row.
 *
 * THE ROW IS THE PLACE CONTROL AND THERE IS NO 배치 BUTTON. `실제 전자빔 JobMaker는
 * 여기서 오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고 (별도의 배치버튼 없음)`.
 * So the row's own name is a button: dragging it onto the drawing places the
 * pattern where the pointer let go, and pressing it places the pattern at the
 * window's centre. That second half is not a consolation prize, it is the same
 * control and the same write, and it is the only reason this screen has any
 * function at all for a reader without a pointer. A drag-only placement would
 * make the page's whole purpose unreachable by keyboard, so the two gestures are
 * one control on purpose rather than a button added beside a drag.
 *
 * THE DRAG IS POINTER EVENTS AND NOT HTML5 DRAG-AND-DROP, the same gesture as
 * the grips beside it and the flow editor's. This paragraph used to justify it by
 * saying a synthetic mouse produces no `dragstart`/`drop`, and that is wrong:
 * measured on 2026-12-17, Playwright's `page.mouse` in Chromium fires
 * `dragstart`, `dragover`, `drop` and `dragend` on a `draggable` element
 * (`u276-pattern-autoscroll-probe.mjs html5` in the verification fixtures).
 *
 * THE SLOT LETTER IS THE POSITION AND IS STORED NOWHERE. `순서를 바꾸면
 * slot_index만 다시 쓰고, 배치의 표시 글자는 다음 읽기에서 저절로 따라옵니다.
 * 글자를 배치 행에 저장하면 순서 바꾸기가 깨집니다.` So a drop sends the whole
 * permutation and every letter on the screen, the placement list's included,
 * comes back off the answer.
 *
 * PLACING NEEDS A JOB. `배치 버튼은 편집 모드이고 Job이 선택돼 있어야 눌립니다`,
 * because a placement hangs off a Job and there is nothing sensible to do with one
 * when no radio is held. Said in a sentence under the list rather than only as a
 * dead control, because a reader looking at a row they cannot press is owed the
 * reason.
 */
export default function PatternList({
  loading,
  selectedJobId,
  busy,
  onDragPattern,
  run,
}: {
  readonly loading: Loading;
  readonly selectedJobId: JobId | null;
  readonly busy: boolean;
  /**
   * Hands the drag to the builder, which owns where it lands: the drawing is in
   * the other column and only the component holding both knows the canvas's box.
   * Null ends the gesture.
   */
  readonly onDragPattern: (pattern: PatternSlot | null) => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [armed, setArmed] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const editable = loading.mine && !busy;
  const canPlace = editable && selectedJobId !== null;

  const reorder = useListReorder({
    count: loading.patterns.length,
    editable,
    onMove: (from, toPosition) => {
      void run({
        type: "reorder_patterns",
        batchId: loading.id,
        patterns: reorderedBy(loading.patterns, from, toPosition).map((pattern) =>
          patternRef(pattern),
        ),
      });
    },
  });

  // `reorder.listRef` inline is refused by `react-hooks/refs`; useListReorder.ts says why.
  const { listRef } = reorder;

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaLoadingPatternsHeading")}</span>
        <button
          type="button"
          className={`${actionClass({ form: "glyph", tone: "neutral" })} loading-add`}
          disabled={!editable}
          aria-label={t("betaLoadingAddPattern")}
          onClick={() => setAdding(true)}
        >
          <PlusIcon />
        </button>
      </div>
      {/* THE DRAG HINT IS ABOUT ROWS, SO IT WAITS FOR ONE. It stood over the
          empty list too, which put two sentences on the card a reader meets
          first -- a gesture they cannot make yet, and then the one that says
          what to press. A new Batch opens empty since `createLoading` writes the
          curated flag, so that is now every reader's first screen rather than a
          state they reach by emptying the list. */}
      {loading.patterns.length === 0 ? (
        <p className="meta">{t("betaLoadingPatternsNone")}</p>
      ) : (
        <>
          <p className="meta">{t("betaLoadingPatternListHint")}</p>
          {selectedJobId === null ? (
            <p className="meta">{t("betaLoadingPlaceNeedsJob")}</p>
          ) : null}
        </>
      )}
      <div className="loading-scroll" ref={listRef}>
        {loading.patterns.map((pattern, index) => {
          const key = patternKey(pattern);
          /* THE NAME IS THE CHIP'S ON ONE ARM AND THE FILE'S ON THE OTHER, which
             is the whole of what the two sources look like here. A pattern that
             came off a flow step is known by whose chip it is on, because that
             is what a reader picked it by; one loaded from this person's own
             uploads is known by its filename, because that is what they called
             it. The letter in front of it is unique either way, so neither needs
             a second fact to be told from its neighbour on THIS list. */
          const name =
            pattern.kind === "step"
              ? pattern.chipName
              : displayLayoutName(pattern.layoutName);
          return (
          <div
            className="loading-pattern"
            key={key}
            data-reorder-row={index}
            data-dragging={reorder.draggingAt === index ? "true" : undefined}
            data-drop={reorder.dropBefore === index ? "before" : undefined}
          >
            <span className="loading-letter">{pattern.letter}</span>
            {/* THE NAME IS THE CONTROL. Its accessible name says where the press
                puts the pattern, because the word a reader sees is the chip's
                name and a reader standing on it has to hear what Enter does. */}
            <button
              type="button"
              className="loading-pattern-name"
              aria-label={`${pattern.letter} · ${name} · ${t("betaLoadingPlace")}`}
              aria-disabled={canPlace ? undefined : true}
              onPointerDown={(event) => {
                if (!canPlace || event.button !== 0 || !event.isPrimary) return;
                // NO `setPointerCapture`, AND MEASURING IT IS WHAT SAID SO. The
                // row captured the pointer at first, which is what a reorder
                // handle does, and a captured pointer retargets every later
                // event -- the release included -- to the capturing element. So
                // the drawing's own `pointerup` never fired: measured twice,
                // both drops landed at the window centre through this row's
                // click rather than through the drawing, and the first looked
                // right only because the canvas's centre IS the origin.
                //
                // Uncaptured, the release fires on whatever is under the
                // pointer, which is the drawing, and the click that would
                // otherwise double the write goes to the two elements' common
                // ancestor rather than to this button. The gesture needs no
                // moves of its own; only where it ends.
                onDragPattern(pattern);
              }}
              onPointerCancel={() => onDragPattern(null)}
              onClick={() => {
                // The keyboard path, at the window's centre, which is the
                // coordinate the old 배치 button sent. A real drop does not come
                // through here: a press and a release on two different elements
                // fire `click` on their common ancestor, so this runs for a
                // press that began and ended on the row, which is a keyboard
                // Enter or a pointer that went nowhere.
                if (!canPlace || selectedJobId === null) return;
                void run({
                  type: "place_pattern",
                  jobId: selectedJobId,
                  pattern: patternRef(pattern),
                });
              }}
            >
              {factRun([
                name,
                ...(pattern.kind === "step" && pattern.layoutName !== null
                  ? [displayLayoutName(pattern.layoutName)]
                  : []),
              ])}
              {FACT_SEPARATOR}
              {/* The layers themselves, small: `고른 레이어 번호들을 보여줘야지.
                  쪼그만 글씨로 나열해주면 될듯.` */}
              <span className="step-sum">
                {pattern.exposedLayers === null
                  ? t("betaLoadingLayersAll")
                  : layerRun(pattern.exposedLayers)}
              </span>
            </button>
            <ReorderHandle
              name={`${t("betaLoadingReorderHandle")} ${pattern.letter}`}
              dragging={reorder.draggingAt === index}
              index={index}
              {...reorder.handlers}
            />
            {/* The Job row's pen, for the layers this pattern writes and the
                region it loads, which are edited from the pattern's own row. */}
            <button
              type="button"
              className={actionClass({ form: "glyph", tone: "neutral" })}
              disabled={!editable}
              aria-label={`${pattern.letter} · ${t("betaLoadingEditPattern")}`}
              onClick={() => setEditing(key)}
            >
              <PenIcon />
            </button>
            <DeleteButton
              subject={`${pattern.letter} · ${t("betaLoadingRemovePattern")}`}
              armed={armed === key}
              disabled={!editable}
              onPress={() => setArmed(armed === key ? null : key)}
            />
            {armed === key ? (
              <div className="record-actions record-confirm loading-line-confirm">
                <button
                  type="button"
                  className={actionClass({
                    form: "labelled",
                    prominence: "primary",
                    tone: "danger",
                  })}
                  disabled={!editable}
                  aria-label={`${pattern.letter} · ${t("betaDeleteConfirm")}`}
                  onClick={() =>
                    void run({
                      type: "remove_pattern",
                      batchId: loading.id,
                      pattern: patternRef(pattern),
                    })
                  }
                >
                  {t("betaDeleteConfirm")}
                </button>
                <button
                  type="button"
                  className={actionClass({
                    form: "labelled",
                    prominence: "quiet",
                    tone: "neutral",
                  })}
                  disabled={busy}
                  aria-label={`${pattern.letter} · ${t("cancel")}`}
                  onClick={() => setArmed(null)}
                >
                  {t("cancel")}
                </button>
              </div>
            ) : null}
            {/* Mounted only while open, which reseeds the draft, as JobList's is.
                A modal dialog is in the top layer and takes no cell of the row. */}
            {editing === key ? (
              <PatternEditDialog
                batchId={loading.id}
                pattern={pattern}
                name={name}
                busy={busy}
                onClose={() => setEditing(null)}
                run={run}
              />
            ) : null}
          </div>
          );
        })}
      </div>
      {adding ? (
        <PatternPickDialog
          open
          loading={loading}
          busy={busy}
          onClose={() => setAdding(false)}
          run={run}
        />
      ) : null}
    </div>
  );
}
