"use client";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DictKey } from "@/lib/i18n";
import { PlusIcon } from "./glyphs";

/**
 * The control that opens an add form, beside the heading of the list it adds to.
 *
 * A glyph rather than a labelled pill, at the owner's word: 추가 버튼도 솔직히
 * 좀 거추장스럽다. 차라리 작은 +버튼이 좋을듯. 펜모양 수정버튼이랑 비슷하게.
 * RenameButton.tsx is that pen and this is the same 20px cell.
 *
 * Whether the form is open is the caller's. A flag here would be a copy of that
 * value to keep in sync.
 */

export default function AddButton({
  subject,
  onPress,
  disabled,
  action = "add",
}: {
  readonly subject: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** The dictionary key the name's action half comes from, so a surface can word its own. */
  readonly action?: DictKey;
}) {
  const { t } = useLanguage();
  return (
    // The glyph carries no text, so the subject in the name is the only thing
    // telling one of these from the next list's.
    <button
      type="button"
      className={actionClass({ form: "glyph", tone: "neutral" })}
      aria-label={`${subject} · ${t(action)}`}
      disabled={disabled}
      onClick={onPress}
    >
      <PlusIcon />
    </button>
  );
}
