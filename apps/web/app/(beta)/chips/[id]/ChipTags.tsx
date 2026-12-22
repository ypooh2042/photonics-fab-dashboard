"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { MAX_TAGS, MAX_TAG_LENGTH, settleTags } from "@/lib/beta/chip-tags";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_ACTION } from "@/lib/beta/field-width";
import CancelButton from "../../CancelButton";
import TagPill from "../../TagPill";

/**
 * The flow's tags after the step count, and the popup that edits them:
 * `N 스텝 오른쪽에 "+태그추가" 모서리둥근사각형버튼 만들고, 태그 이것저것 복수로
 * 추가할 수 있는 팝업`.
 *
 * The popup edits a draft and 확인 sends the whole list as `set_chip_tags`, so
 * 취소 or Escape leaves the stored tags as they were. The server settles the
 * spelling against the designer's other flows; the draft settles against the
 * offered tags first so a typed repeat never shows as a second pill.
 */
export default function ChipTags({
  chipId,
  tags,
  offered,
}: {
  readonly chipId: number;
  readonly tags: readonly string[];
  /** The designer's own tags, every flow's, which the box offers. */
  readonly offered: readonly string[];
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<readonly string[]>(tags);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function start() {
    setDraft(tags);
    setTyped("");
    setFailure(null);
    setOpen(true);
  }

  function add() {
    const verdict = settleTags([...draft, typed], offered);
    if (!verdict.ok) return;
    setDraft(verdict.tags);
    setTyped("");
  }

  async function save() {
    setBusy(true);
    setFailure(null);
    const result = await postBeta<unknown>("/api/beta/flows", { type: "set_chip_tags", chipId, tags: draft });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    dialog.current?.close();
    router.refresh();
  }

  return (
    <>
      {tags.map((tag) => (
        <TagPill key={tag} tag={tag} />
      ))}
      <button
        type="button"
        className={`${actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })} capsule-small`}
        aria-haspopup="dialog"
        onClick={start}
      >
        {t("betaChipTagAdd")}
      </button>
      <dialog ref={dialog} className="slot-pick-dialog" aria-labelledby={headingId} onClose={() => setOpen(false)}>
        {open ? (
          <>
            <h2 className="tagline" id={headingId}>
              {t("betaChipTag")}
            </h2>
            <TagEditor
              draft={draft}
              typed={typed}
              offered={offered}
              busy={busy}
              failure={failure}
              onTyped={setTyped}
              onAdd={add}
              onRemove={(tag) => setDraft(draft.filter((kept) => kept !== tag))}
            />
            <div className="record-actions">
              <button
                type="button"
                className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy) void save();
                }}
              >
                {t("save")}
              </button>
              <button
                type="button"
                className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
                onClick={() => dialog.current?.close()}
              >
                {t("cancel")}
              </button>
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}

/** The popup's draft and its box, apart from the state so a render test can draw it. */
export function TagEditor({
  draft,
  typed,
  offered,
  busy,
  failure,
  onTyped,
  onAdd,
  onRemove,
}: {
  readonly draft: readonly string[];
  readonly typed: string;
  readonly offered: readonly string[];
  readonly busy: boolean;
  readonly failure: PostFailure | null;
  readonly onTyped: (typed: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (tag: string) => void;
}) {
  const { t } = useLanguage();
  const boxId = useId();
  const listId = `${boxId}-tags`;
  const box = fieldMarkup({ base: boxId, caption: t("betaChipTag"), width: "name", drawn: {} });
  const folded = new Set(draft.map((tag) => tag.toLowerCase()));
  const full = draft.length >= MAX_TAGS;

  return (
    <>
      {draft.length === 0 ? null : (
        <p className="exposure-group-layers">
          {draft.map((tag) => (
            <span className="exposure-group-layers" key={tag}>
              <TagPill tag={tag} />
              <CancelButton subject={`#${tag}`} action="betaChipTagRemove" disabled={busy} onPress={() => onRemove(tag)} />
            </span>
          ))}
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!full && !busy) onAdd();
        }}
      >
        <div className="record-actions">
          <span className={FIELD_ACTION}>
            <label className={box.className}>
              <span>{t("betaChipTag")}</span>
              <input
                name="tag"
                type="text"
                autoFocus
                list={listId}
                maxLength={MAX_TAG_LENGTH}
                disabled={busy}
                value={typed}
                onChange={(event) => onTyped(event.target.value)}
                {...box.control}
              />
            </label>
            <datalist id={listId}>
              {offered
                .filter((known) => !folded.has(known.toLowerCase()))
                .map((known) => (
                  <option key={known} value={known} />
                ))}
            </datalist>
            <button
              type="submit"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-disabled={busy || full || undefined}
            >
              {t("add")}
            </button>
          </span>
        </div>
      </form>
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </>
  );
}
