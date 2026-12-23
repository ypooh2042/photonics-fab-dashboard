"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { noteSuggestedBatch } from "@/lib/beta/guide-seen";
import { batchHref, slotHref, stepHref } from "@/lib/beta/loading-view";
import type { RecommendationResult } from "@/lib/beta/recommended-jobs";
import BuilderDialog from "./BuilderDialog";
import { NumberBox } from "./DialogBox";
import RecommendedLoadings from "./RecommendedLoadings";

const ROUTE = "/api/beta/ebeam-jobs/recommendation";

/** What is in one unsized chip's two boxes, as typed. */
interface SizeDraft {
  readonly widthMm: string;
  readonly heightMm: string;
}

/** A chip side a chip can have. The server's schema holds the same bounds. */
function sideOf(raw: string): number | null {
  const mm = Number(raw.trim());
  return raw.trim() !== "" && mm > 0 && mm <= 200 ? mm : null;
}

/** Whether there is neither a Job to offer nor an exposure to explain. */
function saysNothing({ recommendation }: RecommendationResult): boolean {
  return recommendation.loadings.length === 0 && recommendation.leftOut.length === 0;
}

/** Every typed size, or null while one of the boxes holds nothing a chip could be. */
function sizesOf(drafts: ReadonlyMap<number, SizeDraft>) {
  const sizes = [...drafts].flatMap(([chipId, draft]) => {
    const widthMm = sideOf(draft.widthMm);
    const heightMm = sideOf(draft.heightMm);
    return widthMm === null || heightMm === null ? [] : [{ chipId, widthMm, heightMm }];
  });
  return sizes.length === drafts.size ? sizes : null;
}

/**
 * 모의 JobMaker, on a step's pane and on a slot's page, which asks on the way in
 * whether to arrange the Jobs first.
 *
 * `추천 Job 생성 기능은 모의 JobMaker를 들어갈 때 물어보는걸로 하자. 팝업 띄우고
 * 입력한 노광 정보를 바탕으로 추천 Job을 생성할거냐 물어보는거지.` The popup shows
 * the Batch it would make and what it had to leave out. 생성 makes it and opens
 * it, the press beside it opens the builder as it stands, and 취소 stays here.
 * Nothing is written before 생성, and the Batches a person already has are never
 * touched.
 *
 * THE WAY IN NEVER WAITS ON THE ANSWER. Opening without creating works while the
 * server is still arranging and after it has failed to. With nothing to arrange
 * the popup says what is missing and that is its one way on, and with nothing to
 * say either, a slot no exposure is booked into, it opens the builder unasked.
 *
 * A chip whose size no flow and no slot states is arranged at the lab's usual
 * size with two boxes to correct it, because the size decides the window and the
 * window decides everything after it. Each change asks the server again.
 */
export default function OpenJobMakerButton({
  from,
  onBeforeOpen,
}: {
  readonly from:
    | { readonly kind: "step"; readonly stepId: number }
    | { readonly kind: "slot"; readonly slotId: number };
  /** Sends whatever the page has not saved yet, so the answer is about the doses on screen. */
  readonly onBeforeOpen?: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [answer, setAnswer] = useState<RecommendationResult | null>(null);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [drafts, setDrafts] = useState<ReadonlyMap<number, SizeDraft>>(new Map());
  // The last question asked, so an answer to an earlier one cannot land over it.
  const turn = useRef(0);

  const sizes = sizesOf(drafts);

  async function preview(asked: NonNullable<typeof sizes>) {
    turn.current += 1;
    const mine = turn.current;
    setAsking(true);
    const result = await postBeta<RecommendationResult>(ROUTE, {
      type: "preview",
      from,
      sizes: asked,
    });
    if (mine !== turn.current) return;
    if (result.ok && saysNothing(result.data)) {
      openAsItStands();
      return;
    }
    setAsking(false);
    setFailure(result.ok ? null : result.failure);
    if (result.ok) setAnswer(result.data);
  }

  async function openPopup() {
    setOpen(true);
    setAsking(true);
    setFailure(null);
    await onBeforeOpen?.();
    await preview([]);
  }

  function close() {
    turn.current += 1;
    setOpen(false);
    setAsking(false);
    setAnswer(null);
    setFailure(null);
    setDrafts(new Map());
  }

  // A whole navigation and not the router's, so that Back brings the step's saved
  // values: the router cache serves a page filled before the pane's autosave
  // landed, and a designer reads their own edit as lost.
  function openAsItStands() {
    close();
    window.location.assign(from.kind === "step" ? stepHref(from.stepId) : slotHref(from.slotId));
  }

  function type(chipId: number, draft: SizeDraft) {
    const next = new Map([...drafts, [chipId, draft]]);
    setDrafts(next);
    const typed = sizesOf(next);
    if (typed !== null) void preview(typed);
  }

  async function create() {
    setCreating(true);
    const result = await postBeta<RecommendationResult>(ROUTE, { type: "create", from, sizes });
    if (!result.ok || result.data.batchId === null) {
      setCreating(false);
      setFailure(result.ok ? null : result.failure);
      return;
    }
    noteSuggestedBatch(result.data.batchId);
    window.location.assign(batchHref(result.data.batchId));
  }

  const nothing = answer !== null && answer.recommendation.loadings.length === 0;

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
        disabled={creating}
        onClick={() => void openPopup()}
      >
        {t("betaJobBuilderLink")}
      </button>
      {failure === null || open ? null : <p className="notice notice-error">{t(failure.key)}</p>}
      <BuilderDialog
        open={open}
        heading={t(nothing ? "betaRecommendNothing" : "betaRecommendAsk")}
        confirmLabel={t(nothing ? "betaRecommendSkip" : "betaRecommendCreate")}
        canConfirm={nothing || (answer !== null && sizes !== null && !asking)}
        busy={creating}
        onConfirm={() => (nothing ? openAsItStands() : void create())}
        otherAction={
          nothing ? undefined : (
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "secondary",
                tone: "neutral",
              })}
              onClick={openAsItStands}
            >
              {t("betaRecommendSkip")}
            </button>
          )
        }
        onClose={close}
      >
        <div className="recommend">
          {failure === null ? null : <p className="notice notice-error">{t(failure.key)}</p>}
          {answer === null && asking ? <p className="meta">{t("loadingEllipsis")}</p> : null}
          {answer?.unsized.map((chip) => {
            const draft = drafts.get(chip.chipId) ?? {
              widthMm: String(chip.sizeMm.widthMm),
              heightMm: String(chip.sizeMm.heightMm),
            };
            return (
              <fieldset className="recommend-size" key={chip.chipId}>
                <legend className="caption-strong">{chip.chipName}</legend>
                <p className="meta">{t("betaRecommendUnsized")}</p>
                <div className="loading-dialog-fields">
                  <NumberBox
                    caption={t("betaLoadingChipWidth")}
                    width="digits"
                    value={draft.widthMm}
                    onType={(widthMm) => type(chip.chipId, { ...draft, widthMm })}
                  />
                  <NumberBox
                    caption={t("betaRecommendChipHeight")}
                    width="digits"
                    value={draft.heightMm}
                    onType={(heightMm) => type(chip.chipId, { ...draft, heightMm })}
                  />
                </div>
              </fieldset>
            );
          })}
          {sizes !== null ? null : (
            <p className="notice notice-error">{t("betaRecommendSizePositive")}</p>
          )}
          {answer === null ? null : <RecommendedLoadings recommendation={answer.recommendation} />}
        </div>
      </BuilderDialog>
    </>
  );
}
