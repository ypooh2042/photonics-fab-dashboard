"use client";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DictKey } from "@/lib/i18n";
import { FloppyIcon } from "./glyphs";

/**
 * The control that commits an edit already open, at the foot of the form.
 *
 * A diskette at the owner's word: 저장은 작은 플로피디스크 버튼으로. Beside the
 * x that drops the same edit, so the two ends of one gesture are two cells of
 * the same size.
 *
 * ONLY A 저장, AND NEVER AN 추가 OR AN 올리기. The five forms this is on all had
 * a 저장 that writes a record that already exists. A form that creates one keeps
 * its word, because 올리기 and 다른 파일로 바꾸기 are different enough from each
 * other that a reader has to be told which one they are pressing, and because a
 * diskette beside a plus in one small form is two unlabelled cells where the
 * loud one is the one that sends.
 *
 * EVERY REMAINING CALLER IS A FORM'S OWN SUBMIT, which is why there is no
 * `onPress` and no `disabled` here. Both existed for the flow step, the one save
 * that was not in a <form> and the one that could be refused on the form's own
 * terms. That step autosaves and has no button at all, so what is left is five
 * forms that submit and are only ever marked spent while the write is out.
 *
 * `aria-disabled` AND NOT A NATIVE `disabled`, WHICH IS SHARPER HERE THAN ON
 * MOST CONTROLS. All five callers mark it only while `busy`, and `busy` begins
 * at the press: a keyboard reader holds focus on this button at the exact moment
 * the attribute would arrive. A native `disabled` takes an element out of the
 * tab order and drops focus to `<body>`, so they lose their place in the middle
 * of their own save, with nothing left but the `role="status"` sibling saying
 * 저장 중.... That is the sentence design-system.css already records for
 * `.button-primary[aria-disabled="true"]`, and the 의뢰 시 유의사항 editor is the
 * control it was written for. This is the same case in the glyph form.
 *
 * WHAT THE NATIVE ATTRIBUTE WAS BUYING IS THE LINE BELOW. None of the five
 * handlers checks `busy`, so `disabled` was the whole of the double-submit
 * guard; swallowing the press while the write is out is that guard, stated where
 * the mark that made it necessary is. It is on the button rather than in five
 * `onSubmit` bodies because implicit submission goes through this button too: a
 * browser submitting a form from Enter in a text box clicks its default submit,
 * which is this one.
 */

export default function SaveButton({
  subject,
  busy,
  action = "save",
  busyAction,
}: {
  readonly subject: string;
  /** Whether the write is in flight, which is what the status line below says out loud. */
  readonly busy: boolean;
  /** The dictionary key the name's action half comes from, so a surface can word its own. */
  readonly action?: DictKey;
  /** What the surface already called this write while it was in flight. */
  readonly busyAction: DictKey;
}) {
  const { t } = useLanguage();
  return (
    <>
      <button
        type="submit"
        className={actionClass({ form: "glyph", tone: "neutral" })}
        aria-label={`${subject} · ${t(action)}`}
        aria-disabled={busy || undefined}
        onClick={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <FloppyIcon />
      </button>
      {/* 저장 중... was how the page said a write was in flight, and a dimmed
          glyph says nothing. Always in the DOM and empty until the press, for
          the reason the chosen-file line gives, which is that a live region
          inserted at the same moment as its text does not announce. A <span>
          and not the <p> the rail uses, because two of these sit inside the
          <span> that is FIELD_ACTION. */}
      <span className="said-aloud" role="status" aria-live="polite">
        {busy ? t(busyAction) : ""}
      </span>
    </>
  );
}
