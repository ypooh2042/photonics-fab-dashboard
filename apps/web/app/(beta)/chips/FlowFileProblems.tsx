"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { problemReport, remarkSaid } from "@/lib/beta/flow-file-report";
import { say, type Remark } from "@/lib/beta/flow-file-says";

/** Everything wrong with a file at once, and 오류 복사, which hands the same list to whoever wrote it. */
export default function FlowFileProblems({
  problems,
  more,
}: {
  readonly problems: readonly Remark[];
  readonly more: number;
}) {
  const { t, lang } = useLanguage();
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const byHand = fieldMarkup({ base: useId(), caption: t("betaFlowFileCopy"), width: "prose", drawn: {} });
  const report = problemReport(problems, more, lang);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <>
      <p className="notice notice-error" role="alert">
        {say("betaFlowFileProblems", lang, { count: problems.length + more })}
      </p>
      <span className="file-field">
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
          onClick={() => void copy()}
        >
          {t("betaFlowFileCopy")}
        </button>
        <span className="file-chosen" aria-live="polite">
          {copied === "no" ? "" : t(copied === "yes" ? "betaFlowFileCopied" : "betaFlowFileCopyFailed")}
        </span>
      </span>
      {copied === "failed" ? (
        <label className={byHand.className}>
          <span>{t("betaFlowFileCopy")}</span>
          <textarea {...byHand.control} rows={6} readOnly value={report} onFocus={(event) => event.currentTarget.select()} />
        </label>
      ) : null}
      <ul className="completion-owed">
        {/* Keyed on the order, because two problems can read identically. */}
        {problems.map((problem, at) => (
          <li key={at}>
            <p className="caption-strong">{problem.where}</p>
            <p className="step-sum">{remarkSaid(problem, lang)}</p>
          </li>
        ))}
      </ul>
      {more === 0 ? null : <p className="step-sum">{say("betaFlowFileMore", lang, { count: more })}</p>}
    </>
  );
}
