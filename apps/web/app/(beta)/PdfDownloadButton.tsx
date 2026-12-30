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
 */
export default function PdfDownloadButton({
  path,
  label = "betaPdfDownload",
  prominence = "secondary",
}: {
  readonly path: string;
  readonly label?: DictKey;
  readonly prominence?: "secondary" | "quiet";
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DictKey | null>(null);

  async function press() {
    if (busy) return;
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
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void press()}
      >
        {t(busy ? "betaPdfMaking" : label)}
      </button>
      {failure === null ? null : (
        <p className="notice notice-error" role="alert">
          {t(failure)}
        </p>
      )}
    </>
  );
}
