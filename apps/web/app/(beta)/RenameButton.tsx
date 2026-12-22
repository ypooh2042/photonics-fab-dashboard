"use client";

import type { Ref } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DictKey } from "@/lib/i18n";
import { PenIcon } from "./glyphs";

/**
 * The control that opens an edit, beside the thing it edits.
 *
 * Its name is the subject and the action, and the action is a parameter for one
 * reason: the catalog's pen opens both names and every field that entry
 * carries, so a reader hearing "rename" would be told the wrong thing about a
 * form holding eight numbers.
 *
 * It holds no state of its own. Whether a rename is open is the owner's
 * `draft: string | null`, and a second flag here would be a copy of that value
 * to keep in sync.
 */

export default function RenameButton({
  subject,
  onPress,
  disabled,
  action = "betaRename",
  opensDialog,
  ref,
}: {
  readonly subject: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** What the form behind the pen actually opens, for the one caller whose form is more than a name. */
  readonly action?: DictKey;
  /**
   * Whether the pen opens a modal rather than a box in the row, for the one
   * caller whose list was too tall to put under a chip's name.
   */
  readonly opensDialog?: boolean;
  /** For the one caller that hands focus back to the pen when its edit ends, because the edit replaced it. */
  readonly ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useLanguage();
  return (
    // The subject is in the name because the icon carries no text and a page
    // can hold one of these per row. Without it every row answers to "Rename".
    <button
      ref={ref}
      type="button"
      className={actionClass({ form: "glyph", tone: "neutral" })}
      aria-label={`${subject} · ${t(action)}`}
      aria-haspopup={opensDialog === true ? "dialog" : undefined}
      disabled={disabled}
      onClick={onPress}
    >
      <PenIcon />
    </button>
  );
}
