"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import type { FlowFileAnswer } from "@/lib/beta/flow-file-preview";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { factRun } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { MAX_FLOW_NAME } from "@/lib/beta/flow-file-format";
import { noticeGroups } from "@/lib/beta/flow-file-report";
import { layoutPickRows, type LayoutChoiceView, type LayoutPick } from "@/lib/beta/layout-pick";
import { countPhrase } from "@/lib/i18n";
import { FlowReadout } from "./FlowReadoutButton";
import LayoutPickList from "./LayoutPickList";

/**
 * What a checked file would make, and 만들기.
 *
 * What goes to the server is the text and the two answers given here. The
 * preview is for reading: the server reads the text again and makes the flow
 * from that.
 *
 * The name is above the steps and the chosen layout is in the line over it,
 * because the buttons stay in view while the steps scroll: a designer can press
 * one without having reached the end.
 */
export default function FlowFilePreviewForm({
  answer,
  layouts,
  onBack,
}: {
  readonly answer: Extract<FlowFileAnswer, { ok: true }> & { readonly text: string };
  readonly layouts: readonly LayoutChoiceView[];
  /** Back to the first pane with nothing in it, for another file. */
  readonly onBack: () => void;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const { preview, notices, text } = answer;
  const [name, setName] = useState(preview.name);
  const [pending, setPending] = useState<LayoutPick>(preview.layoutId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const layoutHeading = useId();
  const nameBox = fieldMarkup({ base: useId(), caption: t("betaChipsFieldName"), width: "name", drawn: {} });
  const chosen = layouts.find((layout) => layout.id === pending);
  const blank = name.trim() === "";

  async function create() {
    if (busy || blank) return;
    setBusy(true);
    setFailure(null);
    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "create_chip_from_file",
      text,
      name,
      layoutId: pending,
    });
    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    // NewChipForm's order: the listing a designer comes back to has the new row.
    router.refresh();
    router.push(`/chips/${result.data.chip.id}`);
  }

  return (
    <>
      <p className="step-sum">
        {factRun([
          ...preview.facts,
          chosen === undefined ? t("betaChipsNoLayout") : chosen.name,
          countPhrase(preview.steps.length, "betaChipsSteps", lang),
        ])}
      </p>
      <label className={nameBox.className}>
        <span>{t("betaChipsFieldName")}</span>
        <input
          {...nameBox.control}
          type="text"
          maxLength={MAX_FLOW_NAME}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {notices.length === 0 ? null : (
        <>
          <p className="notice notice-warn">{t("betaFlowFileNotices")}</p>
          <ul className="completion-owed">
            {noticeGroups(notices).map(({ says, places }) => (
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
        </>
      )}
      <FlowReadout steps={preview.steps} />
      <div className="completion-step">
        <p className="caption-strong" id={layoutHeading}>
          {t("betaChipsFieldLayout")}
        </p>
        <div role="group" aria-labelledby={layoutHeading}>
          <LayoutPickList
            rows={layoutPickRows({ kind: "none" }, layouts, t)}
            pending={pending}
            onPick={(pick) => {
              if (!busy) setPending(pick);
            }}
          />
        </div>
      </div>
      {failure ? (
        <p className="notice notice-error" role="alert">
          {t(failure.key)}
        </p>
      ) : null}
      <div className="record-actions">
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          aria-disabled={busy || blank || undefined}
          onClick={() => void create()}
        >
          {t(busy ? "betaChipsCreating" : "betaChipsCreate")}
        </button>
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onBack();
          }}
        >
          {t("betaFlowFileOther")}
        </button>
      </div>
    </>
  );
}
