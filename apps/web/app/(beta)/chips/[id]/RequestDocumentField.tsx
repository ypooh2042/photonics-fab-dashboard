"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { deleteBeta, postBetaForm, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { formatBytes } from "@/lib/beta/bytes";
import DeleteButton from "../../DeleteButton";
import { DownloadIcon, PlusIcon } from "../../glyphs";

/**
 * The document a dicing request goes out with.
 *
 * 다이싱 의뢰 설명 PDF 업로드 기능 추가. NNFC 의뢰에 필요하다. Its own card
 * rather than a box in the parameter run, because it is a file and not a value:
 * the parameter form saves every box at once under 이 스텝 저장, and an upload
 * lands on its own as soon as it is picked. Putting it among the boxes would
 * have made one of them behave differently from the rest with nothing saying
 * so.
 *
 * The download is an ordinary link rather than a button, because what it does
 * is open a URL. The route answers with `content-disposition: attachment`, so
 * the browser saves the file rather than rendering it in a viewer inside this
 * origin; lib/beta/step-files.ts says why a PDF gets that treatment where a
 * spin curve's picture does not.
 */

export interface RequestFileView {
  readonly id: number;
  readonly name: string;
  readonly byteSize: number;
}

export default function RequestDocumentField({
  stepId,
  file,
  editable,
}: {
  readonly stepId: number;
  readonly file: RequestFileView | null;
  readonly editable: boolean;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  /* Whether the can's question is open. The caller holds it, which is
     `DeleteButton`'s own rule, and this card is the caller. */
  const [armed, setArmed] = useState(false);
  const canRef = useRef<HTMLButtonElement>(null);
  const fileId = useId();
  /* `widget`, because the box here is a label in front of a hidden input and no
     width could size it. It was `null`, which said that and also said "nobody
     has sized this" at nine other call sites; D331 is that split, and
     field-width.ts's member carries the figures. The sentence under it used to
     be bound by a second `useId()` and an `aria-describedby` written out beside
     it, which is the pair that could come apart; it is one call now. */
  const box = fieldMarkup({
    base: fileId,
    caption: `${t("betaFlowDicingRequestHeading")} · ${t("betaFlowDicingRequestPick")}`,
    width: "widget",
    drawn: { hint: true },
  });

  function disarm() {
    setArmed(false);
    setFailure(null);
    canRef.current?.focus();
  }

  async function remove() {
    setBusy(true);
    setFailure(null);
    const result = await deleteBeta(`/api/beta/flow-steps/${stepId}/request`, {});
    if (!result.ok) {
      // The question stays open, so the message lands under the warning that
      // asked it and the designer can press again. SlotControls' close does the
      // same thing for the same reason.
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    // Both in one commit. SlotControls measured what the other order costs:
    // with `busy` already false and the question still armed, the refresh's
    // round trip leaves a live confirm on screen and a second press repeats
    // the command.
    setBusy(false);
    setArmed(false);
    router.refresh();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setFailure(null);

    const result = await postBetaForm<{ fileId: number }>(
      `/api/beta/flow-steps/${stepId}/request`,
      new FormData(form),
    );

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    // Cleared only on success, so a refused file is still in the box and the
    // designer can read the message against what they actually picked.
    formRef.current?.reset();
    setChosen(null);
    router.refresh();
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaFlowDicingRequestHeading")}</span>
        {file === null ? null : <span className="step-sum">{formatBytes(file.byteSize)}</span>}
      </div>

      {file === null ? (
        <p className="step-sum">{t("betaFlowDicingRequestNone")}</p>
      ) : (
        <>
          <p className="step-sum">{file.name}</p>
          {/* In a control row rather than inside the sentence, where the word
              was. `.icon-btn` is a 20px grid cell and grid is block-level, so
              mid-paragraph it would take a line of its own and break the line
              box of the filename beside it. */}
          <div className="record-actions">
            <a
              className="icon-btn"
              href={`/api/beta/step-files/${file.id}`}
              aria-label={`${file.name} · ${t("betaFlowDicingRequestOpen")}`}
            >
              <DownloadIcon />
            </a>
            {/* D25. Beside the download rather than inside the form below,
                because it acts on the file that is here and the form is about
                the next one. The can arms and a second press commits, which is
                what this surface asks for a destructive act with nothing to
                type back; step-files.ts carries why that is the weight. */}
            {editable ? (
              <DeleteButton
                ref={canRef}
                subject={file.name}
                armed={armed}
                disabled={busy}
                onPress={() => (armed ? disarm() : setArmed(true))}
              />
            ) : null}
          </div>
          {armed ? (
            <>
              <p className="notice notice-error">{t("betaFlowDicingRequestRemoveWarning")}</p>
              <div className="record-actions record-confirm">
                <button
                  type="button"
                  className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
                  disabled={busy}
                  // Its own word and not the can's, so the page holds no two
                  // controls answering to one name: SlotControls measured a
                  // close driven by name pressing the can twice and closing
                  // nothing.
                  aria-label={`${file.name} · ${t(busy ? "betaFlowDicingRequestRemoving" : "betaFlowDicingRequestRemoveConfirm")}`}
                  onClick={() => void remove()}
                >
                  {t(busy ? "betaFlowDicingRequestRemoving" : "betaFlowDicingRequestRemoveConfirm")}
                </button>
                <button
                  type="button"
                  className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
                  disabled={busy}
                  aria-label={`${file.name} · ${t("cancel")}`}
                  onClick={disarm}
                >
                  {t("cancel")}
                </button>
              </div>
              {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
            </>
          ) : null}
        </>
      )}

      {editable ? (
        <form className="form-stack" onSubmit={submit} ref={formRef}>
          <div className={box.className}>
            <div className="file-field">
              {/* MEASURED: the label below was this input's only <label>, so
                  the name a screen reader gave it was that label's text. With
                  the text replaced by an aria-hidden glyph the name came back
                  empty, so the name is written here instead. What the file is
                  for, how large it may be and that a second one replaces the
                  first still go through describedby. */}
              <input
                className="file-input"
                id={fileId}
                name="file"
                type="file"
                accept=".pdf,application/pdf"
                required
                disabled={busy}
                {...box.control}
                onChange={(event) => setChosen(event.currentTarget.files?.[0]?.name ?? null)}
              />
              <label className="file-pick icon-btn" htmlFor={fileId}>
                <PlusIcon />
              </label>
              {/* Always in the DOM and empty until there is a name, because a
                  live region inserted at the same moment as its text does not
                  announce. */}
              <span className="file-chosen" aria-live="polite">
                {chosen}
              </span>
            </div>
            <small id={box.id.hint}>{t("betaFlowDicingRequestNote")}</small>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
          <button
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
            type="submit"
            disabled={busy}
          >
            {busy
              ? t("betaFlowDicingRequestUploading")
              : t(file === null ? "betaFlowDicingRequestUpload" : "betaFlowDicingRequestReplace")}
          </button>
        </form>
      ) : null}
    </div>
  );
}
