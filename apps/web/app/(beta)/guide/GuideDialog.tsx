"use client";

import { Fragment, useEffect, useId, useRef, useState, type RefObject } from "react";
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
 * on the press that goes on. The progress marks share the bottom row with
 * those presses. Only the `.slot-pick-dialog` shell is shared.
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
      className="slot-pick-dialog guide-dialog"
      aria-labelledby={`${id}-name ${id}-heading`}
      aria-describedby={`${id}-lines`}
      onClose={onClose}
      // A held Enter presses whatever has the focus over and over, which would
      // turn every card and close the last unread.
      onKeyDown={(event) => {
        if (event.repeat && event.key === "Enter") event.preventDefault();
      }}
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
      {/* Superimpose the other texts for sizing only. The visible region stays
          mounted, so changing the card announces its new text without taking
          focus from the button. No guessed line count for either language. */}
      <div className="guide-copy">
        <div className="guide-card" aria-live="polite" aria-atomic="true">
          <h2 className="tagline" id={`${id}-heading`}>{t(card.heading)}</h2>
          <Lines card={card} id={`${id}-lines`} />
        </div>
        {cards.map((other, at) => at === index ? null : (
          <div key={at} aria-hidden="true">
            <div className="tagline">{t(other.heading)}</div>
            <Lines card={other} />
          </div>
        ))}
      </div>
      <div className="record-actions">
        {cards.length > 1 ? (
          <span className="guide-progress" aria-hidden="true">
            {cards.map((_, at) => <span key={at} data-current={at === index} />)}
          </span>
        ) : null}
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

function Lines({ card, id }: { readonly card: GuideCard; readonly id?: string }) {
  const { t } = useLanguage();
  return (
    <div id={id}>
      {card.lines.map((line) => (
        <p key={line}>
          {t(line).split(/(‘[^’]+’|“[^”]+”)/u).map((part, i) =>
            i % 2 === 0 ? part : (
              <Fragment key={i}>
                {part[0]}<strong>{part.slice(1, -1)}</strong>{part.at(-1)}
              </Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
