"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  figureLayerKeys,
  layerKey,
  layerPickRows,
  pickedLayers,
  toggled,
  type LayerId,
} from "@/lib/beta/exposure-layer-pick";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import { countPhrase, type DictKey } from "@/lib/i18n";
import ExposureLayerFigure from "../../ExposureLayerFigure";
import type { MeasuredLayerView } from "./ExposureLayersField";

/**
 * Where a designer chooses which of the layout's layers one dose writes.
 *
 * `리스트 쭉 뜨고 체크박스 누르는거로.` The e-beam card used to grow a select per
 * layer under every dose, so a step with two doses and three layers each was
 * eight boxes and four add buttons on a form that also holds the resist, the
 * current and the develop. The card keeps the dose box and one line saying
 * which layers it writes; the list is in the top layer and only while somebody
 * is choosing from it.
 *
 * SlotPickerDialog's and ChipLayoutDialog's mechanics, down to the class, which
 * is the whole of what makes this a third instance of one idiom rather than a
 * third idiom. `showModal()` carries Escape, focus in and back out, and the
 * inert page behind; `ticked` is what is being looked at and the card learns
 * nothing until 확인.
 *
 * 확인 IS THE WRITE AND CLOSING IS NOT. The press hands the layers to the card,
 * which puts them on the group and goes down the same autosave path a keystroke
 * in the dose box goes down: lib/beta/step-edit.ts is where that edit is held
 * for 800 ms and posted. Escape and 취소 send nothing at all, so a designer who
 * ticks four boxes and changes their mind leaves the row exactly as they found
 * it. That is why the ticks live here and not on the group.
 *
 * NOTHING TICKED IS NOT NOTHING EXPOSED, and this dialog is the one surface
 * that has to say so in words. step-registry.ts's `exposuresSchema` holds why
 * the state is stored as the key's absence rather than as an empty list, and
 * lib/beta/exposure-layer-pick.ts holds the reading. What is left for the
 * dialog is the sentence: the line under the list says, whenever nothing is
 * ticked, what the step does instead. A tick list whose empty state said
 * nothing would be read as an exposure of nothing, which is the opposite of
 * what the row means.
 *
 * THAT SENTENCE IS THE CALLER'S AND NOT THIS FILE'S, which is `noneChosenNote`.
 * An empty list is every pattern layer on both cards that open this dialog, and
 * the e-beam's sentence is about 이 도즈 where the photolitho step has no doses to
 * tell apart.
 *
 * SO IS THE OPENING SENTENCE, AND IT WAS NOT UNTIL IT WAS DRIVEN. `intro` was
 * one key written into this file, so the photolitho popup opened on a sentence
 * about the step's other doses, and that step has none. The paragraph above had
 * the rule and the line above the list sat outside it.
 *
 * THE FIGURE IS THE PATTERNS NOW AND NOT FOUR RECTANGLES, which is unit 144 and
 * is what the quote above actually asked for. The rectangles were never the
 * intent; they were the only geometry the row kept, because upload chose one of
 * the analyzer's two drawings and threw the layer-grouped one away. 0041 keeps
 * it.
 *
 * THE FIGURE IS NOT THIS FILE'S ANY MORE AND app/(beta)/ExposureLayerFigure.tsx
 * IS WHERE IT WENT. The layouts page asks the same question of a layout with no
 * chip near it, so the fetch, the tab-wide document slot, the fallback and the
 * three sentences under the drawing are one component both dialogs render. What
 * is left here is the tick list and what 확인 does with it, which is the half
 * that was ever about a step's dose.
 */
export default function ExposureLayerPickDialog({
  open,
  subject,
  measured,
  patternFileId,
  chosen,
  alsoWrittenBy,
  intro,
  noneChosenNote,
  busy,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  /** Which dose these layers belong to, said in the heading, because a step holds up to eight. */
  readonly subject: string;
  /** Every layer the chip's layout draws, as its analysis measured them. Empty for a chip naming no layout. */
  readonly measured: readonly MeasuredLayerView[];
  /**
   * The layout's stored per-layer polygon document, as the id of the file that
   * holds it. Null for a chip naming no layout and for a layout stored without
   * one, and both leave the figure on its rectangles.
   */
  readonly patternFileId: number | null;
  /** The layers this dose names. Empty is the dose that names none, which writes every pattern layer. */
  readonly chosen: readonly LayerId[];
  /** The step's other doses that write a layer, by name, or an empty string for none. Absent on the card whose step has one dose. */
  readonly alsoWrittenBy?: (key: string) => string;
  /** What nothing ticked means on the card that opened this, which is the one sentence a tick list cannot say for itself. */
  /** The sentence above the list, which names what the card means by a tick. */
  readonly intro: DictKey;
  readonly noneChosenNote: DictKey;
  readonly busy: boolean;
  readonly onConfirm: (layers: readonly LayerId[]) => void;
  readonly onClose: () => void;
}) {
  const { t, lang } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const headingId = useId();

  const rows = layerPickRows(measured, chosen);
  /**
   * Which groups the figure reveals, which is what this dose would write if
   * 확인 were pressed now, less the align markers and the field blocks.
   *
   * `figureLayerKeys` holds both halves of that and why. The keys are the
   * analyzer's own `L:D`, so the same set reveals groups out of its document
   * and out of the fallback, and the component needs no second mode.
   *
   * It was memoized and the memo could never hit: `rows` is a fresh array every
   * render, so every dependency list this could take rebuilt the set anyway.
   * Nothing downstream compares it either, because `LayoutGridPreview` reads it
   * in render to build a selector and holds it in no dependency array.
   */
  const picked = pickedLayers(rows, ticked);
  const shown = figureLayerKeys(measured, picked);

  // Every way out goes through the element's own `close`, so Escape and 취소 and
  // 확인 are one transition rather than three. The ticks are seeded on the way
  // in rather than held between openings: a dialog reopened after a 취소 has to
  // show what the row holds and not what the abandoned session held.
  //
  // `element.open` and not `open` alone is what makes the seeding a transition
  // rather than a render. `chosen` is a fresh array every render, so this runs
  // constantly; `showModal()` sets `element.open` synchronously, so the only
  // run that reaches `setTicked` is the one that opens the element. Without the
  // guard an autosave coming back would reseed the ticks under the designer's
  // hands. SlotPickerDialog's effect is the same shape for the same reason.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setTicked(new Set(chosen.map((pick) => layerKey(pick))));
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open, chosen]);

  return (
    <dialog
      ref={dialog}
      className="layer-pick-dialog slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      {/* The element stays mounted while its contents do not: `showModal` is a
          method on it, and a ref to something React has not rendered is null. */}
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {`${subject} · ${t("betaFlowExposureLayersEdit")}`}
          </h2>
          {measured.length === 0 ? (
            <p className="step-sum">{t("betaFlowExposedLayersNoLayout")}</p>
          ) : (
            <>
              <p className="step-sum">{t(intro)}</p>
              {/* The list and the figure side by side: `이 리스트 선택 팝업
                  오른쪽 섹션에 레이어별 이미지가 뜨게 해서, 사용자가 레이어를
                  선택하는 것에 따라서 어떤 패턴들이 노광되는지 이미지로 확인할
                  수 있게.` */}
              <div className="layer-pick-body">
                <div className="layer-pick-choices">
                  <ul className="layer-pick-list">
                    {rows.map((row) => (
                      /* `data-locked` AND NOT A SECOND CLASS, which is
                         `.step-row[data-dragging]`'s idiom on this surface and
                         is what lets the stylesheet tell a locked row from a
                         busy one. Every box on this list carries `disabled`
                         while a save is out, so a rule keyed on
                         `input:disabled` would fade the whole list under the
                         designer's hands each time autosave fired.
                         design-system.css says exactly this on
                         `.field > :is(input, select, textarea):disabled`: it
                         cannot see that difference itself and needs the
                         component to mark it. */
                      <li
                        className="layer-pick-row"
                        data-locked={row.locked ? "true" : undefined}
                        key={row.key}
                      >
                        {/* The wrapping label names the box, and its text is
                            the layer key and what the layout measured on it, so
                            the name contains the visible text and WCAG 2.5.3
                            holds by construction. Two rows cannot share it,
                            because a layer appears on this list once. */}
                        <label>
                          {/* NATIVE `disabled` FOR A LOCKED ROW, WHICH IS THE
                              OPPOSITE OF WHAT 확인 BELOW DOES AND RESTS ON THE
                              SAME ARGUMENT. A control takes `aria-disabled`
                              when it is unavailable for a moment a reader may
                              be standing in, because a `disabled` element
                              cannot hold focus and the reader would be dropped
                              to the document when the state changed. A
                              field-block row has no such moment: it is never
                              going to become available, it is a fact on a list
                              rather than a control, and leaving it out of the
                              tab order is the honest reading of
                              `선택은 안되게 해`. */}
                          <input
                            type="checkbox"
                            name={`exposureLayer${row.key}`}
                            checked={ticked.has(row.key)}
                            disabled={busy || row.locked}
                            onChange={() => setTicked(toggled(ticked, row.key))}
                          />
                          {/* The user agent's own checkbox, unlike the radios
                              on this surface, which are drawn. D107 found the
                              native radio inverted across the two themes: the
                              filled state was the unchosen one in dark. What a
                              checkbox puts in the box is a mark rather than a
                              fill, so its two states differ by the mark being
                              there at all, which no colour scheme turns
                              around. */}
                          <span className="body-strong">{row.key}</span>
                          <span className="step-sum">
                            {row.areaUm2 === null
                              ? t("betaFlowLayoutDeleted")
                              : squareMillimetres(row.areaUm2)}
                          </span>
                          {/* The greyed row says it cannot be pressed and says
                              nothing about why, and the why is the whole reason
                              it is shown at all:
                              `해당 레이어가 존재는 한다는것만 알려주면 될듯.` */}
                          {row.locked ? (
                            <span className="step-sum">
                              {t("betaFlowExposureLayerFieldBlock")}
                            </span>
                          ) : null}
                          <OtherDoses names={alsoWrittenBy?.(row.key) ?? ""} />
                        </label>
                      </li>
                    ))}
                  </ul>
                  {/* The one thing a tick list cannot say on its own. Said
                      whenever nothing is ticked, including the moment the
                      designer unticks the last box, because that gesture is how
                      a dose gets back to every pattern layer and it has to be
                      legible as a choice rather than as an emptied form.

                      THE COUNT 확인 WOULD SEND AND NOT THE COUNT OF TICKS, which
                      differ by a locked row whose key the seeding put in the
                      set: a hand-edited row naming the field blocks opens with
                      its box ticked and greyed, and `pickedLayers` drops it.
                      Counting the ticks would promise a layer the minutes never
                      carry, and reading nought of them as every pattern layer is
                      right, because that is exactly what the press stores. */}
                  <p className="step-sum">
                    {picked.length === 0
                      ? t(noneChosenNote)
                      : countPhrase(picked.length, "betaFlowExposedLayers", lang)}
                  </p>
                </div>
                <ExposureLayerFigure
                  open={open}
                  measured={measured}
                  patternFileId={patternFileId}
                  shown={shown}
                />
              </div>
            </>
          )}
          <div className="record-actions">
            {/* `aria-disabled` and never `disabled`: a `disabled` element cannot
                hold focus, so a reader who reached this control before ticking
                a box would be dropped to the document the moment the list
                changed its state. Available at any number of ticks, nought
                included, because nought is every pattern layer and is a storable
                answer. */}
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "primary",
                tone: "neutral",
              })}
              aria-disabled={busy || undefined}
              onClick={() => {
                if (busy) return;
                onConfirm(picked);
                dialog.current?.close();
              }}
            >
              {t("confirm")}
            </button>
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "secondary",
                tone: "neutral",
              })}
              onClick={() => dialog.current?.close()}
            >
              {t("cancel")}
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

/** Which other doses write this row's layer, so ticking it here is read as a second write and not as a move. */
function OtherDoses({ names }: { readonly names: string }) {
  const { t } = useLanguage();
  if (names === "") return null;
  return <span className="step-sum">{t("betaFlowExposureLayerAlso").replace("{doses}", names)}</span>;
}
