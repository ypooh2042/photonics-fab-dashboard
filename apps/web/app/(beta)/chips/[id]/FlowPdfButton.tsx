"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import { actionClass } from "@/lib/beta/action-weight";
import { downloadPdf } from "@/lib/beta/pdf/download";
import DismissDialog from "../../DismissDialog";
import BuilderDialog from "../../loadings/BuilderDialog";

/**
 * The flow's own PDF, off the editor's head.
 *
 * WHATEVER IS STILL BEING SAVED IS SENT FIRST, because the document is made from
 * the stored flow: a figure typed a moment ago would otherwise be on the screen
 * and not on the paper. A step that could not be saved stops the download and is
 * said, for the same reason.
 *
 * Only a flow with saved Jobs asks about including them. A failed export
 * opens a separate message so the action row keeps its height.
 */
export default function FlowPdfButton({
  chipId,
  hasJobs,
  flush,
}: {
  readonly chipId: number;
  /** Whether any e-beam step of this flow is in a saved Batch. */
  readonly hasJobs: boolean;
  /** Sends every unsaved edit and answers with the steps it could not save. */
  readonly flush: () => Promise<readonly unknown[]>;
}) {
  const { t } = useLanguage();
  const [asking, setAsking] = useState(false);
  const [withJobs, setWithJobs] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DictKey | null>(null);

  async function make(jobs: boolean) {
    setBusy(true);
    setFailure(null);
    const unsaved = await flush();
    setFailure(
      unsaved.length > 0
        ? "betaPdfUnsaved"
        : await downloadPdf(`/api/beta/flows/${chipId}/pdf?jobs=${jobs ? 1 : 0}`),
    );
    setBusy(false);
  }

  function press() {
    if (busy) return;
    if (!hasJobs) {
      void make(false);
      return;
    }
    setWithJobs(true);
    setAsking(true);
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={press}
      >
        {t(busy ? "betaPdfMaking" : "betaPdfDownload")}
      </button>
      <DismissDialog open={failure !== null} heading={t("betaPdfDownload")} onClose={() => setFailure(null)}>
        {failure && <p className="notice notice-error" role="alert">{t(failure)}</p>}
      </DismissDialog>
      <BuilderDialog
        open={asking}
        heading={t("betaPdfDownload")}
        confirmLabel={t("betaPdfSave")}
        busy={busy}
        onConfirm={() => void make(withJobs)}
        onClose={() => setAsking(false)}
      >
        <label className="loading-pick">
          <input
            type="checkbox"
            name="pdfIncludeJobs"
            checked={withJobs}
            onChange={() => setWithJobs(!withJobs)}
          />
          <span className="body-strong">{t("betaPdfIncludeJobs")}</span>
        </label>
      </BuilderDialog>
    </>
  );
}
