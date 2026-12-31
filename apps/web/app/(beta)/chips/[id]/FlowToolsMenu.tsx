"use client";

import { useLayoutEffect, useRef } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import ToolsMenu from "../../ToolsMenu";
import useFlowFileDownload from "./useFlowFileDownload";
import useFlowPdf from "./useFlowPdf";
import useFlowShare from "./useFlowShare";

/** Keyed by the flow, never by whether the menu or one of its dialogs is open.
 * A share command can still be in flight when its dialog is opened again. */
export default function FlowToolsMenu({
  chipId,
  name,
  createdAt,
  hasJobs,
  flush,
}: {
  readonly chipId: number;
  readonly name: string;
  readonly createdAt: string;
  readonly hasJobs: boolean;
  readonly flush: () => Promise<readonly unknown[]>;
}) {
  const { t } = useLanguage();
  const trigger = useRef<HTMLButtonElement>(null);
  // A late failure can interrupt typing. Preserve the field the browser
  // restored. If it had no target, focus may still be on the close button
  // until React removes it, so check after the dialog contents are gone.
  const closing = useRef(false);
  const restoreFocus = () => { closing.current = true; };
  useLayoutEffect(() => {
    if (!closing.current) return;
    closing.current = false;
    if (document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
  });
  const pdf = useFlowPdf({ chipId, hasJobs, flush, restoreFocus });
  const share = useFlowShare({ chipId, createdAt, onBeforeAsk: flush });
  const file = useFlowFileDownload({ chipId, name, onBeforeDownload: flush, restoreFocus });
  const formats = [pdf.busy && "PDF", file.busy && "JSON"].filter(Boolean).join(FACT_SEPARATOR);

  return (
    <>
      <span role="status" className="caption-strong">
        {formats && t("betaFlowToolsMaking").replace("{formats}", formats)}
      </span>
      <ToolsMenu
        name={`${name} · ${t("betaFlowTools")}`}
        anchor={`--flow-tools-${chipId}`}
        triggerRef={trigger}
        rows={[
          { label: t("betaPdfDownload"), onSelect: pdf.onSelect, busy: pdf.busy },
          { label: t("betaShareOpen"), onSelect: share.onSelect },
          { label: t("betaFlowFileDownload"), onSelect: file.onSelect, busy: file.busy },
        ]}
      />
      {pdf.dialog}
      {share.dialog}
      {file.dialog}
    </>
  );
}
