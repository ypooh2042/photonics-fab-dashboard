"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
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
 * here and does not take the designer off the page they were typing on.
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

  async function download() {
    if (busy) return;
    setBusy(true);
    setFailure(await downloadFailure());
    setBusy(false);
  }

  async function downloadFailure(): Promise<DictKey | null> {
    if ((await onBeforeDownload()).length > 0) return "betaFlowFileDownloadUnsaved";
    try {
      const response = await fetch(`/api/beta/flows/file/${chipId}`);
      if (!response.ok) return ACCOUNT_ERROR_KEYS[response.status === 401 ? "unauthorized" : "internal"];
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.json`;
      link.click();
      URL.revokeObjectURL(url);
      return null;
    } catch {
      return ACCOUNT_ERROR_KEYS.internal;
    }
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
        aria-disabled={busy || undefined}
        onClick={() => void download()}
      >
        {t(busy ? "betaFlowFileDownloading" : "betaFlowFileDownload")}
      </button>
      {failure === null ? null : (
        <p className="notice notice-error" role="alert">
          {t(failure)}
        </p>
      )}
    </>
  );
}
