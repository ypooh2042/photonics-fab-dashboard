"use client";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DictKey } from "@/lib/i18n";
import { TrashIcon } from "./glyphs";

/**
 * The control that arms a delete, on the row it would delete.
 *
 * Whether the row is armed is the caller's, for the reason RenameButton holds
 * no draft: the warning and the confirm live in the row, and a second flag here
 * would be that value copied.
 *
 * A press toggles, so the glyph is the way back out as well as the way in and a
 * double click leaves the row disarmed rather than landing a confirm under the
 * pointer that the second click then presses.
 *
 * `armed` IS SAID AND NOT SPENT, AND THE LAYER-3 PASS TRIED THE OTHER WAY AND
 * PUT IT BACK. D61 measured the armed slot card at three danger controls where
 * two presses undo and one does, so the obvious move was to let `armed` pick
 * the tone: a can that disarms takes nothing away, so it would be the plain
 * glyph cell while its question is open. It was built that way, shot in the
 * armed state, and looked at. It is worse. The glyph is still a trash can, this
 * surface fades a disabled cell to 0.3 opacity, and a grey can beside a grey
 * pen is a control whose shape says delete and whose colour says nothing, in
 * the one state where the reader most needs to know which of the two 20px cells
 * closes the question.
 *
 * The owner had already drawn this line from the other side, on CancelButton:
 * 응 그래 x는 빨간 바탕도 넣지 마. The x that drops a draft is neutral and the
 * can that offers a delete is not, in both of its states.
 *
 * What answers D61's hierarchy half is the fill rule below, which leaves the
 * armed card with exactly one filled control and that one is the confirm. What
 * it does not answer is that the card offers two ways back out, a can and a
 * worded 취소, and that is a question about how many controls the card has
 * rather than about what any of them looks like. It stays in the debt file.
 *
 * THE CAN IS ON A RED GROUND, which is what the owner asked for:
 * 그냥 쓰레기통 아이콘 작은 버튼이 깔끔할것같아. 빨간색 배경에. A pass removed it
 * on a counting argument and quoted the x's sentence above as support, which is
 * that sentence read backwards. design-system.css keeps both readings beside
 * the rule and says how to go the other way in one line.
 */

export default function DeleteButton({
  ref,
  subject,
  armed,
  onPress,
  disabled,
  action = "delete",
}: {
  /** So the owner can hand focus back here when the question closes. */
  readonly ref?: React.Ref<HTMLButtonElement>;
  readonly subject: string;
  /** Whether the row's warning is open, so the glyph says which press this is. */
  readonly armed: boolean;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** The dictionary key the name's action half comes from, so a surface can word its own. */
  readonly action?: DictKey;
}) {
  const { t } = useLanguage();
  return (
    // The glyph carries no text, so the subject in the name is the only thing
    // telling one row's can from the next's. Without it a click by name takes
    // whichever row is first.
    <button
      ref={ref}
      type="button"
      className={actionClass({ form: "glyph", tone: "danger" })}
      aria-label={`${subject} · ${t(action)}`}
      aria-expanded={armed}
      disabled={disabled}
      onClick={onPress}
    >
      <TrashIcon />
    </button>
  );
}
