"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import type { ChipLayoutView, LayoutChoiceView, LayoutPick } from "@/lib/beta/layout-pick";
import RenameButton from "../../RenameButton";
import ChipLayoutDialog from "./ChipLayoutDialog";

/**
 * Which layout this chip is drawn from, and the control that changes it, as one
 * element beside the chip's name.
 *
 * `플로우 편집기 안에서 연결된 레이아웃을 바꿀 수 있어야 하고, 제목 옆에
 * 레이아웃 이름이 보여야 해.` Both halves are here. Before this the head said
 * 레이아웃 없음 inside the step count when there was none and said nothing at
 * all when there was one, so the filename the chip is actually drawn from was
 * readable only from the listing one page back.
 *
 * THE ROW IS THE SAME TWO CHILDREN WHETHER OR NOT ANYBODY IS CHOOSING, which is
 * what this component is now for. It used to be ChipName's shape, a fact with a
 * pen beside it and a box that replaced the fact where the fact was read, and
 * the box came with a label, a 저장, a 취소 and a refusal line under them:
 * `콤보박스가 그 자리에 나타나는데, 이거는 UI가 난잡해져서 별로.` The list moved
 * into ChipLayoutDialog and the head keeps its rhythm at all times. The shut
 * `<dialog>` is the third child and costs nothing, since the UA stylesheet's
 * `display: none` keeps it out of .flow-head's flex line entirely.
 *
 * The write lives here and not in the dialog, because closing is what success
 * means: the refusal has to be read against the layout the designer just picked,
 * so the element can only be shut by whoever knows the write came back clean.
 */

export type { ChipLayoutView, LayoutChoiceView } from "@/lib/beta/layout-pick";

export default function ChipLayout({
  chipId,
  layout,
  layouts,
  picking,
  onPicking,
}: {
  readonly chipId: number;
  readonly layout: ChipLayoutView;
  /** Every live layout this designer owns, which is what the list may offer. */
  readonly layouts: readonly LayoutChoiceView[];
  /** Whether the list is open, held by the editor because a booking refused for want of a layout opens it too. */
  readonly picking: boolean;
  readonly onPicking: (picking: boolean) => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  const shown =
    layout.kind === "linked"
      ? layout.name
      : t(layout.kind === "deleted" ? "betaFlowLayoutDeleted" : "betaChipsLayoutNone");

  async function save(pick: LayoutPick) {
    setBusy(true);
    setFailure(null);

    const result = await postBeta<unknown>("/api/beta/flows", {
      type: "set_chip_layout",
      chipId,
      layoutId: pick,
    });

    setBusy(false);
    if (!result.ok) {
      // Left open on a refusal, so it is read against the layout the designer
      // picked rather than against the one the chip still names. A booking
      // priced off the old layout is the refusal this is for, and its sentence
      // names the remedy.
      setFailure(result.failure);
      return;
    }
    onPicking(false);
    router.refresh();
  }

  return (
    <>
      <span className="step-sum">{shown}</span>
      <RenameButton
        subject={shown}
        action="betaFlowLayoutEdit"
        opensDialog
        onPress={() => {
          // Also cleared on close, for the Escape pressed while a write is
          // still out: that refusal lands after the dialog is gone, and a
          // sentence held from a session the designer walked away from would
          // open the next one already refused.
          setFailure(null);
          onPicking(true);
        }}
      />
      <ChipLayoutDialog
        open={picking}
        layout={layout}
        layouts={layouts}
        busy={busy}
        failure={failure}
        onConfirm={(pick) => void save(pick)}
        onClose={() => {
          onPicking(false);
          setFailure(null);
        }}
      />
    </>
  );
}
