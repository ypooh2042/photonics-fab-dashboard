"use client";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DictKey } from "@/lib/i18n";
import { CrossIcon } from "./glyphs";

/**
 * The control that drops an edit in progress, and nothing else.
 *
 * 응 그래 x는 빨간 바탕도 넣지 마. 진행중인 편집 버리기 까지만 하는걸로 하고.
 * So the neutral cell and not DeleteButton's red fill, and so this is on the
 * eight forms that hold a draft and on none of the questions that hold a
 * record. A 취소 that answers an armed destructive question keeps its word:
 * BookingPanel's 예약 취소 deletes a booking on the server, and the three
 * disarms beside a red confirm are the only way back out of a question whose
 * other half is loud.
 */

export default function CancelButton({
  subject,
  onPress,
  disabled,
  action = "cancel",
}: {
  readonly subject: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** The dictionary key the name's action half comes from, for the one caller whose drop is a 되돌리기. */
  readonly action?: DictKey;
}) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      className={actionClass({ form: "glyph", tone: "neutral" })}
      aria-label={`${subject} · ${t(action)}`}
      disabled={disabled}
      onClick={onPress}
    >
      <CrossIcon />
    </button>
  );
}
