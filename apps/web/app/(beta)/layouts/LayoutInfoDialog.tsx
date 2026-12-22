"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { formatBytes } from "@/lib/beta/bytes";
import { patchBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_ACTION } from "@/lib/beta/field-width";
import type { LayoutLayer } from "@/lib/beta/layout-analysis";
import { extentMillimetres, patternBox } from "@/lib/beta/layout-extent";
import { foundMarksFact } from "@/lib/beta/layout-marks";
import { displayLayoutName } from "@/lib/beta/layout-name";
import type { LayoutEntry } from "@/lib/beta/layouts";
import CancelButton from "../CancelButton";
import RenameButton from "../RenameButton";
import SaveButton from "../SaveButton";

/**
 * 파일 정보: everything about a layout's file, and the one place its name is
 * changed.
 *
 * `그 수정 버튼을 ⁝버튼 아래로 넣자. 근데 그걸 "파일 정보"를 눌렀을 때 뜨는
 * 팝업에서 수정할 수 있도록 하자`, then `맨 위 파일 제목 옆에 펜 모양 버튼이 있어서
 * 그거 누르면 수정되는 형태로`. The card used to carry the pen beside its name and
 * the file size and pattern size in its facts; the owner wanted fewer buttons and
 * numbers on it, so all three came here and the card states the pattern region.
 *
 * THE NAME IS THE TITLE AND THE PEN TURNS THE TITLE INTO THE BOX, which is how
 * the card's own rename worked and is still the one rename: the same route and
 * its refusals, read under the box, 저장 on Enter and 취소 to drop the draft. Escape in the box drops the draft too and leaves the dialog open, so the
 * dialog's own Escape does not take the unsaved name and the dialog with it in
 * one press. Either way out hands focus back to the pen, because the box that
 * held it is gone.
 *
 * `ExposureTimeDialog`'S SHELL: `showModal()` for Escape, focus and the inert
 * page, `.slot-pick-dialog` for the paint, and 닫기 as the one way out besides
 * Escape. Nothing here is a tool reading the layers, so it is offered in every
 * analysis state; the measured facts say the analysis is still running, or
 * failed, in the words the card's own status uses.
 *
 * 정렬 마크 is where the marks on layer 99 are, for a designer to copy into an
 * aligned exposure's step by hand; lib/beta/layout-marks.ts says when they are
 * lettered. A layout analysed before marks were read says they are unmeasured
 * until scripts/read-align-marks.ts reads them.
 *
 * `.run-facts` AND NOT `.slot-facts`, for the long-label reason the stylesheet
 * gives the former. `패턴 크기 (99, 100 레이어 제외)` took the whole label track
 * at 400, and the values beside it broke inside `mm` and inside a coordinate;
 * below 734px the pairs now stack and each value has the dialog's width.
 */
export default function LayoutInfoDialog({
  open,
  layout,
  rowName,
  onClose,
}: {
  readonly open: boolean;
  readonly layout: LayoutEntry;
  /** What the pen and the dialog's buttons are called, which is the shown name until two records show one. */
  readonly rowName: string;
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const boxId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const returning = useRef(false);
  const shown = displayLayoutName(layout.originalFilename);
  const nameBox = fieldMarkup({ base: boxId, caption: t("betaLayoutsNameLabel"), width: "name", drawn: {} });

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function endEdit(): void {
    returning.current = true;
    setDraft(null);
    setFailure(null);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft === null) return;
    setBusy(true);
    setFailure(null);
    const result = await patchBeta<{ name: string }>("/api/beta/layouts", { layoutId: layout.id, name: draft });
    setBusy(false);
    if (!result.ok) {
      // The box stays open, so the refusal is read against what was typed.
      setFailure(result.failure);
      return;
    }
    endEdit();
    router.refresh();
  }

  const measured =
    layout.analysis === "ready"
      ? { size: extentMillimetres(patternBox(layout)), layers: layerList(layout.layers), marks: layout.alignMarks }
      : null;
  const unmeasured = t(layout.analysis === "failed" ? "betaLayoutsAnalysisFailed" : "betaLayoutsAnalyzing");
  const marks = measured?.marks ?? null;

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={() => {
        setDraft(null);
        setFailure(null);
        onClose();
      }}
    >
      {open ? (
        <>
          {draft === null ? (
            <div className="record-actions">
              <h2 className="tagline" id={headingId}>
                {shown}
              </h2>
              <RenameButton
                subject={rowName}
                onPress={() => setDraft(shown)}
                ref={(button) => {
                  if (button === null || !returning.current) return;
                  returning.current = false;
                  button.focus();
                }}
              />
            </div>
          ) : (
            <form onSubmit={save}>
              {/* The stored name stays the dialog's accessible name while the box says what it is becoming. */}
              <h2 className="said-aloud" id={headingId}>
                {shown}
              </h2>
              <div className="record-actions">
                <span className={FIELD_ACTION}>
                  <label className={nameBox.className}>
                    <span>{t("betaLayoutsNameLabel")}</span>
                    <input
                      name="name"
                      type="text"
                      autoFocus
                      disabled={busy}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Escape" || busy) return;
                        event.preventDefault();
                        endEdit();
                      }}
                      {...nameBox.control}
                    />
                  </label>
                  <SaveButton subject={rowName} action="betaRenameSave" busyAction="betaRenaming" busy={busy} />
                  <CancelButton subject={rowName} disabled={busy} onPress={endEdit} />
                </span>
              </div>
              {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
            </form>
          )}

          <dl className="run-facts">
            <dt>{t("betaLayoutsSize")}</dt>
            <dd>{formatBytes(layout.gdsByteSize)}</dd>
            <dt>{t("betaLayoutsPatternSize")}</dt>
            <dd>{measured?.size ?? unmeasured}</dd>
            <dt>{t("betaLayoutsLayerList")}</dt>
            <dd>{measured?.layers ?? unmeasured}</dd>
            <dt>{t("betaLayoutsAlignMarks")}</dt>
            <dd>{marks === null ? unmeasured : (foundMarksFact(marks) ?? t("noneLabelShort"))}</dd>
          </dl>

          <div className="record-actions">
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-label={`${rowName} · ${t("close")}`}
              onClick={() => dialog.current?.close()}
            >
              {t("close")}
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

/** Every layer the layout draws, template layers included, as `layer/datatype` in number order. */
function layerList(layers: readonly LayoutLayer[]): string {
  return [...layers]
    .sort((a, b) => a.layer - b.layer || a.datatype - b.datatype)
    .map((one) => `${one.layer}/${one.datatype}`)
    .join(", ");
}
