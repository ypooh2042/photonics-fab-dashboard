"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type ComponentProps } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { utf8Text } from "@/lib/beta/flow-file-bytes";
import { MAX_FLOW_FILE_BYTES } from "@/lib/beta/flow-file-format";
import { say } from "@/lib/beta/flow-file-says";
import type { FlowFileAnswer } from "@/lib/beta/flow-file-preview";
import FlowFilePreviewForm from "./FlowFilePreviewForm";
import FlowFileProblems from "./FlowFileProblems";

type Answer = (
  | Extract<FlowFileAnswer, { ok: false }>
  | (Extract<FlowFileAnswer, { ok: true }> & { readonly text: string })
) & {
  /** This is what 만들기 came back with in place of a flow: the lists moved after the check. */
  readonly changed?: boolean;
};

/**
 * A flow made from a file the designer had an assistant write: `사용자가 자신의
 * AI 등으로 커스터마이징 하기 쉽게 하려고`.
 *
 * TWO PANES IN ONE DIALOG. The first takes the text, by picking a file, dropping
 * one or pasting, and lists what is wrong with it. The second shows what would
 * be made and asks for the two things the file does not decide, the name and the
 * layout. A picked or a dropped file is checked at once, because there is
 * nothing to do to it first; a pasted one waits for 검사.
 *
 * It only ever makes a new flow. Nothing here writes over one.
 */
export default function FlowFileImport({
  headingId,
  onReturn,
  creating,
  onCreate,
  cancel,
}: {
  readonly headingId: string;
  readonly onReturn: () => void;
  readonly creating: boolean;
  readonly onCreate: ComponentProps<typeof FlowFilePreviewForm>["onCreate"];
  readonly cancel: React.ReactNode;
}) {
  const { t, lang } = useLanguage();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [dropping, setDropping] = useState(false);
  /** Counts the checks, so an answer to a text that has since been replaced is dropped. */
  const asked = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);

  // A check can replace hundreds of lines while focus is still on the bottom
  // action. Start reading at the new result, including after a stale preview.
  const focusHeading = useEffectEvent(() => {
    heading.current?.focus({ preventScroll: true });
    const dialog = heading.current?.closest("dialog");
    if (dialog) dialog.scrollTop = 0;
  });
  useEffect(() => {
    if (answer || failure) focusHeading();
  }, [answer, failure]);
  const fileId = useId();
  const textBox = fieldMarkup({ base: useId(), caption: t("betaFlowFileText"), width: "prose", drawn: { hint: true } });

  // The whole dialog accepts drops only while this pane is mounted.
  const drop = useEffectEvent((file: File | undefined) => {
    if (!creating) void take(file);
  });
  useEffect(() => {
    const dialog = heading.current?.closest("dialog");
    if (!dialog) return;
    focusHeading();
    function over(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) setDropping(true);
    }
    function leave() {
      setDropping(false);
    }
    function accept(event: DragEvent) {
      leave();
      drop(event.dataTransfer?.files[0]);
    }
    dialog.addEventListener("dragover", over);
    dialog.addEventListener("dragleave", leave);
    dialog.addEventListener("drop", accept);
    return () => {
      asked.current += 1;
      dialog.removeEventListener("dragover", over);
      dialog.removeEventListener("dragleave", leave);
      dialog.removeEventListener("drop", accept);
    };
  }, []);

  function rewrite(next: string) {
    asked.current += 1;
    setText(next);
    setAnswer(null);
    setFailure(null);
    setBusy(false);
  }

  /** What is wrong with the file itself, said here and never sent. */
  function refuseFile(says: string) {
    setAnswer({ ok: false, more: 0, problems: [{ where: t("betaFlowFileWhereFile"), path: null, says, value: null }] });
  }

  /** The size is asked here as well as on the server, so a video dropped by mistake is not read and sent first. */
  function tooBig(bytes: number): boolean {
    if (bytes <= MAX_FLOW_FILE_BYTES) return false;
    refuseFile(say("betaFlowFileTooBig", lang, { max: `${MAX_FLOW_FILE_BYTES / 1_000_000}\u00a0MB` }));
    return true;
  }

  /** `changed` when it is asked again because 만들기 found another plan than the one on the screen. */
  async function check(written: string, changed = false) {
    if (tooBig(new Blob([written]).size)) return;
    asked.current += 1;
    const mine = asked.current;
    setBusy(true);
    setFailure(null);
    const result = await postBeta<FlowFileAnswer>("/api/beta/flows/file/check", { text: written });
    if (mine !== asked.current) return;
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setAnswer(result.data.ok ? { ...result.data, text: written, changed } : { ...result.data, changed });
  }

  async function take(file: File | undefined) {
    if (file === undefined) return;
    rewrite("");
    if (tooBig(file.size)) return;
    const mine = asked.current;
    const written = utf8Text(await file.arrayBuffer());
    if (mine !== asked.current) return;
    if (written === null) {
      refuseFile(t("betaFlowFileNotUtf8"));
      return;
    }
    setText(written);
    await check(written);
  }

  return (
    <>
      <div className="dialog-heading">
        <h2 ref={heading} tabIndex={-1} className="tagline" id={headingId}>
          {t(answer?.ok ? "betaFlowFilePreview" : "betaFlowFileImport")}
        </h2>
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
          disabled={creating}
          onClick={onReturn}
        >
          {t("betaFlowFileReturn")}
        </button>
      </div>
      {answer?.changed ? (
        <p className="notice notice-warn" role="alert">
          {t("betaFlowFileChanged")}
        </p>
      ) : null}
      {answer?.ok ? (
        <FlowFilePreviewForm
          answer={answer}
          busy={creating}
          onCreate={onCreate}
          cancel={cancel}
          recheckFailure={failure}
          onChanged={() => check(answer.text, true)}
          onBack={() => {
            rewrite("");
            heading.current?.focus();
          }}
        />
      ) : (
        <>
          {answer && <FlowFileProblems problems={answer.problems} more={answer.more} />}
          {failure && <p className="notice notice-error" role="alert">{t(failure.key)}</p>}
          {answer ? null : <p className="body">{t("betaFlowFileImportSays")}</p>}
          <span className="file-field">
            <a className="text-link" href="/api/beta/flows/file/guide" download>
              {t("betaFlowFileGetGuide")}
            </a>
            <a className="text-link" href="/api/beta/flows/file/example" download>
              {t("betaFlowFileGetExample")}
            </a>
          </span>
          <span className="file-field">
            <input
              className="file-input"
              id={fileId}
              type="file"
              accept=".json,.txt,.md,application/json"
              aria-label={t("betaFlowFilePick")}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void take(file);
              }}
            />
            <label
              className={`file-pick ${actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}`}
              htmlFor={fileId}
            >
              {t("betaFlowFilePick")}
            </label>
            <span className="file-chosen">{t(dropping ? "betaFlowFileDropNow" : "betaFlowFileDrop")}</span>
          </span>
          <label className={textBox.className}>
            <span>{t("betaFlowFileText")}</span>
            <textarea
              {...textBox.control}
              rows={answer ? 4 : 6}
              spellCheck={false}
              value={text}
              onChange={(event) => rewrite(event.target.value)}
            />
            <small id={textBox.id.hint}>{t("betaFlowFileTextHint")}</small>
          </label>
          <div className="record-actions">
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={busy || text.trim() === "" || undefined}
              onClick={() => {
                if (!busy && text.trim() !== "") void check(text);
              }}
            >
              {t(busy ? "betaFlowFileChecking" : "betaFlowFileCheck")}
            </button>
            {cancel}
          </div>
        </>
      )}
    </>
  );
}
