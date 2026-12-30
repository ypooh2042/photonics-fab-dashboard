import Link from "next/link";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { FACT_SEPARATOR, unbroken, withUnit } from "@/lib/beta/fact-run";
import { EXPOSURE_STEP, savedLoadingsForSteps, type SavedLoading } from "@/lib/beta/ebeam-jobs";
import { completionReviewOf, type CompletionReview } from "@/lib/beta/completion-review";
import { listEquipmentByGroup } from "@/lib/beta/equipment";
import { machineViewOf } from "@/lib/beta/equipment-pick";
import { listChipTags, listChips, namedMaterials, ownFlowSteps, type ChipSummary } from "@/lib/beta/flows";
import { asksToClose, progressOf } from "@/lib/beta/flow-progress";
import { flowReadouts } from "@/lib/beta/flow-readout";
import { formatLabTime } from "@/lib/beta/lab-time";
import { listLayouts } from "@/lib/beta/layouts";
import { requireActive, type ActiveCaller } from "@/lib/beta/session";
import { offeredOptions } from "@/lib/beta/step-catalog";
import { STEP_REGISTRY } from "@/lib/beta/step-registry";
import { savedLoadingView } from "@/lib/beta/loading-view";
import { RECORD_FACTS, RECORD_NAME } from "@/lib/beta/record-shape";
import { uniqueNames } from "@/lib/beta/unique-names";
import { frameClass } from "@/lib/beta/page-frame";
import FeatureGuide from "../guide/FeatureGuide";
import ArmedChip from "./ArmedChip";
import ChipRowControls from "./ChipRowControls";
import ChipTagFilter from "./ChipTagFilter";
import ChipTagLink from "./ChipTagLink";
import ChipSpine from "./ChipSpine";
import type { JobInfoGroup } from "./JobInfoButton";
import NewChipForm from "./NewChipForm";

/**
 * What a row says about a chip without being opened, in the owner's own order:
 * 각 공정의 만든 날짜&시각/레이아웃 이름/현재 step 등의 정보가 떠 있어야 함.
 *
 * An array joined rather than a run of inline ternaries, because a run of
 * optional facts spelled as nested conditionals inside JSX is unreadable and
 * the order they print in is the whole subject of the next paragraph.
 *
 * NOTHING HERE SAYS ANYTHING ABOUT SLOTS ANY MORE, which is unit 147 and is
 * the owner's own call: `"필요한 공정 슬롯 수 N", "N개 슬롯 지정됨" -> 문구
 * 삭제. 굳이 보여줄 필요 없을 듯.` The pair of counts and the warning span that
 * followed them are gone with their two dictionary keys. What replaced them is
 * not another fact on this line: the spine under it now says, per step, which
 * day the lab gave that step and which step is still waiting, which is the
 * question the counts were a summary of.
 *
 * THE TIME IS LAST AND IT USED TO LEAD, which is a default this pass applied
 * and not a decision the owner made. He listed the facts as
 * 만든 날짜&시각/레이아웃 이름/현재 step, and that order was read here as the
 * order to print them in. Printed, it costs the list its leading edge.
 * Measured at 1440 on this tree's four rows, all four began with the same nine
 * characters and the three made in one sitting shared the first nineteen,
 * `2026-11-22 23:40 · `. D43 took the same reading on a fuller list and got
 * eleven characters across eleven rows and thirty-nine across five; its
 * figures are the larger ones because more of its rows were made in one
 * sitting, which is the case this costs most. Nine characters of a scannable
 * line that separate nothing are nine characters of nothing, and the fact a
 * designer is scanning for is which file a chip was drawn from. So the layout
 * leads and the time ends the run, which is what D43 proposed in his own
 * words. The tags are not in this run: they are pills on a line of their own
 * under it (unit 320, `기존 제목 옆에 붙이던 것을 분리`). Nor is a closed
 * flow's closing, which used to follow the count as 공정 최종 완료: since unit
 * 326 the line under the chain says 칩 제작 완료 (ChipSpine.tsx), and saying it
 * in both places would be one fact twice.
 *
 * To put it back, move `formatLabTime(chip.createdAt)` to the front of the
 * array below. The owner may also want it gone from the row entirely, or kept
 * only as the date without the hour and minute, and either is a line here.
 *
 * 공유 중 stands on a flow whose read-only link opens now, and goes when the link
 * runs out or is stopped.
 *
 * A tombstoned layout still gives its name, with 삭제됨 after it: the chip
 * really was drawn from that file, and reading as though it never had one is a
 * lie about a different thing.
 */
function factsOf(chip: ChipSummary, t: (key: DictKey) => string): string[] {
  const progress = progressOf(chip.steps);
  const layout =
    chip.layout === null
      ? t("betaChipsNoLayout")
      : chip.layout.deleted
        ? `${chip.layout.name}${FACT_SEPARATOR}${t("betaChipsLayoutGone")}`
        : chip.layout.name;

  return [
    layout,
    progress.stance.at === "unplanned"
      ? t("betaChipsNoSteps")
      : withUnit(
          `${progress.doneThrough}/${progress.total}`,
          t(asksToClose(progress.doneThrough, progress.total, chip.completedAt !== null)
            ? "betaChipsStepsDone"
            : "betaChipsDone"),
        ),
    ...(chip.shared ? [unbroken(t("betaShareMark"))] : []),
    /* D103. The created time is one fact and the space inside it is the first
       break the browser takes: driven at 400 before this, the run ended a line
       on `2026-11-23` and began the next on `09:36`, which reads as two facts
       rather than one timestamp.

       `unbroken` HERE AND NOT IN `formatLabTime`, which is where it looks like
       it belongs. That function also feeds `uniqueNames` as a tiebreaker, and a
       tiebreaker becomes part of a control's accessible name: putting the
       non-breaking space inside it would put one inside every name the
       verification harness addresses a colliding chip by. The page wants the
       protection and the name does not, so it is taken at the page. */
    unbroken(formatLabTime(chip.createdAt)),
  ];
}

/**
 * One chip's saved rehearsals, grouped by the e-beam step each is filed under.
 *
 * A GROUP ONLY WHERE SOMETHING IS SAVED, which is what empties the array on a
 * flow nobody has rehearsed and is what makes the button vanish. An e-beam step
 * with no rehearsal is not an empty group here: the place that says a step could
 * be rehearsed is the step's own pane, where the press that starts one lives.
 *
 * THE STEP IS SPELLED `step{n}. {process}`, WHICH IS THE HOME PAGE'S SPELLING AND
 * NOT THE SPINE'S. It looks like the spine's and is not: a vertebra's accessible
 * name is `${step.position} ${label}`, with no `step` and no stop, while
 * `betaHomeFlowNow` prints `지금 step3. 전자빔 리소그래피` on the landing page's
 * current-step line. The word is kept here because this list is read away from
 * any spine -- the popup covers the row -- so the number needs saying what it is,
 * and because the home page is where a reader has met the form before.
 */
function jobInfoOf(
  chip: ChipSummary,
  rehearsals: ReadonlyMap<number, readonly SavedLoading[]>,
): readonly JobInfoGroup[] {
  return chip.steps.flatMap((step) => {
    if (step.stepType !== EXPOSURE_STEP) return [];
    const saved = rehearsals.get(Number(step.id)) ?? [];
    if (saved.length === 0) return [];
    return [
      {
        position: step.position,
        processKey: STEP_REGISTRY[step.stepType].label,
        // Marked as opened from this list, so the builder's 돌아가기 comes back here.
        saved: saved.map((loading) => savedLoadingView(loading, "chips")),
      },
    ];
  });
}

/**
 * What the closing popup would ask about each of this person's flows.
 *
 * It comes down with the listing because the popup opens on the press that fills
 * a spine and no read on this surface is a GET. A closed flow is asked nothing,
 * so it carries nothing.
 */
function completionReviewsFor(me: ActiveCaller, lang: Lang): (chip: ChipSummary) => CompletionReview {
  const stepsByChip = ownFlowSteps(me);
  const machinesByGroup = Object.fromEntries(
    listEquipmentByGroup().map((listing) => [listing.group.key, listing.machines.map(machineViewOf)]),
  );
  return (chip) => {
    const steps = chip.completedAt === null ? (stepsByChip.get(chip.id) ?? []) : [];
    return completionReviewOf(steps, {
      commissionedChip: chip.ebeamMode === "commissioned",
      named: namedMaterials(steps),
      machinesByGroup,
      lang,
    });
  };
}

/**
 * The designer's own chips, each with the spine that says how far along it is.
 *
 * One listing. There was a second group below it for archived chips until the
 * archive was deleted, and a chip is now either a designer's work in hand or
 * gone.
 *
 * The listing is this component's own read. There is no GET route behind it,
 * matching every other read on this surface. Every flow is rendered and
 * ChipTagFilter narrows them by `?tag=` and by what is typed and puts them in
 * the order `?sort=` or a sort button names, in the browser. `listChips` hands
 * them over newest made first, which is also the default order.
 */
export default async function BetaChipsPage() {
  const me = await requireActive("/chips");
  const chips = listChips(me);
  // The upload page owns layouts; this one only offers the ones already there,
  // to a new chip and to a copy, and offers nothing when there are none,
  // because a chip needs no layout.
  const layouts = listLayouts(me).map((layout) => ({
    id: layout.id as number,
    name: layout.originalFilename,
    analysis: layout.analysis,
  }));
  /**
   * The substrates the new-chip form's box may offer.
   *
   * `offeredOptions` and not `namedMaterials`, which is the pair the flow
   * editor's page keeps apart at length: this box is a designer picking, so it
   * draws what the lab offers right now, and a substrate the lab has retired is
   * not something a new chip may start on. Nothing on this page reads a stored
   * substrate, so the second read that page needs has nothing to answer here.
   *
   * Flattened to the three fields the control draws, like every other view this
   * surface hands a client component: `CatalogOption` carries a branded id and
   * the manager's own detail fields, and neither belongs in the bundle.
   */
  const substrates = offeredOptions(me).substrate.map((option) => ({
    id: option.id as number,
    label: option.label,
    labelEn: option.labelEn,
  }));
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const reviewOf = completionReviewsFor(me, lang);

  /**
   * What each row's controls answer to, which is the chip's name until two
   * chips share one.
   *
   * D33. `chips.name` carries no UNIQUE, so a designer may run two `run A3`,
   * and every control on such a row is an icon whose accessible name is the
   * only name it has: the pen, the can and each vertebra of the spine. A role
   * query by name takes the first match, so one chip was unreachable and a
   * screen reader heard the same name twice.
   *
   * THE DISAMBIGUATOR IS THE TIME THE ROW ALREADY PRINTS, which is the third
   * way out. The ledger offered two, an id in every name or a UNIQUE on the
   * column, and rejected one as unreadable and the other as the owner's call.
   * lib/beta/unique-names.ts climbs a ladder instead: the name alone where it
   * stands alone, the created time where it does not, and the id only where
   * even that collides, which for two chips made in one minute is the only
   * thing left that tells them apart.
   *
   * Built here and not in the row, because which rows collide is a fact about
   * the list and a row cannot see it.
   */
  /**
   * WHAT THIS DESIGNER HAS ALREADY REHEARSED, PER FLOW AND PER E-BEAM STEP.
   *
   * `공정 플로우 목록 페이지에서 "Job info" 버튼을 누르면 저장된 Job 목록이 뜨고`
   *
   * ONE READ FOR THE WHOLE LISTING, which is what the map is for. A row cannot
   * ask for its own: this page draws every flow the designer has, so a read per
   * row is a query per row, and the listing already pays one for the steps.
   *
   * ASKED OF THE EXPOSURES ALONE, for the reason the flow editor gives in the
   * same words: nothing else is placeable, so handing this every step would be
   * asking whether a clean is in a window.
   */
  const ebeamSteps = chips.flatMap((chip) =>
    chip.steps.filter((step) => step.stepType === EXPOSURE_STEP),
  );
  const rehearsals = savedLoadingsForSteps(
    me,
    ebeamSteps.map((step) => step.id),
  );

  const readouts = flowReadouts(me, lang);

  const named = uniqueNames(
    chips.map((chip) => ({
      key: chip.id,
      facts: [chip.name],
      tiebreakers: [formatLabTime(chip.createdAt)],
      chip,
    })),
  );

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <FeatureGuide feature="chips" readerId={me.userId}>
        <NewChipForm layouts={layouts} substrates={substrates} empty={chips.length === 0} />
      </FeatureGuide>

      {/* D32. One armed row for the whole listing, held by the provider rather
          than by each row's own copy of ChipRowControls. Everything inside
          stays a server component: the rows are passed down as React nodes,
          through ChipTagFilter's `rows`, which Next renders on the server ahead
          of time, so the price this fix was declined at is not the price it
          costs. ArmedChip.tsx carries the measurement and the docs line. */}
      <ArmedChip>
        {chips.length === 0 ? null : (
          <ChipTagFilter
            tags={listChipTags(me)}
            lang={lang}
            rows={named.map(({ chip, name: rowName }) => ({
              id: chip.id,
              name: chip.name,
              createdAt: chip.createdAt,
              updatedAt: chip.updatedAt,
              tags: chip.tags,
              body: (
                <>
                  <div className="flow-heading">
                    <p className={RECORD_NAME}>
                      <Link className="text-link" href={`/chips/${chip.id}`} aria-label={rowName}>
                        {chip.name}
                      </Link>
                    </p>
                    <p className={`${RECORD_FACTS} meta`}>
                      {factsOf(chip, t).join(FACT_SEPARATOR)}
                    </p>
                  </div>
                  {chip.tags.length === 0 ? null : (
                    <p className="exposure-group-layers record-tags">
                      {chip.tags.map((tag) => (
                        <ChipTagLink key={tag} tag={tag} />
                      ))}
                    </p>
                  )}
                  {chip.steps.length === 0 ? null : (
                    <ChipSpine
                      chipId={chip.id}
                      steps={chip.steps}
                      chipClosed={chip.completedAt !== null}
                      rowName={rowName}
                      review={reviewOf(chip)}
                    />
                  )}
                  {/* THE SPINE BEFORE THE CONTROLS, WHICH IS D41 AND IS A CHANGE
                        OF DOM ORDER AND NOT OF CSS. At 400 a record stacks every
                        part full width in document order, so the row read name →
                        facts → pen and can → chain → current step, and a thumb
                        going from "which chip is this" to "how far along is it"
                        crossed the delete on the way. Now it reads name → facts →
                        chain → current step → pen, eye, copy and can, and nothing destructive
                        sits in that path.

                        NOT `order`, DELIBERATELY. D173 is the row for what `order`
                        costs: the layouts list paints in one sequence and hands a
                        screen reader another. Above 735px this record's three head
                        parts are placed by name with an explicit `grid-row: 1`, so
                        moving a sibling in the markup moves nothing there at all;
                        below it there is no template and the markup is the order.
                        One sequence, both widths.

                        WHAT IT COSTS ABOVE 735px is that the controls paint on the
                        head's line while they are now read after the chain. That
                        is the same kind of disagreement D173 names and the
                        opposite direction of it: there the trash arrives earlier
                        than it paints, here it arrives later, after the record has
                        finished saying what it is. A reader hears the chip, its
                        facts, where it has got to, and then what can be done to
                        it. */}
                  <ChipRowControls
                    chipId={chip.id}
                    chipName={chip.name}
                    rowName={rowName}
                    openHref={`/chips/${chip.id}`}
                    jobInfo={jobInfoOf(chip, rehearsals)}
                    readout={readouts.get(chip.id) ?? []}
                    layouts={layouts}
                  />
                </>
              ),
            }))}
          />
        )}
      </ArmedChip>
    </section>
  );
}
