"use client";

import type { ReactNode } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { SpinCurve } from "@/lib/beta/step-registry";
import type { DictKey } from "@/lib/i18n";
import CatalogFigure from "./CatalogFigure";
import CatalogImage from "./CatalogImage";
import SpinCurveChart from "./SpinCurveChart";

/**
 * A resist's spin curve as the pictures it carries: the photo somebody
 * uploaded, then the chart drawn from the points somebody typed in.
 *
 * ONE LIST FOR TWO SCREENS THAT SHOW IT TWO WAYS. 공정 항목 관리 puts each
 * picture behind a link (SpinCurveLinks), and a coat stage's popup draws them
 * beside the RPM box, because 그래야 RPM 정할때 편할 것 같아서 and a popup over
 * that popup would cover the box being typed into. Which pictures exist, in
 * which order and under which caption is the same answer on both.
 */

export interface SpinCurvePicture {
  readonly kind: "photo" | "drawn";
  readonly caption: DictKey;
  readonly figure: ReactNode;
}

export function useSpinCurvePictures(
  name: string,
  imageFileId: number | null,
  spinCurve: SpinCurve | null,
): readonly SpinCurvePicture[] {
  const { t, lang } = useLanguage();
  return [
    ...(imageFileId === null
      ? []
      : [
          {
            kind: "photo",
            caption: "betaCatalogSpinCurvePhoto",
            figure: <CatalogImage fileId={imageFileId} alt={`${name} ${t("betaCatalogFieldSpinCurveImage")}`} />,
          } as const,
        ]),
    ...(spinCurve === null
      ? []
      : [
          {
            kind: "drawn",
            caption: "betaCatalogSpinCurveDrawn",
            figure: <SpinCurveChart points={spinCurve} lang={lang} />,
          } as const,
        ]),
  ];
}

/** The pictures drawn in place, each over its caption, and nothing at all for an entry that carries none. */
export default function SpinCurveFigures({
  name,
  imageFileId,
  spinCurve,
}: {
  readonly name: string;
  readonly imageFileId: number | null;
  readonly spinCurve: SpinCurve | null;
}) {
  const { t } = useLanguage();
  return useSpinCurvePictures(name, imageFileId, spinCurve).map((picture) => (
    <CatalogFigure key={picture.kind} caption={`${name} · ${t(picture.caption)}`}>
      {picture.figure}
    </CatalogFigure>
  ));
}
