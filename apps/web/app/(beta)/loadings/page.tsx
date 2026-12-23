import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "../glyphs";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import {
  batchIdSchema,
  listLoadings,
  readLoading,
  readSlotLoading,
  readStepLoading,
  type BatchId,
  type Loading,
} from "@/lib/beta/ebeam-jobs";
import { AccountError } from "@/lib/beta/errors";
import { backHref, builderOrigin, JOB_BUILDER } from "@/lib/beta/loading-view";
import { frameClass } from "@/lib/beta/page-frame";
import { requireActive, type ActiveCaller } from "@/lib/beta/session";
import { flowStepIdSchema, readOwnStep } from "@/lib/beta/flows";
import { slotIdSchema } from "@/lib/beta/slots";
import FeatureGuide from "../guide/FeatureGuide";
import GuideButton from "../guide/GuideButton";
import CreateBatchButton from "./CreateBatchButton";
import LoadingBuilder from "./LoadingBuilder";

/**
 * THE e-BEAM JOB BUILDER. A rehearsal of the machine's own Job screen.
 *
 * `이빔 job 빌더는 어디까지나 이빔 노광 시에 편의성을 위해서 만들어 둔거야. 이게
 * 실제 KANC 이빔 장비에서 Job 짤 때 UI랑 똑같거든. 그래서 그때 고생하지 않도록
 * 미리 job 짜볼 수 있게 만들어 둔 거야.`
 *
 * ONE ROUTE AND THE Batch IS A QUERY, which is the old builder's own shape: it is
 * one screen with a Batch select on it, not a listing and a detail. The select
 * navigates, so the two reads this page makes -- the person's loadings and the
 * one being looked at -- are the server's and the browser holds neither.
 *
 * NO GET MAKES A ROW, which is the one behaviour of the old tool deliberately
 * left behind and the reason this page draws two empty states by hand. Four of
 * its reads wrote: `listJobs` made a Batch and `listExposureJobs` made a Job, so
 * a screen drawn twice held rows nobody had asked for. There is no GET route on
 * this surface at all, a read is this server component calling `readLoading`, and
 * `Batch 추가` is the only thing that makes a loading.
 *
 * A Batch NOBODY MAY SEE AND A Batch THAT NEVER EXISTED BOTH 404, which is this
 * surface's rule: a URL cannot be used to learn that somebody else's rehearsal
 * exists. `readLoading` answers `not_found` for both and the reader meets the
 * same page.
 *
 * THE URL NAMES A Batch, A RUN, A STEP, OR NONE, which is `들어오는 길이 둘,
 * 빌더는 하나` arriving here. `?batch=` is the Batch select's own form and what a
 * saved rehearsal links to. `?slot=` is the commissioned way in, because a
 * holdings list knows which run it is looking at and knows no Batch at all.
 * `?step=` is the own-process way in, which a flow's e-beam step draws.
 *
 * `?step=` CARRIES THROUGH THE EMPTY STATE NOW, AND THIS PARAGRAPH USED TO SAY
 * IT COULD NOT. It read: `A flow step belongs on a placement instead, which is
 * made inside the builder by pressing 배치, so a step with no rehearsal yet has
 * nothing to carry and links to the front door.` That was true of 0051 and is
 * false of 0052, which gave `ebeam_batches` a `flow_step_id` of its own because
 * the owner asked for the rehearsal itself to be filed under the step:
 * `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록.` A step is now
 * exactly as carryable as a run, and both parameters survive to the press that
 * makes the row, so a Batch made from a step's own link is filed under it
 * without the reader doing anything further.
 */
export default async function BetaLoadingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    batch?: string | string[];
    slot?: string | string[];
    step?: string | string[];
    from?: string | string[];
  }>;
}) {
  const me = await requireActive(JOB_BUILDER);
  const summaries = listLoadings(me);
  const asked = await searchParams;
  const lang = await getServerLang();
  const wanted = { batch: named(asked.batch), slot: named(asked.slot), step: named(asked.step) };
  const landing = landingFor(me, wanted, summaries[0]?.id);

  /* `< 돌아가기`, the slot page's own way back with this page's word in it. */
  const filed = wayIn(wanted, landing);
  const back = (
    <Link
      className="text-link text-link-back"
      href={backHref(
        builderOrigin(named(asked.from) === "chips", filed, (stepId) => ownChipOf(me, stepId)),
      )}
    >
      <ChevronLeftIcon />
      {translate("betaLoadingBack", lang)}
    </Link>
  );

  if (landing.kind === "empty") {
    return (
      <FeatureGuide feature="loadings" readerId={me.userId}>
        <section className={`product-tile-light ${frameClass("tool")}`}>
          {back}
          <div className="list-head">
            <h1 className="display-md">{translate("betaLoadingHeading", lang)}</h1>
            <GuideButton />
          </div>
          <p className="notice">{translate(landing.says, lang)}</p>
          <div className="record-actions">
            <CreateBatchButton
              prominence="primary"
              ownNames={summaries.map((summary) => summary.name)}
              slotId={landing.slotId}
              flowStepId={landing.flowStepId}
            />
          </div>
        </section>
      </FeatureGuide>
    );
  }

  return (
    <FeatureGuide feature="loadings" readerId={me.userId} batchId={landing.loading.id}>
      <section className={`product-tile-light ${frameClass("tool")}`}>
        {back}
        {/* Keyed on the loading, so switching Batch remounts rather than
            reconciling: every box on the screen keeps a draft of what is typed in
            it, and reconciling would leave one Batch's half-typed width in another
            Batch's box. The guide is outside the key, and keeps its state. */}
        <LoadingBuilder
          key={String(landing.loading.id)}
          loading={landing.loading}
          summaries={summaries}
        />
      </section>
    </FeatureGuide>
  );
}

/**
 * What the URL resolved to: a loading to draw, or an empty state with the
 * sentence it says and the run a press there would bind to.
 *
 * ONE SHAPE SO THERE IS ONE COPY OF EACH PIECE OF MARKUP. Two ways in and two
 * empty states would otherwise be four returns, and the two tiles are the same
 * tile with a different sentence in it.
 */
type Landing =
  | { readonly kind: "loading"; readonly loading: Loading }
  | {
      readonly kind: "empty";
      readonly says: DictKey;
      /** Both are null for the front door, and never both set: no link writes a URL naming two. */
      readonly slotId: number | null;
      readonly flowStepId: number | null;
    };

/** The first value of a repeated parameter, which is what a hand-typed `?batch=1&batch=2` is. */
function named(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The three parameters as one value, so adding a fourth way in is not a fifth argument. */
interface AskedFor {
  readonly batch: string | undefined;
  readonly slot: string | undefined;
  readonly step: string | undefined;
}

function landingFor(me: ActiveCaller, asked: AskedFor, own: BatchId | undefined): Landing {
  const { batch, slot, step } = asked;
  /* THE Batch ANSWERS FIRST WHEN BOTH ARE NAMED, which is a URL no link on this
     surface writes and a reader can still type. The Batch is the narrower of
     the two -- it names one rehearsal where the run names a set of them -- so it
     is the one that loses nothing. */
  if (batch !== undefined || (slot === undefined && step === undefined)) {
    // The person's own first loading when the URL names neither, which is the
    // old screen's `첫 Batch를 고릅니다`. A 담당자 reading somebody else's always
    // names one, because their own list does not hold it.
    const parsed = batchIdSchema.safeParse(batch === undefined ? own : Number(batch));

    /* A URL THAT NAMES A Batch AND A URL THAT NAMES NONE FAIL DIFFERENTLY, AND
       ONE BRANCH USED TO ANSWER BOTH. `?batch=abc` is `Number("abc")`, which is
       NaN, which fails the parse -- and the empty state below then told somebody
       with nine Batches that they have none. That is the same sentence the
       docblock above promises for a Batch nobody may see, so say the same thing
       here: a named Batch that is not a Batch id is indistinguishable, from
       outside, from one that exists and is not yours. The empty state is for the
       person whose list really is empty, which is a URL naming none with nothing
       to default to. */
    if (!parsed.success && batch !== undefined) notFound();
    if (!parsed.success) {
      return { kind: "empty", says: "betaLoadingNone", slotId: null, flowStepId: null };
    }
    return { kind: "loading", loading: guarded(() => readLoading(me, parsed.data)) };
  }

  /* THE STEP ANSWERS BEFORE THE RUN for the reason the Batch answers before
     both: it is the narrower of the two. A step belongs to one flow where a run
     carries a window of them, and no link this surface draws writes a URL naming
     either pair. */
  if (step !== undefined) {
    const named = flowStepIdSchema.safeParse(Number(step));
    if (!named.success) notFound();
    const loading = guarded(() => readStepLoading(me, named.data));
    return loading === null
      ? {
          kind: "empty",
          says: "betaLoadingStepNone",
          slotId: null,
          flowStepId: Number(named.data),
        }
      : { kind: "loading", loading };
  }

  const run = slotIdSchema.safeParse(Number(slot));
  if (!run.success) notFound();
  const loading = guarded(() => readSlotLoading(me, run.data));
  /* THE EMPTY STATE CARRIES THE RUN, so the press that ends it makes a rehearsal
     for this window rather than a loose one. Reaching it at all means the caller
     runs the slot, which `readSlotLoading` has just established and
     `createLoading` asks again. */
  return loading === null
    ? { kind: "empty", says: "betaLoadingSlotNone", slotId: Number(run.data), flowStepId: null }
    : { kind: "loading", loading };
}

/**
 * The run and step the page that drew the link was about.
 *
 * The run or step the URL named, in `landingFor`'s order, which has already
 * 404ed a value that is not an id. A Batch reached by its own id names its run
 * and step through the row.
 */
function wayIn(
  asked: AskedFor,
  landing: Landing,
): { readonly slotId: number | null; readonly stepId: number | null } {
  if (asked.batch === undefined && asked.step !== undefined) {
    return { slotId: null, stepId: Number(asked.step) };
  }
  if (asked.batch === undefined && asked.slot !== undefined) {
    return { slotId: Number(asked.slot), stepId: null };
  }
  return landing.kind === "empty"
    ? { slotId: null, stepId: null }
    : { slotId: landing.loading.slotId, stepId: landing.loading.flowStepId };
}

/** The chip a step is on, when this reader owns it and so can open its flow; null otherwise. */
function ownChipOf(me: ActiveCaller, stepId: number): number | null {
  const parsed = flowStepIdSchema.safeParse(stepId);
  if (!parsed.success) return null;
  try {
    return Number(readOwnStep(me, parsed.data).chip.id);
  } catch (error) {
    if (error instanceof AccountError && error.code === "not_found") return null;
    throw error;
  }
}

/** A read whose not_found is this surface's 404 rather than a 500. */
function guarded<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof AccountError && error.code === "not_found") notFound();
    throw error;
  }
}
