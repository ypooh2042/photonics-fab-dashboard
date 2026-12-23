"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBetaForm, type PostFailure } from "@/lib/beta/client";
import { PlusIcon } from "../glyphs";
import GuideButton from "../guide/GuideButton";

/**
 * The plus beside the heading, and the whole of the upload.
 *
 * 올리기 버튼은 삭제. 그냥 유저가 파일만 선택하면 올려지는 형식으로.
 *
 * NO FORM, because there is nothing left to submit. The file was the form's only
 * field and the pick is now the gesture, so a `<form>` here would exist to hold
 * one control and a handler whose `preventDefault` has nothing to prevent. The
 * input loses `required` with it, which only ever meant anything to a submit.
 *
 * WHAT THE READER LOSES IS THE CHANCE TO CHANGE THEIR MIND, and that makes the
 * refusal path the whole of the design: a file the route turns down has already
 * been sent, so all that is left is to say what happened. Three states say it.
 *
 *   - In flight, the plus is disabled and the live region beside it reads the
 *     filename and 올리는 중.... That is the transfer alone: the analysis runs
 *     after the upload ends, in a queue, and the card that appears says
 *     분석 중... until it lands.
 *   - Refused, the name stays on screen and the caller puts a `.notice-error`
 *     under the heading. The form this replaces kept the refused file in the box
 *     on purpose, so the message could be read against what was picked; that box
 *     was clipped out of sight the whole time and this line is what the reader
 *     was actually reading, so keeping the name and dropping the file loses
 *     nothing.
 *   - Accepted, the name clears, because the card that appears says it better.
 *
 * THE FAILURE IS THE CALLER'S AND THE OTHER TWO ARE NOT, which is the one split
 * worth explaining. The name belongs beside the plus and renders here. A notice
 * is a box and belongs under the whole header rather than wedged into the row
 * the heading is on, and a box that renders here would have to be ordered out of
 * its own row by the stylesheet to get there.
 *
 * THE INPUT IS CLEARED AFTER EVERY ATTEMPT. `change` does not fire when a reader
 * picks the file they have already picked, and after a refusal picking the same
 * file again is the obvious thing to try: the quota refusal in particular is
 * answered by deleting a layout and re-sending the one that would not fit. Left
 * alone, that second pick would be silent.
 */
export default function LayoutUpload({
  onUploaded,
  onFailure,
}: {
  /** So the shelf can bring the new layout into its window; a new layout lands at the front. */
  readonly onUploaded: () => void;
  readonly onFailure: (failure: PostFailure | null) => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const fileId = useId();

  async function send(file: File) {
    setChosen(file.name);
    onFailure(null);
    setBusy(true);

    const form = new FormData();
    form.append("file", file);
    const result = await postBetaForm<{ layoutId: number }>("/api/beta/layouts", form);

    setBusy(false);
    if (!result.ok) {
      onFailure(result.failure);
      return;
    }
    setChosen(null);
    onUploaded();
    router.refresh();
  }

  function say(): string {
    if (chosen === null) return "";
    return busy ? `${chosen} · ${t("betaLayoutsUploading")}` : chosen;
  }

  return (
    <span className="file-field">
      {/* MEASURED: the label below was this input's only <label>, so the name a
          screen reader gave it was that label's text. With the text replaced by
          an aria-hidden glyph the name came back empty, so the name is written
          here instead. It names the gesture and not the field, because the field
          is gone: 파일 선택 was the step this control no longer has. */}
      <input
        className="file-input"
        id={fileId}
        name="file"
        type="file"
        accept=".gds,.gds2,.oas"
        disabled={busy}
        aria-label={`${t("betaLayoutsSubject")} · ${t("betaLayoutsUpload")}`}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void send(file);
        }}
      />
      <label className="file-pick icon-btn" htmlFor={fileId}>
        <PlusIcon />
      </label>
      {/* Before the filename, which comes and goes and can be long. */}
      <GuideButton />
      {/* Always in the DOM and empty until there is something to say, because a
          live region inserted at the same moment as its text does not
          announce. */}
      <span className="file-chosen" aria-live="polite">
        {say()}
      </span>
    </span>
  );
}
