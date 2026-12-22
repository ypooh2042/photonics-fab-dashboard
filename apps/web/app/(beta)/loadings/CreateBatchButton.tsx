"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { DEFAULT_CASSETTE } from "@/lib/beta/cassette";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import type { EbeamJobResult } from "@/lib/beta/ebeam-jobs";
import { batchHref } from "@/lib/beta/loading-view";
import { nextName } from "@/lib/beta/machine-names";
import BatchFields, { isNamed, type BatchDraft } from "./BatchFields";
import BuilderDialog from "./BuilderDialog";

/**
 * `Batch 추가`. The one control that makes a loading.
 *
 * A POPUP AND NOT A PRESS THAT WRITES. `바로 추가하지 말고 팝업에서 이름과
 * 카세트를 정해서 생성.` The press opens the same two boxes the Batch's pen does,
 * prefilled with the `Batch{n}` the server would have assigned and the default
 * cassette, so 확인 without typing makes the Batch a press used to make, and
 * 취소 or Escape makes nothing.
 *
 * ITS OWN COMPONENT BECAUSE THE EMPTY PAGE HAS NO LOADING TO HAND A BAR. Section
 * 8 item 9 refuses the old tool's read-that-writes -- a GET must not make a row
 * -- and names the price in its own words: `치르는 값은 "Batch가 없는 화면"과
 * "Job이 없는 Batch"의 빈 상태를 화면이 직접 그리는 일이고, 그건 싸고 또 더
 * 낫습니다.` This is that price, and it is one button.
 *
 * `prominence` IS THE CALLER'S, because the same press is the only thing to do
 * on an empty page and one of four controls on a full one.
 *
 * AND `quiet` IS WHAT MAKES IT A PAIR WITH `Batch 삭제` WITHOUT MAKING IT LOOK
 * DESTRUCTIVE. `새 Batch 추가 버튼 이거는 맨 오른쪽 Batch 삭제 버튼이랑 버튼
 * 모양 비슷하게 해서`, and action-weight.ts's own table is what splits that
 * instruction in two: the prominence picks the silhouette and the tone only
 * recolours it, so `quiet · neutral` and `quiet · danger` are the same
 * `.button-pearl-capsule` geometry with muted ink on one and the danger hue on
 * the other. Copying the cell whole would have put a delete's red on the one
 * press on this line that takes nothing away. Measured on the built page, the
 * two agree on border, radius, padding and type and differ in colour alone.
 *
 * SO IS THE RUN, AND UNTIL THE WAYS IN LANDED NOTHING COULD SEND ONE.
 * `createLoading` has taken a slot since unit 207 and this button sent a
 * hard-coded null, so `ebeam_batches.slot_id` was a column nothing could fill
 * and `readVisibleBatchRow`'s runner arm was unreachable: every loading was its
 * owner's alone, and the 담당자 the read arm exists for could never be handed
 * one. The commissioned way in is what gives the press a run to name.
 */
export default function CreateBatchButton({
  prominence,
  ownNames,
  slotId,
  flowStepId,
}: {
  readonly prominence: "primary" | "secondary" | "quiet";
  /** Every Batch name this person holds, which is what the server counts `Batch{n}` up from. */
  readonly ownNames: readonly string[];
  /**
   * The run this rehearsal is for, or null for the own-process path.
   *
   * It is the slot the loading on screen already names, or the one the URL
   * arrived with, so a second Batch made while looking at a run belongs to that
   * run. The server asks `asSlotRunner` again, so a value here widens nothing.
   */
  readonly slotId: number | null;
  /**
   * The e-beam step this rehearsal is for, or null for every other way in.
   *
   * THE SAME SHAPE AS THE RUN ABOVE AND IT ARRIVED FOR THE SAME REASON: until
   * 0052 there was no column to put it in, so a press made from a step's own
   * link produced a loading that remembered nothing about the step. The server
   * asks `assertPlaceable` again, so a value here widens nothing.
   */
  readonly flowStepId: number | null;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [draft, setDraft] = useState<BatchDraft | null>(null);

  async function create(chosen: BatchDraft) {
    setBusy(true);
    setFailure(null);
    const result = await postBeta<EbeamJobResult>("/api/beta/ebeam-jobs", {
      type: "create_loading",
      slotId,
      flowStepId,
      name: chosen.name.trim(),
      cassetteType: chosen.cassetteType,
    });
    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    // Left busy on purpose: the navigation is what ends this press, and a button
    // that goes live again under a reader's pointer invites a second loading.
    //
    // THE OTHER BRANCH HAS TO GIVE IT BACK, THOUGH. `EbeamJobResult.loading` is
    // nullable because `delete_loading` answers null, and `create_loading` has no
    // reason to -- but if it ever did, leaving `busy` set would hand the reader a
    // dead button, no sentence, and no second try. There is nothing to navigate
    // to, so the press is over.
    if (result.data.loading === null) {
      setBusy(false);
      return;
    }
    router.push(batchHref(result.data.loading.id));
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({
          form: "labelled",
          prominence,
          tone: "neutral",
        })}
        disabled={busy}
        onClick={() =>
          setDraft({ name: nextName(ownNames, "Batch"), cassetteType: DEFAULT_CASSETTE })
        }
      >
        {t("betaLoadingAddBatch")}
      </button>
      {failure === null ? null : <p className="notice notice-error">{t(failure.key)}</p>}
      {/* Mounted on the press, which is what reseeds the boxes: a popup reopened
          after a 취소 shows the prefill again rather than the abandoned draft. */}
      {draft === null ? null : (
        <BuilderDialog
          open
          heading={t("betaLoadingAddBatch")}
          canConfirm={isNamed(draft)}
          busy={busy}
          onConfirm={() => void create(draft)}
          onClose={() => setDraft(null)}
        >
          <BatchFields draft={draft} onChange={setDraft} />
        </BuilderDialog>
      )}
    </>
  );
}
