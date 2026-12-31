"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { actionClass } from "@/lib/beta/action-weight";
import { MoreIcon } from "./glyphs";

interface MenuRow {
  readonly label: string;
  readonly onSelect: () => void;
  readonly busy?: boolean;
}

const MENU_ITEM = '[role="menuitem"]';

/**
 * THE BROWSER'S POPOVER, which is the tray's own mechanism on this surface:
 * `popover="auto"` closes on a press outside and on Escape, and on Escape and on
 * `hidePopover` it hands focus back to the ⁝ that opened it. What is left to
 * write is the menu-button keys the popover does not have: ArrowDown on the ⁝,
 * the arrows inside, and a Tab out closing it.
 *
 * HUNG OFF THE ⁝ BY CSS ANCHOR POSITIONING, downward and right-aligned to it,
 * because the ⁝ stands at the right of a card and a menu growing rightward would
 * leave it. The anchor's name carries the record's id since every record on the
 * shelf has one. Without anchor positioning the browser centres the popover.
 */
export default function ToolsMenu({
  name,
  anchor,
  rows,
  triggerRef,
}: {
  readonly name: string;
  readonly anchor: string;
  readonly rows: readonly MenuRow[];
  readonly triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [expanded, setExpanded] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const ownTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? ownTrigger;
  const menuId = useId();

  function items(): HTMLElement[] {
    return [...(menu.current?.querySelectorAll<HTMLElement>(MENU_ITEM) ?? [])];
  }

  function hideMenu(): void {
    const element = menu.current;
    // `hidePopover` throws on a popover that is not showing, which BetaNav's
    // `hideTray` records for the same guard.
    if (element?.hidePopover && element.matches(":popover-open")) element.hidePopover();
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
        aria-label={name}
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
        aria-label={name}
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
        {rows.map(({ label, onSelect, busy }) => (
          <button
            key={label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            onClick={() => {
              hideMenu();
              trigger.current?.focus({ preventScroll: true });
              if (!busy) onSelect();
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
