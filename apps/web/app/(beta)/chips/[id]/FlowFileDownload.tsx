"use client";

import DismissDialog from "../../DismissDialog";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { noticeGroups } from "@/lib/beta/flow-file-report";
import type { Remark } from "@/lib/beta/flow-file-says";
import type { FlowFileText } from "@/lib/beta/flow-file-write";
import type { DictKey } from "@/lib/i18n";

/**
 * Hands the designer this flow as a file they can edit and put back in as a new
 * one (flow-file-write.ts).
 *
 * WAITS FOR THE EDITOR TO SAVE FIRST, because the file is written from the row
 * and a dose typed a moment ago is not on it yet. A value that could not be
 * saved stops the download, for the reason it stops a duplicate: the file would
 * hold another value than the screen.
 *
 * Fetched rather than followed as a link, so a session that has ended says so
 * here and does not take the designer off the page they were typing on, and so
 * a long list of omitted values can open without pushing the editor down.
 */
export default function FlowFileDownload({
  chipId,
  name,
  onBeforeDownload,
}: {
  readonly chipId: number;
  readonly name: string;
  /** The editor's `flush`: what is still unsaved after it. */
  readonly onBeforeDownload: () => Promise<readonly unknown[]>;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DictKey | null>(null);
  const [unwritten, setUnwritten] = useState<readonly Remark[]>([]);

  async function download() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setUnwritten([]);
    setFailure(await downloadFailure());
    setBusy(false);
  }

  async function downloadFailure(): Promise<DictKey | null> {
    if ((await onBeforeDownload()).length > 0) return "betaFlowFileDownloadUnsaved";
    try {
      const response = await fetch(`/api/beta/flows/file/${chipId}`);
      if (!response.ok) return ACCOUNT_ERROR_KEYS[response.status === 401 ? "unauthorized" : "internal"];
      const { text, notices } = (await response.json()) as FlowFileText;
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setUnwritten(notices);
      return null;
    } catch {
      return ACCOUNT_ERROR_KEYS.internal;
    }
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void download()}
      >
        {t(busy ? "betaFlowFileDownloading" : "betaFlowFileDownload")}
      </button>
      <DismissDialog
        open={failure !== null || unwritten.length > 0}
        heading={t("betaFlowFileDownload")}
        onClose={() => {
          setFailure(null);
          setUnwritten([]);
        }}
      >
        {failure === null ? null : (
          <p className="notice notice-error" role="alert">
            {t(failure)}
          </p>
        )}
        {unwritten.length === 0 ? null : (
          <div role="status">
            <p className="notice notice-warn">{t("betaFlowFileDownloadNotices")}</p>
            <ul className="completion-owed">
              {noticeGroups(unwritten).map(({ says, places }) => (
                <li key={says}>
                  <p className="caption-strong">{says}</p>
                  {places.map((place, at) => (
                    <p className="step-sum" key={at}>
                      {place}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DismissDialog>
    </>
  );
}
