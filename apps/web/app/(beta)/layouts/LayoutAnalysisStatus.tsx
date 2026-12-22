"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { RETRY_OFFERED } from "@/lib/beta/layout-analysis-state";
import type { FailedLayout, PendingLayout } from "@/lib/beta/layouts";

/**
 * Where a layout's analysis stands, on a card whose analysis has not landed.
 *
 * 파일 업로드를 하면 일단 카드에 나타나긴 하는데, svg 분석이 도는 도중에는 카드에
 * 로딩 동그라미가 돌면서 분석 중... 이라고 뜨게. Waiting in the queue and being
 * analyzed read the same, because to the designer both are the analysis not
 * being done yet.
 *
 * A failure prints its reason and offers 다시 분석, which puts the layout back
 * in the queue, unless running it again would only repeat the answer:
 * RETRY_OFFERED says which. The can on the card still deletes it.
 */
export default function LayoutAnalysisStatus({
  layout,
  subject,
}: {
  readonly layout: PendingLayout | FailedLayout;
  readonly subject: string;
}) {
  const { t } = useLanguage();

  if (layout.analysis !== "failed") {
    return (
      <div className="layout-analysis" role="status">
        <span className="analysis-spinner" aria-hidden="true" />
        <span className="meta">{t("betaLayoutsAnalyzing")}</span>
      </div>
    );
  }

  return (
    <div className="layout-analysis" data-failed="">
      <p className="notice notice-error">
        {[t("betaLayoutsAnalysisFailed"), t(ACCOUNT_ERROR_KEYS[layout.failure])].join(FACT_SEPARATOR)}
      </p>
      {RETRY_OFFERED[layout.failure] ? <ReanalyzeButton layoutId={layout.id} subject={subject} /> : null}
    </div>
  );
}

function ReanalyzeButton({ layoutId, subject }: { readonly layoutId: number; readonly subject: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  async function retry() {
    setBusy(true);
    setFailure(null);
    const result = await postBeta<{ layoutId: number }>("/api/beta/layouts/analysis", { layoutId });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
        disabled={busy}
        aria-label={`${subject} · ${t("betaLayoutsReanalyze")}`}
        onClick={retry}
      >
        {t("betaLayoutsReanalyze")}
      </button>
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </>
  );
}
