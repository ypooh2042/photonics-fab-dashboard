"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import type { SpinCurve } from "@/lib/beta/step-registry";
import type { DictKey } from "@/lib/i18n";
import { useSpinCurvePictures, type SpinCurvePicture } from "../../SpinCurveFigures";
import { CrossIcon } from "../../glyphs";

/**
 * A resist's spin curve on 공정 항목 관리, as one line of links.
 *
 * `공정 항목 관리에서 스핀 커브 사진 바로 보여주지 말고. 스핀커브사진 하이퍼링크로
 * 만들어서 누르면 팝업 떠서 보이게 해줘. 공간차지를 너무해서 다른 항목 보기가
 * 어렵다.` The drawn chart goes the same way as the photo, because the reason
 * given is the room, and the chart takes room too.
 *
 * Which pictures there are and what each is captioned is SpinCurveFigures'
 * list, which the coat stage's popup draws in place; this screen adds the link.
 */

/** What each picture's link says, which is the one thing this screen adds to the shared list. */
const LINK: Readonly<Record<SpinCurvePicture["kind"], DictKey>> = {
  photo: "betaCatalogSpinCurvePhotoLink",
  drawn: "betaCatalogSpinCurveChartLink",
};

export default function SpinCurveLinks({
  subject,
  name,
  imageFileId,
  spinCurve,
}: {
  /** What this row's controls are called, so each link's accessible name says whose curve it opens. */
  readonly subject: string;
  /** The entry's own name, which heads the popup. */
  readonly name: string;
  readonly imageFileId: number | null;
  readonly spinCurve: SpinCurve | null;
}) {
  const { t } = useLanguage();
  const figures = useSpinCurvePictures(name, imageFileId, spinCurve);

  if (figures.length === 0) return null;

  return (
    <p>
      {figures.map((figure, index) => (
        <Fragment key={figure.kind}>
          {index === 0 ? null : FACT_SEPARATOR}
          <FigureLink
            label={t(LINK[figure.kind])}
            accessibleName={`${subject} · ${t(LINK[figure.kind])}`}
            heading={factRun([name, t(figure.caption)])}
          >
            {figure.figure}
          </FigureLink>
        </Fragment>
      ))}
    </p>
  );
}

/**
 * A link that opens one picture in a popup.
 *
 * The dialog is mounted on the press, as `PatternPreviewDialog`'s caller does,
 * so a row nobody presses never fetches its photo. `showModal` carries Escape,
 * the inert page and focus back to the link on close.
 */
function FigureLink({
  label,
  accessibleName,
  heading,
  children,
}: {
  readonly label: string;
  readonly accessibleName: string;
  readonly heading: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="text-link" aria-label={accessibleName} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open ? (
        <FigureDialog heading={heading} onClose={() => setOpen(false)}>
          {children}
        </FigureDialog>
      ) : null}
    </>
  );
}

function FigureDialog({
  heading,
  onClose,
  children,
}: {
  readonly heading: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="figure-dialog slot-pick-dialog" aria-labelledby={headingId} onClose={onClose}>
      <div className="figure-dialog-head">
        <h2 className="tagline" id={headingId}>
          {heading}
        </h2>
        <button
          type="button"
          className={actionClass({ form: "glyph", tone: "neutral" })}
          aria-label={t("close")}
          onClick={() => dialog.current?.close()}
        >
          <CrossIcon />
        </button>
      </div>
      {children}
    </dialog>
  );
}
