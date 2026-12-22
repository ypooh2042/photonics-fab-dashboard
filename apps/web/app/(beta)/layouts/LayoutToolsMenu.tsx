"use client";

import { useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { LayoutEntry } from "@/lib/beta/layouts";
import type { DictKey } from "@/lib/i18n";
import { MoreIcon } from "../glyphs";
import AlignMarksDialog from "./AlignMarksDialog";
import ExposureTimeDialog from "./ExposureTimeDialog";
import LayoutInfoDialog from "./LayoutInfoDialog";
import ToneConvertDialog from "./ToneConvertDialog";

type Tool = "info" | "exposure" | "convert" | "marks";

/**
 * The menu's rows, top to bottom: 파일 정보 first, then the order the two glyphs
 * stood in and then the newest. Each keeps the label its glyph's name was
 * spelled from.
 *
 * `readsLayers` is whether the row needs the analysis to have landed. A row that
 * does is left out, not disabled, while it has not: a disabled row would be a
 * press that can do nothing, which is the reason the whole ⁝ used to be absent
 * then, and 파일 정보 alone is what keeps it present now.
 */
const TOOLS: readonly { readonly tool: Tool; readonly label: DictKey; readonly readsLayers: boolean }[] = [
  { tool: "info", label: "betaLayoutsInfo", readsLayers: false },
  { tool: "exposure", label: "betaLayoutsExposureTime", readsLayers: true },
  { tool: "convert", label: "betaLayoutsConvert", readsLayers: true },
  { tool: "marks", label: "betaLayoutsMarks", readsLayers: true },
];

const MENU_ITEM = '[role="menuitem"]';

/**
 * The ⁝ beside a layout's name, the menu it opens, and which row's dialog is
 * open.
 *
 * 노광 시간 계산, 레지스트 타입 변환 and 정렬 마크 추가 used to be, or would have
 * been, a glyph each in the record's control run, and the owner asked for one
 * button because the record had too many. So the three are text rows of one
 * menu, and each opens the dialog its glyph opened. 파일 정보 joined them above
 * the three when the pen left the card, and it is the one row a layout still
 * being analysed offers.
 *
 * THE BROWSER'S POPOVER, which is the tray's own mechanism on this surface:
 * `popover="auto"` closes on a press outside and on Escape, and on Escape and on
 * `hidePopover` it hands focus back to the ⁝ that opened it. What is left to
 * write is the menu-button keys the popover does not have: ArrowDown on the ⁝,
 * the arrows inside, and a Tab out closing it.
 *
 * HUNG OFF THE ⁝ BY CSS ANCHOR POSITIONING, downward and right-aligned to it,
 * because the ⁝ stands at the right of a card and a menu growing rightward would
 * leave it. The anchor's name carries the layout's id since every record on the
 * shelf has one.
 *
 * ONE OPEN FLAG FOR THE FOUR DIALOGS, which is the two buttons' own shape
 * merged: the record hands this a layout and learns nothing about whether
 * anybody is looking at a dialog. Each `<dialog>` renders nothing while closed
 * and `showModal()` lifts it to the top layer, so where they sit in the control
 * run paints nothing.
 */
export default function LayoutToolsMenu({
  layout,
  subject,
}: {
  readonly layout: LayoutEntry;
  /** The ⁝ carries no text, so the name of the layout is the only thing telling one from the next. */
  readonly subject: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState<Tool | null>(null);
  const [expanded, setExpanded] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const anchor = `--layout-tools-${layout.id}`;
  const ready = layout.analysis === "ready" ? layout : null;
  const rows = TOOLS.filter((row) => ready !== null || !row.readsLayers);

  function items(): HTMLElement[] {
    return [...(menu.current?.querySelectorAll<HTMLElement>(MENU_ITEM) ?? [])];
  }

  function hideMenu(): void {
    const element = menu.current;
    // `hidePopover` throws on a popover that is not showing, which BetaNav's
    // `hideTray` records for the same guard.
    if (element !== null && element.matches(":popover-open")) element.hidePopover();
  }

  function choose(tool: Tool): void {
    // Closed first, so focus is back on the ⁝ when the dialog opens and the
    // dialog hands it back there when it shuts.
    hideMenu();
    setOpen(tool);
  }

  function moveWithin(event: React.KeyboardEvent<HTMLDivElement>): void {
    const rows = items();
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to =
      event.key === "ArrowDown"
        ? (at + 1) % rows.length
        : event.key === "ArrowUp"
          ? (at - 1 + rows.length) % rows.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? rows.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    rows[to]?.focus();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={actionClass({ form: "glyph", tone: "neutral" })}
        aria-label={`${subject} · ${t("betaLayoutsTools")}`}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-controls={menuId}
        popoverTarget={menuId}
        style={{ anchorName: anchor }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          if (menu.current?.matches(":popover-open")) items()[0]?.focus();
          else trigger.current?.click();
        }}
      >
        <MoreIcon />
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={`${subject} · ${t("betaLayoutsTools")}`}
        className="layout-tools-menu"
        style={{ positionAnchor: anchor }}
        onToggle={(event) => {
          const opening = event.newState === "open";
          setExpanded(opening);
          if (opening) items()[0]?.focus();
        }}
        onKeyDown={moveWithin}
        onBlur={(event) => {
          // A Tab out closes it, as a press outside does. Focus moving between
          // the rows is a blur too, which is why this asks where it went.
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hideMenu();
        }}
      >
        {rows.map(({ tool, label }) => (
          <button key={tool} type="button" role="menuitem" tabIndex={-1} onClick={() => choose(tool)}>
            {t(label)}
          </button>
        ))}
      </div>
      <LayoutInfoDialog open={open === "info"} layout={layout} rowName={subject} onClose={() => setOpen(null)} />
      {ready === null ? null : (
        <>
          <ExposureTimeDialog
            open={open === "exposure"}
            subject={subject}
            layers={ready.layers}
            patternFileId={ready.patternSvgFileId}
            onClose={() => setOpen(null)}
          />
          <ToneConvertDialog
            open={open === "convert"}
            subject={subject}
            layoutId={ready.id}
            layers={ready.layers}
            patternFileId={ready.patternSvgFileId}
            onClose={() => setOpen(null)}
          />
          <AlignMarksDialog
            open={open === "marks"}
            subject={subject}
            layoutId={ready.id}
            layers={ready.layers}
            patternFileId={ready.patternSvgFileId}
            onClose={() => setOpen(null)}
          />
        </>
      )}
    </>
  );
}
