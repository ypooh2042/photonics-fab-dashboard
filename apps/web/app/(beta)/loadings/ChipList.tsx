"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { seatLetterSchema, type CassetteWindow, type SeatLetter } from "@/lib/beta/cassette";
import type {
  EbeamJobCommand,
  Loading,
  LoadingChip,
  LoadingChipId,
} from "@/lib/beta/ebeam-jobs";
import { factRun } from "@/lib/beta/fact-run";
import { chipFill } from "@/lib/beta/loading-canvas";
import { mmText, umOfMm } from "@/lib/beta/loading-view";
import DeleteButton from "../DeleteButton";
import { PenIcon, PlusIcon } from "../glyphs";
import BuilderDialog from "./BuilderDialog";
import { PickBox } from "./BlurBox";
import { NumberBox, TextBox } from "./DialogBox";
import ReorderHandle from "./ReorderHandle";
import { useListReorder } from "./useListReorder";

/**
 * The chips. The rectangles the patterns are shot onto.
 *
 * ONE CHIP IS ONE LINE AND THE BOXES ARE IN A POPUP. `이걸 간단하게 칩 [+버튼]
 * 이렇게 하고, [+버튼]누르면 팝업창이 떠서 이름, 윈도우, 가로길이, 중심위치 를
 * 입력해서 넣을 수 있도록 하는거야. 그 다음 확인을 누르면 목록에 그냥 리스트로
 * 추가되는거지. 그리고 리스트에 그냥 [색깔] Chip1: Window B • 가로 22mm • 중심 0um
 * 이렇게 뜨도록 하고, 대신 리스트 맨 오른쪽에 펜 모양 수정 버튼을 넣는거지.`
 *
 * THE ROW USED TO BE FOUR BOXES AND THE WINDOW WAS WHATEVER THE CANVAS SHOWED.
 * Four chips were four `window` selects, four name boxes, four widths and four
 * centres, each committing on blur, which is twelve boxes of standing edit
 * surface for a list a person reads far more often than they change. What the
 * machine's own screen does, and what this now does, is put the figures behind
 * one press and leave the list a list.
 *
 * THE WIDTH IS TYPED IN MILLIMETRES AND STORED IN MICROMETRES, which is the old
 * box's own pair: its caption is `가로(mm)`, its default is the string `"22"`,
 * and `width_um` is what the row holds. The conversion is here because this is
 * the only place either unit is written, which is the rule layout-extent.ts
 * states for the same pair.
 *
 * THE CENTRE IS THE SAME PAIR SINCE `JobMaker에서 칩 중심 좌표는 mm단위로.` It is
 * typed and printed in millimetres to three decimals and `center_x_um` still
 * holds micrometres; `umOfMm` refuses a figure finer than one micrometre rather
 * than rounding it, so what the row reads back is what was typed.
 *
 * A CHIP HAS NO CENTRE-Y AND THAT IS THE SCHEMA RATHER THAN AN OMISSION.
 * `높이는 늘 window 전체라서 center_y가 없고 width_um과 center_x_um만 사용자
 * 것입니다.`
 */

const UM_PER_MM = 1000;

/** What one chip's popup holds, as strings, because a half-typed figure is not a number. */
interface ChipDraft {
  readonly name: string;
  readonly windowKey: SeatLetter;
  readonly widthMm: string;
  readonly centerXMm: string;
}

/**
 * The popup, for adding and for editing.
 *
 * ONE COMPONENT FOR BOTH, because the four boxes and the one refusal are the
 * same; what differs is the heading and whether 확인 inserts or updates. Two
 * components would be two places for the millimetre conversion to drift.
 *
 * THE DRAFT IS SEEDED BY THE MOUNT AND NOT BY AN EFFECT. BuilderDialog unmounts
 * its contents when it closes, so a dialog reopened after a 취소 is a fresh
 * `useState` over the row as it stands. An effect watching `open` would be a
 * second rule about the same question.
 */
function ChipDialog({
  open,
  chip,
  loading,
  win,
  busy,
  onClose,
  run,
}: {
  readonly open: boolean;
  /** The row being edited, or null for the press that adds one. */
  readonly chip: LoadingChip | null;
  readonly loading: Loading;
  /** The window the canvas is showing, which is what a new chip's box opens on. */
  readonly win: CassetteWindow;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<ChipDraft>({
    name: chip?.name ?? "",
    windowKey: chip?.window.letter ?? win.letter,
    widthMm: chip === null ? "22" : String(chip.widthUm / UM_PER_MM),
    centerXMm: mmText(chip?.centerXUm ?? 0),
  });

  const widthMm = Number(draft.widthMm.trim());
  const centerXUm = umOfMm(draft.centerXMm);
  const sound =
    draft.widthMm.trim() !== "" &&
    Number.isFinite(widthMm) &&
    widthMm > 0 &&
    centerXUm !== null;

  function confirm() {
    if (centerXUm === null) return;
    const name = draft.name.trim();
    if (chip === null) {
      void run({
        type: "add_chip",
        batchId: loading.id,
        windowKey: draft.windowKey,
        widthUm: widthMm * UM_PER_MM,
        centerXUm,
        // Anonymous, which is the old surface's only kind of chip and stays
        // reachable here. Saying which of beta's chips a rectangle is would be a
        // fifth box on this popup, and 0051's `chip_id` is nullable for exactly
        // that reason.
        chipId: null,
        // Absent rather than empty, because the server is what names a chip
        // nobody named and `chip1` is the name it gives.
        ...(name === "" ? {} : { name }),
      });
      return;
    }
    void run({
      type: "edit_chip",
      chipId: chip.id,
      windowKey: draft.windowKey,
      widthUm: widthMm * UM_PER_MM,
      centerXUm,
      ...(name === "" ? {} : { name }),
    });
  }

  return (
    <BuilderDialog
      open={open}
      heading={chip === null ? t("betaLoadingAddChip") : `${chip.name} · ${t("betaLoadingEditChip")}`}
      canConfirm={sound}
      busy={busy}
      onConfirm={confirm}
      onClose={onClose}
    >
      <div className="loading-dialog-fields">
        <TextBox
          caption={t("betaLoadingNameLabel")}
          width="name"
          value={draft.name}
          onType={(raw) => setDraft({ ...draft, name: raw })}
        />
        <PickBox
          caption="window"
          width="digits"
          value={draft.windowKey}
          options={loading.windows.map((option) => ({
            value: option.letter,
            label: option.letter,
          }))}
          onPick={(picked) => setDraft({ ...draft, windowKey: seatLetterSchema.parse(picked) })}
        />
        <NumberBox
          caption={t("betaLoadingChipWidth")}
          width="digits"
          value={draft.widthMm}
          onType={(raw) => setDraft({ ...draft, widthMm: raw })}
        />
        <NumberBox
          caption="center_x (mm)"
          width="digits"
          value={draft.centerXMm}
          onType={(raw) => setDraft({ ...draft, centerXMm: raw })}
        />
      </div>
    </BuilderDialog>
  );
}

export default function ChipList({
  loading,
  win,
  busy,
  run,
}: {
  readonly loading: Loading;
  /** The window the canvas is showing, which is what a new chip's box opens on. */
  readonly win: CassetteWindow;
  readonly busy: boolean;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  /* ONE ROW ARMED AT A TIME, AND THE LIST IS WHAT HOLDS THAT. D32 in
     docs/beta-design-debt.md is closed by exactly this move: a row holding its
     own flag lets a reader arm A, press B, and face two open delete warnings,
     measured there as the armed count going 0, 1, 2 where it should go 0, 1, 1.

     The id and not a boolean, so pressing the can of the row that is already
     armed is the way back out. The same shape holds `editing`, which is the row
     whose popup is open, and `adding`, which has no row. */
  const [armed, setArmed] = useState<LoadingChipId | null>(null);
  const [editing, setEditing] = useState<LoadingChipId | null>(null);
  const [adding, setAdding] = useState(false);
  const { t } = useLanguage();
  const editable = loading.mine && !busy;

  const reorder = useListReorder({
    count: loading.chips.length,
    editable,
    onMove: (from, toPosition) => {
      const moving = loading.chips[from];
      if (moving === undefined) return;
      const without = loading.chips.filter((_, index) => index !== from);
      const at = Math.min(Math.max(toPosition, 1), loading.chips.length);
      void run({
        type: "reorder_chips",
        batchId: loading.id,
        chipIds: [...without.slice(0, at - 1), moving, ...without.slice(at - 1)].map(
          (chip) => chip.id,
        ),
      });
    },
  });

  // `reorder.listRef` inline is refused by `react-hooks/refs`; useListReorder.ts says why.
  const { listRef } = reorder;

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaLoadingChipsHeading")}</span>
        <button
          type="button"
          className={`${actionClass({ form: "glyph", tone: "neutral" })} loading-add`}
          disabled={!editable}
          aria-label={t("betaLoadingAddChip")}
          onClick={() => setAdding(true)}
        >
          <PlusIcon />
        </button>
      </div>
      {loading.chips.length === 0 ? <p className="meta">{t("betaLoadingChipsNone")}</p> : null}
      <div className="loading-lines" ref={listRef}>
        {loading.chips.map((chip, index) => (
          <div
            className="loading-line"
            key={chip.id}
            data-reorder-row={index}
            data-dragging={reorder.draggingAt === index ? "true" : undefined}
            data-drop={reorder.dropBefore === index ? "before" : undefined}
          >
            {/* The 색칩: the fill the canvas paints this chip with, so a reader
                can tell which rectangle in the drawing is which row in the list.
                Decorative beside a named row, so it is hidden from the tree
                rather than given a colour name nobody can act on. */}
            <span
              className="loading-swatch"
              aria-hidden="true"
              style={{ backgroundColor: chipFill(index) }}
            />
            <span className="loading-line-name">
              {`${chip.name}: `}
              <span className="meta">
                {factRun([
                  `Window ${chip.window.letter}`,
                  t("betaLoadingChipWidthFact").replace(
                    "{mm}",
                    String(chip.widthUm / UM_PER_MM),
                  ),
                  t("betaLoadingChipCentreFact").replace("{mm}", mmText(chip.centerXUm)),
                ])}
              </span>
            </span>
            <ReorderHandle
              name={`${t("betaLoadingChipOrderHandle")} ${chip.name}`}
              dragging={reorder.draggingAt === index}
              index={index}
              {...reorder.handlers}
            />
            <button
              type="button"
              className={actionClass({ form: "glyph", tone: "neutral" })}
              disabled={!editable}
              aria-label={`${chip.name} · ${t("betaLoadingEditChip")}`}
              onClick={() => setEditing(chip.id)}
            >
              <PenIcon />
            </button>
            <DeleteButton
              subject={chip.name}
              armed={armed === chip.id}
              disabled={!editable}
              onPress={() => setArmed(armed === chip.id ? null : chip.id)}
            />
            {armed === chip.id ? (
              <div className="record-actions record-confirm loading-line-confirm">
                <button
                  type="button"
                  className={actionClass({
                    form: "labelled",
                    prominence: "primary",
                    tone: "danger",
                  })}
                  disabled={!editable}
                  aria-label={`${chip.name} · ${t("betaDeleteConfirm")}`}
                  onClick={() => void run({ type: "delete_chip", chipId: chip.id })}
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
                  aria-label={`${chip.name} · ${t("cancel")}`}
                  onClick={() => setArmed(null)}
                >
                  {t("cancel")}
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {/* Keyed on the row, so the popup's draft is seeded by a mount rather than
          by an effect, and two pens pressed in turn cannot leave the first
          chip's width in the second chip's box. */}
      {adding ? (
        <ChipDialog
          key="add"
          open
          chip={null}
          loading={loading}
          win={win}
          busy={busy}
          onClose={() => setAdding(false)}
          run={run}
        />
      ) : null}
      {loading.chips.map((chip) =>
        editing === chip.id ? (
          <ChipDialog
            key={`edit-${chip.id}`}
            open
            chip={chip}
            loading={loading}
            win={win}
            busy={busy}
            onClose={() => setEditing(null)}
            run={run}
          />
        ) : null,
      )}
    </div>
  );
}
