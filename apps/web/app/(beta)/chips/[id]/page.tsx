import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  bookedWindowOf,
  bookingsForEditor,
  holdWarnings,
  offeredSlots,
  type StepBooking,
} from "@/lib/beta/bookings";
import { commissionChipSizeMm } from "@/lib/beta/commissions";
import { completionReviewOf } from "@/lib/beta/completion-review";
import { listEquipmentByGroup } from "@/lib/beta/equipment";
import { machineViewOf, type MachineView } from "@/lib/beta/equipment-pick";
import { EXPOSURE_STEP, savedLoadingsForSteps, type SavedLoading } from "@/lib/beta/ebeam-jobs";
import { AccountError } from "@/lib/beta/errors";
import { savedLoadingView, type SavedLoadingView } from "@/lib/beta/loading-view";
import { progressOf } from "@/lib/beta/flow-progress";
import { labEtchFits } from "@/lib/beta/etch-records";
import {
  chipIdSchema,
  listChipTags,
  namedMaterials,
  ownChipSubstrate,
  readChipFlow,
  type FlowStep,
} from "@/lib/beta/flows";
import { readOwnShare } from "@/lib/beta/flow-shares";
import type { LayoutLayer } from "@/lib/beta/layout-analysis";
import { listLayouts, readLayoutLayers, type LayoutId } from "@/lib/beta/layouts";
import { frameClass } from "@/lib/beta/page-frame";
import { slotHeadingKey } from "@/lib/beta/slot-naming";
import { materialViewsByCatalog, type MaterialView } from "@/lib/beta/material-view";
import { requireActive, type ActiveCaller } from "@/lib/beta/session";
import { stepFilesOfChip, type StepFile } from "@/lib/beta/step-files";
import { offeredOptions } from "@/lib/beta/step-catalog";
import { windowsOnDays, type Slot } from "@/lib/beta/slots";
import {
  CATALOG_KEYS,
  parseCatalogOptionId,
  pickedCatalogsOf,
  paramChoicesOf,
  type CatalogDetails,
  type CatalogOption,
  type CatalogOptionId,
  type StepType,
} from "@/lib/beta/step-registry";
import { getServerLang } from "@/lib/i18n-server";
import type { BookingView } from "./BookingPanel";
import type { BookableSlotView } from "./SlotPickerDialog";
import FlowEditor, {
  type ChipView,
  type ChipLayoutView,
  type CommissionView,
  type LayoutChoiceView,
  type MeasuredLayerView,
  type OptionView,
  type RequestFileView,
  type StepView,
} from "./FlowEditor";

/**
 * The editor's whole read. One server component, one query pair, no GET route
 * behind it, like every other read on this surface.
 *
 * The typed step union is flattened into a plain view here, on the server,
 * because a client component holds the step type as a value and cannot narrow
 * it: the parameter object reaches the form as a bag of named values and the
 * field table says what each one is called. The branded ids become plain
 * numbers for the same reason, which is also what they are on the wire.
 *
 * Two catalog reads, because they answer different questions and conflating
 * them is how a retired chemistry disappears out of a recorded step.
 * offeredOptions is what a designer may pick, so it drives the boxes.
 * namedMaterials is what the stored steps already name, which filters on
 * nothing, so a step still reads the chemistry it was run with after the lab
 * stopped offering it.
 *
 * The bookings are read here on every load and attached to the steps they
 * name, which is what makes the band in the rail derived. There is no column
 * behind it and 0009 says why there must never be one. A step whose booking is
 * cancelled simply has nothing attached on the next load.
 *
 * The slot windows are formatted here too, so lib/beta/lab-time.ts and its
 * Intl formatters stay out of the client bundle, which is the same reason this
 * component flattens the typed step union.
 */
export default async function BetaChipFlowPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string | string[] }>;
}) {
  const me = await requireActive("/chips");
  const askedStep = (await searchParams).step;
  const parsed = chipIdSchema.safeParse(Number((await params).id));
  if (!parsed.success) notFound();

  const offered = offeredOptions(me);
  const offeredView: Record<string, readonly OptionView[]> = Object.fromEntries(
    CATALOG_KEYS.map((key) => [
      key,
      offered[key].map((option) => ({
        id: option.id,
        label: option.label,
        labelEn: option.labelEn,
        pairedResistIds: option.pairedResistIds,
        details: option.details,
        spinCurve: option.spinCurve,
        imageFileId: option.imageFileId,
      })),
    ]),
  );

  /**
   * The layouts the head's box may offer, and the one this chip names.
   *
   * listLayouts answers live rows only, so a chip naming a tombstone finds no
   * match here. That is the `deleted` case rather than the `none` case, and the
   * two are kept apart for the reason SELECT_CHIP_SUMMARIES gives: a chip that
   * named a layout its designer has since deleted still named it, and drawing
   * that as no layout is a lie about a different thing.
   *
   * Read outside the try, because it is a question about this account rather
   * than about this chip, and a chip somebody else owns must still 404 below.
   */
  const owned = listLayouts(me);
  const layouts: LayoutChoiceView[] = owned.map((layout) => ({
    id: layout.id,
    name: layout.originalFilename,
    analysis: layout.analysis,
  }));

  const machines: Record<string, readonly MachineView[]> = Object.fromEntries(
    listEquipmentByGroup().map((listing) => [listing.group.key, listing.machines.map(machineViewOf)]),
  );
  const machineById = new Map(Object.values(machines).flat().map((machine) => [machine.id, machine]));

  let chip: ChipView;
  let slots: BookableSlotView[];
  let steps: StepView[];
  let commissions: CommissionView[];
  let layoutLayers: MeasuredLayerView[];
  let layoutPatternFileId: number | null;
  /**
   * The details of every catalog row this flow's steps name, including the rows
   * the lab has since withdrawn.
   *
   * D322's REMAINING HALF, AND IT IS A DATA ANSWER RATHER THAN A JUDGEMENT. The
   * judge reads a stage's own material to know which boxes that stage's card
   * draws, and `offered` cannot answer for an entry that has left the list. The
   * unit that fixed the count made the judge read such an id as unreadable,
   * which stopped the rail owing a withdrawn protectant a box no card draws and
   * cost one box in the other direction: a withdrawn RESIST's stage still draws
   * its target thickness and the rail stopped owing it. Neither reading is
   * right, because both are the rail guessing at a row it could simply have
   * been given.
   *
   * `namedMaterials` is already called below for the names, it already walks a
   * stage's choices through the registry, and `resolveOptions` already returns a
   * retired row with its fields. So this is that same map's other half, and with
   * it the judge resolves what the flow names whether the lab still offers it or
   * not. `unreadable` is then left for the one case it is honest about, which is
   * an id naming no catalog row at all.
   */
  let namedDetails: readonly (readonly [number, CatalogDetails])[];
  try {
    const flow = readChipFlow(me, parsed.data);
    const booked = bookingsForEditor(me, parsed.data);
    const named = namedMaterials(flow.steps);

    /**
     * Which windows this chip is already in, over both maps, because a window it
     * sent a standalone step to is one it is already in.
     *
     * READ HERE RATHER THAN SERVED WITH THE SLOTS, because `offeredSlots` knows
     * nothing about which chip is being looked at: it is the same list for every
     * chip this designer owns.
     */
    const inSlotAlready = new Set<number>(
      [...booked.steps.values(), ...booked.commissions.values()].map((held) => held.slot.id),
    );

    // Inside the try and below the bookings, which `holdsThisChip` needs, so a
    // chip somebody else owns still 404s above this.
    const offers = offeredSlots(me);
    slots = offers.map((offer) => ({
      id: offer.slot.id,
      flowStepType: offer.takesStepType,
      slotStepType: offer.slot.stepType,
      takesCommission: offer.takesCommission,
      // D118. The run when a run placed it, for the reason slot-naming.ts
      // gives: a picker row reading `CVD` on a Friday the lab runs LP oxide
      // names a slot the slots page calls something else.
      stepTypeKey: slotHeadingKey(offer.slot),
      when: whenOf(offer.slot),
      beamCurrentNa: offer.slot.beamCurrentNa,
      rations: offer.rations,
      operatorMemo: offer.slot.operatorMemo,
      hasRequirements: offer.slot.requirementSet !== null,
      // The names and not the address: the email SlotInCharge carries would be a
      // fact in a client bundle that nothing on this screen uses.
      owner:
        offer.slot.owner === null
          ? null
          : {
              displayName: offer.slot.owner.displayName,
              displayNameEn: offer.slot.owner.displayNameEn,
            },
      chipSquareMm: commissionChipSizeMm(offer.slot.requirementSet),
      census: offer.census,
      holdsThisChip: inSlotAlready.has(offer.slot.id),
    }));
    /**
     * The windows a standing booking's line is read apart from, which is not the
     * open calendar.
     *
     * D317. This used to be the picker's own offers, read off `offeredSlots`
     * above on the argument that the line after the press should climb the rungs
     * the pressed row did. A window the lab has closed is not among the offers
     * while the booking inside it stands. Close both
     * e-beam windows of one day and each booking's line was built from a list of
     * one, so the facts stopped colliding and the current F19 put on the line
     * was gone from both. `windowsOnDays` reads the day instead of the offer,
     * and `slots.ts` argues why the day is the stable set.
     *
     * Asked once for every day this chip's bookings sit on, so a chip holding
     * eight commitments into two runs costs one statement and two pairs of
     * parameters.
     */
    const heldWindows = [...booked.steps.values(), ...booked.commissions.values()].map(
      (held) => held.slot,
    );
    const namedApartFrom = windowsOnDays(
      me,
      heldWindows.map((slot) => ({ stepType: slot.stepType, onDate: slot.schedule.onDate })),
    );

    chip = {
      id: flow.chip.id,
      name: flow.chip.name,
      layout: layoutViewOf(flow.chip.layoutId, layouts),
      ebeamMode: flow.chip.ebeamMode,
      closed: flow.chip.completedAt !== null,
      substrate: ownChipSubstrate(me, flow.chip.id),
      tags: flow.chip.tags,
      tagsOffered: listChipTags(me),
      // Through the module that owns the reading rather than with a `.every`
      // here, because flow-progress.ts is the one place that says what a column
      // of marks means and a second reading of it is one able to disagree.
      flowFinished: progressOf(flow.steps).stance.at === "finished",
      completionReview: completionReviewOf(flow.steps, {
        commissionedChip: flow.chip.ebeamMode === "commissioned",
        named,
        machinesByGroup: machines,
        lang: await getServerLang(),
      }),
      share: readOwnShare(me, flow.chip.id),
      // The first booked commission that names a slot carrying requirements.
      // One chip can hold several commissions, and a chip cut to two sizes is
      // not a thing, so the first answer is the answer and a second slot
      // disagreeing is a question for whoever opened it.
      fixedChipSizeMm:
        flow.chip.ebeamMode === "commissioned"
          ? ([...booked.commissions.values()]
              .map((held) => commissionChipSizeMm(held.slot.requirementSet))
              .find((size) => size !== null) ?? null)
          : null,
    };
    /**
     * The layers this chip's layout measures, which is what the exposure step's
     * layer boxes offer.
     *
     * MEASURED AND NEVER TYPED, which is the one rule this surface holds about
     * geometry. The numbers come off layouts.layers_json, stored verbatim at
     * upload from KLayout's own region.area(), so a designer picks from what
     * their file actually draws rather than from layer numbers they remember.
     *
     * THE BOUNDING BOX TRAVELS WITH THE AREA NOW, WHICH THIS COMMENT USED TO
     * ARGUE AGAINST. It said the box decides whether the pattern fits the
     * slot's square, which is the booking gate's question and is answered there
     * against the slot's own set, so a box in the client bundle would be a
     * figure this screen has nothing to do with. The first half still holds and
     * the conclusion no longer does: unit 131 draws each layer's extent in the
     * dialog behind the e-beam card's pen, so a designer ticking a layer sees
     * which part of their own layout that dose writes. The figure never
     * compares the box against anything, which is the part of the old reasoning
     * that was really load-bearing.
     *
     * Empty for a chip naming no layout and for one naming a deleted layout,
     * and the second is why ownedLayersOf is a try of its own. readLayoutLayers
     * throws not_found for a soft-deleted row, deleteLayout never clears
     * chips.layout_id, and the outer catch turns not_found into a 404, so
     * without this a designer who deleted a layout a chip still names would
     * lose the whole chip page rather than one card's worth of choices.
     *
     * The same read also prices every standing booking below, which is why it
     * answers the measurement rather than this view: the estimate is computed
     * over `area_um2` and a second read would be a second place for the page and
     * the gate to disagree about a chip's geometry.
     */
    const layers = ownedLayersOf(me, flow.chip.layoutId);
    layoutLayers = (layers ?? []).map((measured) => ({
      layer: measured.layer,
      datatype: measured.datatype,
      areaUm2: measured.area_um2,
      bbox: measured.bbox,
    }));
    /**
     * Where the exposure dialog's figure fetches the layout's own patterns
     * from, which is an id and never the document: 0041's largest live
     * document is megabytes and a chip page already carries every step on the
     * flow.
     *
     * Off `owned` rather than through a read of its own, because the listing
     * above has already answered it for every layout this designer holds and a
     * second statement would be a second place for the page to disagree with
     * itself about which file a layout draws. A layout the designer has since
     * deleted is not in that list, which is the same null a chip with no
     * layout gets and the same fallback.
     */
    const linked = owned.find((layout) => layout.id === flow.chip.layoutId);
    layoutPatternFileId = linked?.analysis === "ready" ? linked.patternSvgFileId : null;

    namedDetails = [...named.values()].map((option) => [option.id, option.details] as const);
    // One statement for the whole chip, so the editor's read does not ask once
    // per step for a document only dicing steps carry.
    const requests = stepFilesOfChip(getDb(), parsed.data);
    /**
     * Every rehearsal of this designer's own that belongs to each of this flow's
     * exposures, for the list the pane draws on one.
     *
     * `이렇게 저장한 Job 목록은 전자빔리소그래피 편집 페이지에서 볼 수 있고.` It
     * answers a list per step rather than one Batch id, because the owner asked
     * to save several and `한 플로우에 여러 전자빔리소그래피 스텝이 있을 수 있으니`
     * is a flow with more than one pane to draw them in.
     *
     * ONE READ FOR THE WHOLE CHIP, like the documents above, because a flow may
     * carry eight exposures and the rail is drawn in one pass.
     *
     * ASKED OF THE EXPOSURES ALONE. Nothing else is placeable: a Job shoots
     * `ebeam_litho` and the builder's pattern list is built from that step type,
     * so handing this every step would be asking whether a clean is in a window.
     */
    const rehearsals = savedLoadingsForSteps(
      me,
      flow.steps.filter((step) => step.stepType === EXPOSURE_STEP).map((step) => step.id),
    );
    steps = flow.steps.map((step) => {
      const materials = materialViewsByCatalog(
        pickedCatalogsOf(step.stepType),
        step.plannedMaterials,
        named,
      );
      return {
        id: step.id,
        position: step.position,
        commissionId: step.commissionId,
        stepType: step.stepType,
        plannedParams: step.plannedParams,
        actualParams: step.actualParams,
        done: step.done,
        materials,
        nestedMaterials: nestedMaterialViews(step.stepType, step, named),
        requestFile: requestViewOf(requests.get(step.id)),
        note: step.note,
        createdAt: step.createdAt,
        equipment: step.equipmentId === null ? null : (machineById.get(step.equipmentId) ?? null),
        measuringEquipment:
          step.measuredEquipmentId === null ? null : (machineById.get(step.measuredEquipmentId) ?? null),
        booking: bookingViewOf(booked.steps.get(step.id), flow.steps, layers, namedApartFrom),
        rehearsals: rehearsalsOf(step, rehearsals),
      };
    });

    // The commissions this chip holds, each with the booking that names it or
    // null. Null is the warning: the rail draws its band in the warning colour
    // and the panel says so out loud, and both are derived from the absence of
    // this object on every load. 0009's rule, extended to the body: there is no
    // flag behind it and there must never be one, so a cancelled booking brings
    // the warning back with nothing to clear.
    commissions = flow.commissions.map((body) => ({
      id: body.id,
      createdAt: body.createdAt,
      booking: bookingViewOf(booked.commissions.get(body.id), flow.steps, layers, namedApartFrom),
    }));
  } catch (error) {
    // A chip somebody else owns and a chip that never existed both arrive here,
    // and both are a 404 rather than a page that says one of them exists.
    if (error instanceof AccountError && error.code === "not_found") notFound();
    throw error;
  }

  return (
    <FlowEditor
      /**
       * THIS PAGE TAKES THE WINDOW, SAID OUT LOUD HERE. D213, and the shape
       * D147 asked for. Every other page on this surface names its measure and
       * this one named nothing, so the most-used screen on the surface was
       * full-bleed by the absence of a decision rather than by one.
       *
       * `full` and not `tool`, which is the other way D213 offered. The rail
       * and the detail pane stand side by side and the product grid is narrower
       * than that pair needs; measured, `tool` would also change nothing on
       * screen, because `--layout-measure` is read by the tile's grid track and
       * `.flow-page` is not a tile. A declaration that moves no pixel and reads
       * as a width is worse than none.
       *
       * The call is here rather than in FlowEditor.tsx so the frame stays the
       * page's own decision, which is what page-frame.test.ts sweeps for.
       */
      measureClass={frameClass("full")}
      chip={chip}
      steps={steps}
      commissions={commissions}
      offered={offeredView}
      namedDetails={namedDetails}
      slots={slots}
      layouts={layouts}
      layoutLayers={layoutLayers}
      layoutPatternFileId={layoutPatternFileId}
      machines={machines}
      etchFits={labEtchFits()}
      openStepId={Number(Array.isArray(askedStep) ? askedStep[0] : askedStep) || null}
    />
  );
}

/**
 * The chip's layout's measured layers, or null, with a deleted row answering
 * null rather than 404ing the page.
 *
 * NULL AND NOT AN EMPTY LIST, which `layoutLayersAsRunner` already answers for
 * the operator's side and for its reason. A chip with no layout and a chip whose
 * pattern is nothing are different facts: `holdWarnings` prices the second as an
 * exposure that writes no layer and would tell a designer their dose was wrong
 * when what happened is that they deleted the file. The layer boxes take the
 * empty list, because for them the two cases really are the same, which is "no
 * layer to offer".
 */
function ownedLayersOf(
  caller: ActiveCaller,
  layoutId: number | null,
): readonly LayoutLayer[] | null {
  if (layoutId === null) return null;
  try {
    return readLayoutLayers(caller, layoutId as LayoutId);
  } catch (error) {
    if (error instanceof AccountError && error.code === "not_found") return null;
    throw error;
  }
}

/**
 * Which of the three layout cases this chip is in.
 *
 * The id with no live row is the one worth naming. It is a layout the designer
 * deleted while this chip still pointed at it, which deleteLayout allows
 * because it soft-deletes and never clears chips.layout_id.
 */
function layoutViewOf(
  layoutId: number | null,
  layouts: readonly LayoutChoiceView[],
): ChipLayoutView {
  if (layoutId === null) return { kind: "none" };
  const live = layouts.find((layout) => layout.id === layoutId);
  return live === undefined
    ? { kind: "deleted", id: layoutId }
    : { kind: "linked", id: live.id, name: live.name };
}

/**
 * What every option a step names inside its own parameters is called, keyed by
 * option id.
 *
 * A recipe's stages hold them, each naming its own materials beside its own
 * figures, and so does an etch's target film; `paramChoicesOf` walks both, so
 * this is the one place that reaches into a parameter for an option id. `named` already holds the row, blind to
 * retirement, because flows.ts collects them along with the materials.
 *
 * Read through the registry rather than by naming a key, so the one process
 * type still to move onto stages needs nothing added here. A deposition's
 * layers were a second half of this walk until their metals became stages, and
 * they are covered by the same call now.
 */
function nestedMaterialViews(
  stepType: StepType,
  step: { readonly plannedParams: Readonly<Record<string, unknown>> },
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
): Readonly<Record<string, MaterialView>> {
  const held = paramChoicesOf(stepType, step.plannedParams).map((answer) => answer.value);
  const views: Record<string, MaterialView> = {};
  for (const answer of held) {
    const choice = answer as { kind?: unknown; optionId?: unknown } | undefined;
    if (choice?.kind !== "listed") continue;
    const id = parseCatalogOptionId(choice.optionId);
    if (id === null) continue;
    const option = named.get(id);
    views[String(id)] = {
      kind: "listed",
      id,
      label: option?.label ?? null,
      labelEn: option?.labelEn ?? null,
    };
  }
  return views;
}

/**
 * What one step's pane says about the Job builder, or null for a step no Job
 * shoots.
 *
 * THE OWN-PROCESS WAY IN, RESOLVED ON THE SERVER. Two facts decide it and the
 * pane may ask neither: which step type a Job shoots is `EXPOSURE_STEP`, which
 * sits beside the database connection, and what is filed under this step is a
 * read. Both are here, so what crosses the wire is a list of names and where
 * each one opens.
 *
 * A STEP WITH NOTHING SAVED GETS AN EMPTY LIST, rather than null. The pane draws
 * the way in for any list, and the press is what makes the first loading, so
 * hiding it would hide it from exactly the person who has not found it yet.
 */
function rehearsalsOf(
  step: FlowStep,
  saved: ReadonlyMap<number, readonly SavedLoading[]>,
): readonly SavedLoadingView[] | null {
  if (step.stepType !== EXPOSURE_STEP) return null;
  return (saved.get(Number(step.id)) ?? []).map((loading) => savedLoadingView(loading));
}

/** One request document flattened for the wire, or null. The id is what the download route takes. */
function requestViewOf(file: StepFile | undefined): RequestFileView | null {
  return file === undefined
    ? null
    : { id: file.id, name: file.originalFilename, byteSize: file.byteSize };
}

/**
 * Which day of the lab's calendar a slot falls on, which is the whole of what
 * this page says about when a slot is, and since unit 148 the whole of what any
 * slot knows.
 *
 * `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지 말자.` SlotCard.tsx carries
 * that decision and what it cost. The step type travels beside this as a
 * dictionary key, because this page has no language of its own.
 *
 * A BOOKING'S OWN WINDOW IS READ BY `bookedWindowOf` AND NOT BY THIS, with the
 * same reading and for the same reason. The rule that names that window needs
 * it beside its neighbours, so the whole value is built where the rule lives
 * rather than assembled out of facts this page spells one at a time.
 */
function whenOf(slot: Slot): string {
  return slot.schedule.onDate;
}

/**
 * One booking flattened for the wire, or null. The same shape whether it names a
 * step or a body.
 *
 * The flow and the geometry are here so the warnings can be, and they are
 * recomputed on this read rather than carried on the row: holdWarnings says why
 * a re-priced estimate is never stored. The arguments are the page's own
 * because it already holds both, and asking bookings.ts to read the flow again
 * would be a second read of the chip on the one page that has just done it.
 *
 * The open windows arrive the same way and for the same reason. They are the
 * list the held window is named against, the page has just read them for the
 * picker, and a second read would be a second answer to which windows the lab
 * is offering.
 */
function bookingViewOf(
  held: StepBooking | undefined,
  steps: readonly FlowStep[],
  layers: readonly LayoutLayer[] | null,
  namedApartFrom: readonly Slot[],
): BookingView | null {
  return held === undefined
    ? null
    : {
        id: held.booking.id,
        // The window and its machine's other windows as one value, because
        // which facts name a window is a property of the windows beside it.
        // bookings.ts owns that rule; the two loose facts this page used to
        // bridge instead are what F19 was.
        window: bookedWindowOf(held.slot, namedApartFrom),
        reservedMinutes: held.booking.reservedMinutes,
        slotClosed: held.slot.closedAt !== null,
        // The same day-only reading `bookedWindowOf` gives the window above, so
        // the run a commitment came out of is named the way the run it landed
        // in is.
        deferredFrom:
          held.deferredFromSlot === null ? null : { when: whenOf(held.deferredFromSlot) },
        warnings: holdWarnings({
          reservedMinutes: held.booking.reservedMinutes,
          subject: held.booking.subject,
          slot: held.slot,
          steps,
          layers,
        }),
      };
}
