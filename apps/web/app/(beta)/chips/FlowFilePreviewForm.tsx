"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { FlowFileAnswer } from "@/lib/beta/flow-file-preview";
import { actionClass } from "@/lib/beta/action-weight";
import type { z } from "zod";
import type { flowCommandSchema } from "@/lib/beta/flows";
import type { PostFailure } from "@/lib/beta/client";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { factRun } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { MAX_FLOW_NAME } from "@/lib/beta/flow-file-format";
import { layersNotDrawn, noticeGroups } from "@/lib/beta/flow-file-report";
import { say } from "@/lib/beta/flow-file-says";
import { layoutPickRows, type LayoutPick } from "@/lib/beta/layout-pick";
import { countPhrase } from "@/lib/i18n";
import { FlowReadout } from "./FlowReadoutButton";
import LayoutPickList from "./LayoutPickList";

/** The two refusals that mean the lists moved under a file that had read clean. */
const MOVED: readonly string[] = [ACCOUNT_ERROR_KEYS.flow_file_changed, ACCOUNT_ERROR_KEYS.flow_file_invalid];

/**
 * What a checked file would make, and 만들기.
 *
 * What goes to the server is the text, the two answers given here and which plan
 * was on the screen. The preview is for reading: the server reads the text again
 * and makes the flow from that, or makes nothing where that is another plan than
 * this one. Then the check is asked again and its answer takes this one's place,
 * with the name and the layout chosen here kept.
 *
 * A LAYOUT IS SENT ONLY WHERE ITS NAME IS ON THE SCREEN. The list came with the
 * check, so one uploaded since the page was opened is in it.
 *
 * What the file leaves to check comes first. The layout picker and its one
 * warning stay together above the steps, so changing layouts never leaves a
 * second copy of the warning elsewhere in a long preview.
 */
export default function FlowFilePreviewForm({
  answer,
  recheckFailure,
  onChanged,
  onBack,
  busy,
  onCreate,
  cancel,
}: {
  readonly answer: Extract<FlowFileAnswer, { ok: true }> & { readonly text: string };
  /** Why the check could not be asked again, when it could not. */
  readonly recheckFailure: PostFailure | null;
  /** Asks the check again, after which `answer` is what the file makes now. */
  readonly onChanged: () => Promise<void>;
  /** Back to the first pane with nothing in it, for another file. */
  readonly onBack: () => void;
  readonly busy: boolean;
  readonly onCreate: (
    command: Extract<z.input<typeof flowCommandSchema>, { type: "create_chip_from_file" }>,
    refused: (error: PostFailure) => Promise<void>,
  ) => Promise<void>;
  readonly cancel: React.ReactNode;
}) {
  const { t, lang } = useLanguage();
  const { preview, notices, more, layouts, fingerprint, text } = answer;
  const [name, setName] = useState(preview.name);
  const [pending, setPending] = useState<LayoutPick>(preview.layoutId);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const layoutHeading = useId();
  const nameBox = fieldMarkup({ base: useId(), caption: t("betaFlowFileKeyName"), width: "name", drawn: {} });
  const chosen = layouts.find((layout) => layout.id === pending && layout.analysis === "ready");
  const notDrawn = layersNotDrawn(preview.layers, chosen);
  const said = failure ?? recheckFailure;
  const blank = name.trim() === "";
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (failure) alert.current?.focus();
  }, [failure]);

  async function create() {
    if (busy || blank) return;
    setFailure(null);
    await onCreate({
      type: "create_chip_from_file",
      text,
      name,
      layoutId: chosen?.id ?? null,
      fingerprint,
    }, async (failure) => {
      if (MOVED.includes(failure.key)) await onChanged();
      else setFailure(failure);
    });
  }

  return (
    <>
      {said ? (
        <p className="notice notice-error" role="alert" tabIndex={-1} ref={alert}>
          {t(said.key)}
        </p>
      ) : null}
      {notices.length === 0 ? null : (
        <div className="file-differences">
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
          {more === 0 ? null : <p className="step-sum">{say("betaFlowFileMoreNames", lang, { count: more })}</p>}
        </div>
      )}
      <label className={nameBox.className}>
        <span>{t("betaFlowFileKeyName")}</span>
        <input
          {...nameBox.control}
          type="text"
          maxLength={MAX_FLOW_NAME}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="completion-step">
        <p className="caption-strong" id={layoutHeading}>
          {t("betaChipsFieldLayout")}
        </p>
        <div role="group" aria-labelledby={layoutHeading}>
          <LayoutPickList
            rows={layoutPickRows({ kind: "none" }, layouts, t)}
            pending={chosen?.id ?? null}
            onPick={(pick) => {
              if (!busy) setPending(pick);
            }}
          />
        </div>
        <div role="status">
          {notDrawn.length === 0 ? null : (
            <>
              <p className="notice notice-warn">{t("betaFlowFileLayersNotDrawn")}</p>
              {notDrawn.map((place, at) => (
                <p className="step-sum" key={at}>
                  {place}
                </p>
              ))}
            </>
          )}
        </div>
      </div>
      <div className="completion-step">
        <h3 className="caption-strong">{t("betaShareFlowHeading")}</h3>
        <p className="step-sum">
          {factRun([
            ...preview.facts,
            chosen === undefined ? t("betaChipsNoLayout") : chosen.name,
            countPhrase(preview.steps.length, "betaChipsSteps", lang),
          ])}
        </p>
      </div>
      <FlowReadout steps={preview.steps} />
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
        {cancel}
      </div>
    </>
  );
}
