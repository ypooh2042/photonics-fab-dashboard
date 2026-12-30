"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import { actionClass } from "@/lib/beta/action-weight";
import { downloadPdf } from "@/lib/beta/pdf/download";

/**
 * A press that makes a PDF and saves it, saying it is busy while the server
 * works and why when it could not.
 *
 * `aria-disabled` and not `disabled` while busy, so a reader who pressed it from
 * the keyboard is still standing on it when the file arrives.
 *
 * `saving` IS THE PAGE'S OWN WRITE BEING ON ITS WAY. The server makes the file
 * from what is stored, so a press in that moment gave the arrangement from before
 * the edit the reader had just confirmed. The button takes no press until the
 * write has answered and says that it is saving; it does not hold the press and
 * send it later, because a write that is refused would then give the old file to
 * somebody who asked for the new one.
 */
export default function PdfDownloadButton({
  path,
  label = "betaPdfDownload",
  prominence = "secondary",
  saving = false,
}: {
  readonly path: string;
  readonly label?: DictKey;
  readonly prominence?: "secondary" | "quiet";
  readonly saving?: boolean;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DictKey | null>(null);

  async function press() {
    if (busy || saving) return;
    setBusy(true);
    setFailure(null);
    setFailure(await downloadPdf(path));
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence, tone: "neutral" })}
        aria-disabled={busy || saving || undefined}
        aria-busy={busy || undefined}
        onClick={() => void press()}
      >
        {t(busy ? "betaPdfMaking" : saving ? "saving" : label)}
      </button>
      {failure === null ? null : (
        <p className="notice notice-error" role="alert">
          {t(failure)}
        </p>
      )}
    </>
  );
}
