"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { LayoutEntry } from "@/lib/beta/layouts";
import type { DictKey } from "@/lib/i18n";
import ToolsMenu from "../ToolsMenu";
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
  const ready = layout.analysis === "ready" ? layout : null;
  const rows = TOOLS.filter((row) => ready !== null || !row.readsLayers);

  return (
    <>
      <ToolsMenu
        name={`${subject} · ${t("betaLayoutsTools")}`}
        anchor={`--layout-tools-${layout.id}`}
        rows={rows.map(({ tool, label }) => ({ label: t(label), onSelect: () => setOpen(tool) }))}
      />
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
