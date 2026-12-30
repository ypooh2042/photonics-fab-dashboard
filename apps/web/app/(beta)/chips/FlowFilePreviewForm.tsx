"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import type { FlowFileAnswer } from "@/lib/beta/flow-file-preview";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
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
 * The name is above the steps and the chosen layout is in the line over it,
 * because the buttons stay in view while the steps scroll: a designer can press
 * one without having reached the end. What the layout does not draw is said up
 * there for the same reason, and in one line under the list as well, which is
 * where the designer is looking when a press on another layout changes it.
 */
export default function FlowFilePreviewForm({
  answer,
  recheckFailure,
  onChanged,
  onBack,
}: {
  readonly answer: Extract<FlowFileAnswer, { ok: true }> & { readonly text: string };
  /** Why the check could not be asked again, when it could not. */
  readonly recheckFailure: PostFailure | null;
  /** Asks the check again, after which `answer` is what the file makes now. */
  readonly onChanged: () => Promise<void>;
  /** Back to the first pane with nothing in it, for another file. */
  readonly onBack: () => void;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const { preview, notices, more, layouts, fingerprint, text } = answer;
  const [name, setName] = useState(preview.name);
  const [pending, setPending] = useState<LayoutPick>(preview.layoutId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const layoutHeading = useId();
  const nameBox = fieldMarkup({ base: useId(), caption: t("betaChipsFieldName"), width: "name", drawn: {} });
  const chosen = layouts.find((layout) => layout.id === pending && layout.analysis === "ready");
  const notDrawn = layersNotDrawn(preview.layers, chosen);
  const said = failure ?? recheckFailure;
  const blank = name.trim() === "";

  async function create() {
    if (busy || blank) return;
    setBusy(true);
    setFailure(null);
    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "create_chip_from_file",
      text,
      name,
      layoutId: chosen?.id ?? null,
      fingerprint,
    });
    if (!result.ok) {
      if (MOVED.includes(result.failure.key)) await onChanged();
      else setFailure(result.failure);
      setBusy(false);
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
          {more === 0 ? null : <p className="step-sum">{say("betaFlowFileMoreNames", lang, { count: more })}</p>}
        </>
      )}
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
      <FlowReadout steps={preview.steps} />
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
        {notDrawn.length === 0 ? null : <p className="notice notice-warn">{t("betaFlowFileLayersNotDrawn")}</p>}
      </div>
      {said ? (
        <p className="notice notice-error" role="alert">
          {t(said.key)}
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
