"use client";

import { useLanguage } from "@/components/LanguageContext";
import { ChevronLeftIcon, ChevronRightIcon } from "../glyphs";
import { useStripPlace } from "../useStripPlace";

const STRIP_ID = "equipment-strip";

/**
 * One process's machines side by side, snapping by card.
 *
 * 내 레이아웃's shelf, except that a finger or a trackpad may move this one.
 * Both arrows come before the cards in the document, for the reason
 * LayoutShelf.tsx gives, and each exists only while its own direction still
 * travels, which is all that says the row continues: no scrollbar is drawn.
 */
export default function EquipmentStrip({
  total,
  children,
}: {
  readonly total: number;
  readonly children: React.ReactNode;
}) {
  const { t } = useLanguage();
  const { ref, backRef, forwardRef, sync, travel, holdFocus, canBack, canForward } = useStripPlace(total);
  return (
    <div className="equipment-slider">
      {canBack ? (
        <button
          className="shelf-arrow"
          type="button"
          data-step="back"
          ref={backRef}
          aria-controls={STRIP_ID}
          aria-label={`${t("betaEquipmentNav")} · ${t("betaLayoutsShelfBack")}`}
          onFocus={() => holdFocus("back")}
          onBlur={() => holdFocus(null)}
          onClick={() => travel("back")}
        >
          <ChevronLeftIcon />
        </button>
      ) : null}
      {canForward ? (
        <button
          className="shelf-arrow"
          type="button"
          data-step="forward"
          ref={forwardRef}
          aria-controls={STRIP_ID}
          aria-label={`${t("betaEquipmentNav")} · ${t("betaLayoutsShelfForward")}`}
          onFocus={() => holdFocus("forward")}
          onBlur={() => holdFocus(null)}
          onClick={() => travel("forward")}
        >
          <ChevronRightIcon />
        </button>
      ) : null}
      <div className="equipment-strip" id={STRIP_ID} ref={ref} tabIndex={-1} onScroll={sync}>
        {children}
      </div>
    </div>
  );
}
