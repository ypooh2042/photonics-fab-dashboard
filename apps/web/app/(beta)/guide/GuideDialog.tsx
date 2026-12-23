"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { GuideCard } from "@/lib/beta/guides";
import CancelButton from "../CancelButton";
import GuideFigure from "./GuideFigure";

/**
 * The guide's popup, one card at a time. The owner chose it out of three: A 좋아요.
 *
 * NOT `DismissDialog`, whose one way out is 닫기 under whatever it holds. This
 * one's last press is 알겠습니다 and it stands where 다음 stood, 이전 comes and
 * goes beside it, the cross is there from the first card, and the focus starts
 * on the press that goes on. That is the whole of its bottom row and its opening
 * effect, so what is left to share is the `.slot-pick-dialog` shell, and it does.
 *
 * Every way out goes through the element's own `close`, so the cross, Escape and
 * 알겠습니다 are one event and the caller records one reading.
 */
export default function GuideDialog({
  open,
  name,
  cards,
  onClose,
}: {
  readonly open: boolean;
  /** What the popup is called, already in the reader's language: `내 공정 안내`. */
  readonly name: string;
  readonly cards: readonly GuideCard[];
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      // showModal focuses the first control, which is the cross.
      forward.current?.focus();
      element.scrollTop = 0;
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={`${id}-name ${id}-heading`}
      aria-describedby={`${id}-lines`}
      onClose={onClose}
    >
      {/* Mounted on the way in, which is what puts every opening at the first card. */}
      {open ? (
        <Cards
          id={id}
          name={name}
          cards={cards}
          forward={forward}
          onDone={() => dialog.current?.close()}
        />
      ) : null}
    </dialog>
  );
}

function Cards({
  id,
  name,
  cards,
  forward,
  onDone,
}: {
  readonly id: string;
  readonly name: string;
  readonly cards: readonly GuideCard[];
  readonly forward: RefObject<HTMLButtonElement | null>;
  readonly onDone: () => void;
}) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const card = cards[index];
  const last = index === cards.length - 1;

  return (
    <>
      <div className="list-head">
        <span className="caption-strong" id={`${id}-name`}>
          {name}
        </span>
        {cards.length === 1 ? null : (
          <span className="meta" aria-live="polite">
            {index + 1} / {cards.length}
          </span>
        )}
        <CancelButton subject={name} action="close" onPress={onDone} />
      </div>
      <GuideFigure name={card.figure} />
      {/* The focus stays on the press a reader turns the cards with, so the card
          that arrives is spoken from here. One element for every card, because a
          live region that arrives with its text says nothing. */}
      <div className="guide-card" aria-live="polite" aria-atomic="true">
        <h2 className="tagline" id={`${id}-heading`}>
          {t(card.heading)}
        </h2>
        <div id={`${id}-lines`}>
          {card.lines.map((line) => (
            <p key={line}>{t(line)}</p>
          ))}
        </div>
      </div>
      <div className="record-actions">
        {index === 0 ? null : (
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
            onClick={() => {
              // This press is not on the first card, and a focus that goes with
              // its button lands on nothing.
              if (index === 1) forward.current?.focus();
              setIndex(index - 1);
            }}
          >
            {t("betaGuideBack")}
          </button>
        )}
        <button
          ref={forward}
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          onClick={(event) => {
            if (!last) {
              setIndex(index + 1);
              return;
            }
            // 다음 and 알겠습니다 are one button, so the second half of a double
            // click on 다음 lands here and would close a card nobody has read.
            if (event.detail > 1) return;
            onDone();
          }}
        >
          {t(last ? "betaGuideDone" : "betaGuideNext")}
        </button>
      </div>
    </>
  );
}
