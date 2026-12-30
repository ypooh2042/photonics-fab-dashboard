import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "../../../glyphs";
import BookingWarningBox from "../../../BookingWarningBox";
import HeldDeferral from "./HeldDeferral";
import { getServerLang } from "@/lib/i18n-server";
import { countPhrase, translate, type DictKey, type Lang } from "@/lib/i18n";
import {
  bookingIdSchema,
  deferDestinationsOf,
  heldFlowFor,
  type HeldFlow,
} from "@/lib/beta/bookings";
import { FACT_SEPARATOR, factRun, withUnit } from "@/lib/beta/fact-run";
import { listedIdOf } from "@/lib/beta/choice";
import { EXPOSURE_KIND_RULES, exposureKindOf } from "@/lib/beta/exposure-alignment";
import { formatBytes } from "@/lib/beta/bytes";
import { fixedThicknessForStep, listedSubstrateForStep } from "@/lib/beta/catalog-details";
import { AccountError } from "@/lib/beta/errors";
import { listEquipmentByGroup } from "@/lib/beta/equipment";
import { plannedLinesOf, shownFlowOf } from "@/lib/beta/flow-readout";
import type { FlowStep } from "@/lib/beta/flows";
import { owedBoxesOf, owedSays } from "@/lib/beta/step-debt";
import { stepLocks } from "@/lib/beta/step-locks";
import { frameClass } from "@/lib/beta/page-frame";
import { displayNameFor } from "@/lib/beta/person-name";
import { RECORD, RECORD_LIST, RECORD_NAME } from "@/lib/beta/record-shape";
import { asOperatorCaller, requireActive } from "@/lib/beta/session";
import { slotHeadingKey } from "@/lib/beta/slot-naming";
import {
  STEP_REGISTRY,
  type CatalogDetails,
  type StepMaterials,
} from "@/lib/beta/step-registry";

/**
 * ONE COMMISSION AS THE PERSON WHO HAS TO RUN IT READS IT.
 *
 * `공정 관리자들은 공정 슬롯에서 의뢰 목록을 클릭할 수 있고, 클릭하면 의뢰된 공정
 * 플로우 전체를 보고 레이아웃도 다운로드 받을 수 있음(플로우 수정은 불가). 단,
 * 의뢰받은 공정만 해당함. 의뢰받지 않은 타 공정 플로우는 볼 수 없음.`
 *
 * ITS OWN ROUTE AND NOT THE EDITOR WITH THE CONTROLS HIDDEN. The editor is a
 * client component holding a form per step, a save, an add tray, a delete and a
 * rename, and every one of those is one prop away from being drawn again. There
 * is nothing to hide here because there is nothing to hide: the flow below is
 * text, and the only way to put a control on it is to write one.
 *
 * THE DEFERRAL IS HERE BECAUSE IT BELONGS TO THE WORK AND NOT TO THE WINDOW.
 * `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는 경우가
 * 발생할 수 있음`, and the common order is to close the broken window first and
 * move the work out of it after. Drawn on the slot card it could not survive
 * that order: the month renders listOpenSlots alone, so a closed slot reaches no
 * card and the gesture it is most needed for had no surface at all. This page is
 * keyed on a booking, which is the thing being moved, and it renders for a
 * closed slot exactly as it does for an open one.
 *
 * THE WHOLE FLOW, NOT THE THREE MEMBERS. 플로우 전체, and the physics agrees: an
 * exposure lands on whatever the steps before it left on the chip, so a manager
 * who can see only the body is reading a recipe with its first half torn off.
 * The steps this booking actually commits the lab to are marked inside it,
 * because the rest is what the designer does in their own lab.
 */
export default async function BetaHeldFlowPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireActive("/slots");
  const parsed = bookingIdSchema.safeParse(Number((await params).id));
  if (!parsed.success) notFound();

  let held: HeldFlow;
  try {
    held = heldFlowFor(me, parsed.data);
  } catch (error) {
    if (error instanceof AccountError && error.code === "not_found") notFound();
    throw error;
  }

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  /* The figures the flow below prints, over the whole flow and not this booking's
     own slot, because a chip can hold a second body booked into a run at another
     current. What a step still owes is asked of the same ones, or a figure
     printed here would also be named as an empty box. */
  const { steps: shownSteps, named } = shownFlowOf(held.flow);
  const machineNames = new Map<number, string>(
    listEquipmentByGroup().flatMap((listing) =>
      listing.machines.map((machine) => [machine.id, machine.name] as const),
    ),
  );

  /**
   * Whether this step is one the lab was asked to run, which is the mark the
   * page exists to put on the flow.
   *
   * Read off the booking's subject rather than off a column, because that is
   * where the fact is: a commission booking names the body and every member
   * points back at it, and a step booking names one row. 0009 says why there is
   * no column and must never be one.
   */
  const subject = held.subject;
  const commits = (step: FlowStep): boolean =>
    subject.kind === "commission"
      ? step.commissionId === subject.commissionId
      : step.id === subject.stepId;

  /** The kind of exposure this body books as, read off its exposure member, so it can be stated once above the flow. */
  const exposureKind =
    subject.kind === "commission"
      ? (held.flow.steps
          .filter(commits)
          .map((step) => exposureKindOf(step.stepType, step.plannedParams))
          .find((kind) => kind !== null) ?? null)
      : null;

  /**
   * What the lab published about each entry this flow names, keyed by the
   * entry's own id.
   *
   * Off `named` rather than off the whole catalog, because the judge resolves a
   * stage's own choice through this map and `namedMaterials` above already
   * collected exactly the ids these steps name, stage materials included. Every
   * id the judge can look up is therefore in here, retired entries among them.
   * The flow editor's rail reaches the same rows a different way, through the
   * `namedDetails` its own page hands it, and that page's docblock says why it
   * cannot do it off `offered` alone.
   *
   * IT IS REQUIRED AND THE EMPTY MAP IS A WRONG ANSWER RATHER THAN A QUIET ONE,
   * AND WHAT GOES WRONG CHANGED DIRECTION AT UNIT 181A. Unit 173 recorded the
   * old failure here: an emptied map read as an unclassified entry, which draws
   * the full box set, so `목표 두께 (nm) (단계 2)` stood in the owed line against
   * a stage card that draws no such box. The judge now reads an id it cannot
   * resolve as an entry nobody here can classify, so an emptied map makes every
   * listed stage material unreadable and this page stops naming a box it can
   * name today. The map is still required and an empty one is still wrong; it is
   * wrong by under-owing rather than by over-owing.
   */
  const detailsByOption = new Map<number, CatalogDetails>(
    [...named.values()].map((option) => [option.id, option.details] as const),
  );
  const films = [...named.values()].filter((option) => option.catalogKey === "film");
  const commissionedChip = held.flow.chip.ebeamMode === "commissioned";

  /**
   * Which boxes one step is still asking the requester for.
   *
   * THE LOCKS ARE THE HALF THAT IS EASY TO DROP AND COSTS THE MOST. A
   * commissioned chip's prep step is cut to the slot's size and a commissioned
   * exposure runs at the slot's current, so both boxes are the facility's and
   * neither is anybody's debt. Reproduced by unit 173 with `locks` left out, on
   * a commissioned chip holding one prep and one exposure: three extra boxes
   * across two rows, `칩 가로 (mm)`, `칩 세로 (mm)` and `빔 전류 (nA)`, every one
   * of them a box nobody could fill. The same prep row on a self-run chip owes
   * both size boxes off the identical stored parameters, which is what says the
   * difference is the lock and not the step type.
   *
   * Only `commissionedChip` and the fixed thickness decide anything here. The
   * judge reads membership and never the figure beside it, and the two arms that
   * would want a figure turn on `commissionedChip` alone, which is why a null
   * chip size is honest rather than a gap: `Chip` carries no fixed size, that
   * number is derived per load from the slot one of the chip's commissions is
   * booked into, and nothing on this page writes a box.
   *
   * The beam current is the subject slot's for the steps this booking commits
   * and null for the rest, which for the same reason as above changes no
   * verdict. The figures the flow below prints come off `shownSteps` instead.
   */
  const owedNames = (step: FlowStep): readonly string[] => {
    const materials: StepMaterials = step.plannedMaterials;
    const owed = owedBoxesOf({
      stepType: step.stepType,
      params: step.plannedParams,
      materials,
      locks: stepLocks({
        stepType: step.stepType,
        commissionedChip,
        fixedChipSizeMm: null,
        fixedThicknessNm: fixedThicknessForStep(step.stepType, films, listedIdOf(materials.film)),
        listedSubstrateUm: listedSubstrateForStep(step.stepType, materials.substrate, detailsByOption),
        slotBeamCurrentNa: commits(step) ? held.slot.beamCurrentNa : null,
      }),
      detailsByOption,
    });
    return owed.map((box) => owedSays(box, t));
  };

  return (
    <>
      <section data-held-section className={`product-tile-light ${frameClass("tool")}`}>
        <Link className="text-link text-link-back" href="/slots">
          <ChevronLeftIcon />
          {t("betaHeldBack")}
        </Link>

        <h1 className="display-md">{held.flow.chip.name}</h1>

        {/* READ-ONLY, SAID OUT LOUD. 플로우 수정은 불가, and a page that simply
            has no controls on it reads to a manager as a page that has not
            finished loading its controls. One sentence is cheaper than that
            doubt. */}
        <p className="notice">{t("betaHeldReadOnly")}</p>

        <dl className="slot-facts">
          <dt>{t("betaHeldRequester")}</dt>
          <dd>{displayNameFor(held.requester, lang)}</dd>

          {/* D118. `slotHeadingKey` and not the step type, which is what this
              said and which cannot name a placed slot: both oxide timetables
              place a `cvd` slot, so an operator reading a Friday was told `CVD`
              here and `LP Oxide` on the slots page about the same row. Two
              independent readers of wave 14 found it. */}
          <dt>{t("betaHeldSlot")}</dt>
          <dd>
            {t(slotHeadingKey(held.slot))}
            {FACT_SEPARATOR}
            {held.slot.schedule.onDate}
          </dd>

          {/* Only where there is one. A date slot rations nothing, so a booking
              into one reserves no minutes and a row here would have to invent a
              figure. */}
          {held.reservedMinutes === null ? null : (
            <>
              <dt>{t("betaHeldReserved")}</dt>
              <dd>
                {withUnit(String(held.reservedMinutes), t("betaSlotsMinutes"))}
              </dd>
            </>
          )}

          {/* A body's exposure member says its kind, so a holding that is a
              standalone step has none to state. */}
          {exposureKind === null ? null : (
            <>
              <dt>{t("betaHeldExposureKind")}</dt>
              <dd>{t(EXPOSURE_KIND_RULES[exposureKind].labelKey)}</dd>
            </>
          )}
        </dl>

        {/* WHAT IS WRONG WITH THIS REQUEST, WHERE THE PERSON WHO HAS TO RUN IT
            WILL SEE IT.

            The booking gate used to refuse an unmet layout rule and used to
            refuse any edit to a booked step, so nothing holding a slot could be
            in either state and this page needed no such box. Both refusals are
            the designer's warning now, and a warning only the designer reads is
            one the operator meets at the tool.

            Directly under the facts and above the layout, because the line each
            one answers is immediately above it. 예상 노광 시간 is computed over the
            pattern's measured area, so for a pattern that overruns the write
            field that figure prices an exposure the machine may have to stitch,
            and for a request whose dose has since been raised that figure is no
            longer what the exposure needs at all.

            The broken-rule box gets a second sentence about the figure above it,
            and only where there is a figure. A date slot reserves nothing. The
            two hold warnings get none: `hold_outgrown`'s own box already carries
            both minutes and, since D130's follow-up row, the dose they were
            priced at, and `hold_unpriceable` has nothing to compare.

            The same warning hue and the same box as the designer reads, for the
            same reason: nothing here has been refused. What the operator does
            about it is theirs, and this box offers nothing to do about it: the
            one control on this page moves this commitment to another day and
            is no answer to a pattern that overruns a write field. */}
        {held.warnings.map((warning) => (
          <BookingWarningBox key={warning.kind} warning={warning} t={t}>
            {warning.kind === "requirements_unmet" && held.reservedMinutes !== null
              ? ` ${t("betaHeldRulesUnmetReserved")}`
              : null}
          </BookingWarningBox>
        ))}

        {/* IN THIS TILE AND NOT ITS OWN. One line of content in a tile of its
            own put a full section gap on either side of a filename: measured at
            1440, the three-tile shape spent 280px of the page on the space
            around a 12 KiB download link. It belongs with the facts, because it
            is one of them: what the lab was handed.

            An anchor and not a Link, because what this fetches is bytes with a
            content-disposition rather than a route in this app, and Next's
            client router would try to render the response. */}
        <h2 className="tagline">{t("betaHeldLayoutHeading")}</h2>
        {held.layout === null ? (
          <p className="notice">{t("betaHeldLayoutNone")}</p>
        ) : (
          <p className="body">
            <a className="text-link" href={`/api/beta/files/${held.layout.fileId}`}>
              {held.layout.name}
            </a>
            {FACT_SEPARATOR}
            {formatBytes(held.layout.byteSize)}
          </p>
        )}
      </section>

      {/* BETWEEN THE FACTS AND THE FLOW.

          Directly under the 공정 슬롯 row it is about, and above a list that is
          as long as the chip's whole process: an operator who comes here with a
          broken machine should not have to scroll past somebody's recipe to
          reach the one thing they came to press.

          Its own tile rather than a row in the facts, because the tile above it
          says 이 페이지에서는 수정할 수 없고 and that sentence is about the
          commissioned flow. A button in the same box would read as the exception
          to it.

          `canDefer` STRAIGHT OFF THE SLOT, so this surface decides nothing. The
          rule is lib/beta/slots.ts's and the route enforces it again. This
          page's own gate is a different question, the 담당자 or the opener,
          which does not read the grant. */}
      {held.slot.canDefer ? (
        <section data-held-section className={`product-tile-light ${frameClass("tool")}`}>
          <h2 className="tagline">{t("betaHeldDeferHeading")}</h2>
          <p className="notice">{t("betaHeldDeferScope")}</p>
          {/* Named for the run and not the chip, because the run is what the
              command is checked against. It is the same pair of values the
              betaHeldSlot row above states, so the name an operator drives
              matches the line they read it from. */}
          <HeldDeferral
            slotId={held.slot.id}
            booking={{ bookingId: parsed.data, subject: held.subject }}
            reservedMinutes={held.reservedMinutes}
            subject={`${t(slotHeadingKey(held.slot))} · ${held.slot.schedule.onDate}`}
            destinations={deferDestinationsOf(asOperatorCaller(me), held.slot.id)}
          />
        </section>
      ) : null}

      <section data-held-section className={`product-tile-light ${frameClass("tool")}`}>
        <h2 className="tagline">{t("betaHeldFlowHeading")}</h2>
        <div className={RECORD_LIST}>
          {shownSteps.map((step) => {
            const owed = owedNames(step);
            return (
              <article className={RECORD} key={step.id}>
                <h3 className={RECORD_NAME}>
                  {/* The second fact is the mark, as a word rather than a
                      colour, because which steps the lab is running is the one
                      thing on this page a manager must not have to infer from a
                      tint.

                      The position and the step's name are one fact, which is
                      what `factRun` binds here: `5.` on one line and `칩 다이싱`
                      on the next would be a numbered list that has lost its
                      number. */}
                  {factRun([
                    `${step.position}. ${t(STEP_REGISTRY[step.stepType].label)}`,
                    ...(commits(step) ? [t("betaHeldCommitted")] : []),
                  ])}
                  {/* The count in the head and the names in the facts below,
                      which is one fact at two densities and not two facts. An
                      operator arriving at a twenty-step flow reads the heads to
                      find the requests that are not finished; once they have found
                      one they read what it is short of.

                      A PILL AND NOT A SECOND `·` PHRASE, which is the one choice
                      here. 이 슬롯에서 진행 above is part of the sentence the
                      heading is, because it says what this row IS to the lab;
                      this says the request is not finished being written, which is
                      a standing fact about the row and is what `.mode-badge`
                      already carries elsewhere on this surface. Its `white-space:
                      nowrap` is also what keeps the figure and what it counts on
                      one line, which is why this composes with a plain space
                      rather than with `withUnit`. That helper would prevent a break
                      this pill cannot make.

                      THE SECOND HALF OF THAT SENTENCE IS GONE AND WAS WRONG. It
                      said a U+00A0 put a character nobody can retype into the rail
                      row's accessible name. `playwright-core` folds `\s+`, and
                      JavaScript's `\s` includes U+00A0, so a name carrying one
                      answers to the spelling with ordinary spaces as well; unit 188
                      spelled every mark on that rail row with `FACT_SEPARATOR` and
                      measured the row still answering. FlowEditor.tsx carries the
                      reading. */}
                  {owed.length === 0 ? null : (
                    <>
                      {" "}
                      <span className="mode-badge">
                        {countPhrase(owed.length, "betaFlowOwedBoxes", lang)}
                      </span>
                    </>
                  )}
                </h3>
                <HeldStepFacts
                  facts={plannedLinesOf(
                    step,
                    machineNames,
                    named,
                    lang,
                    t,
                  )}
                  owed={owed}
                  note={step.note}
                  lang={lang}
                />
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

/**
 * The values, the boxes still empty, and then the designer's own words.
 *
 * THE OWED LIST REPLACES THE BLANK SENTENCE RATHER THAN STANDING BESIDE IT.
 * `betaHeldStepBlank` says the requester has not written this step's conditions,
 * which is true of a step with no facts and is the least a page can say; naming
 * the boxes says the same thing and says which, and a manager who has to ring
 * the requester needs the second. The sentence is still the answer for a blank
 * step that owes nothing, which is a step whose every box is optional or is the
 * facility's own.
 */
function HeldStepFacts({
  facts,
  owed,
  note,
  lang,
}: {
  facts: readonly string[];
  /** The owed boxes as the page already named them, each with the stage or dose it is in. */
  owed: readonly string[];
  note: string | null;
  lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  const owedLine =
    owed.length === 0 ? null : (
      /* THE HUE IS ON AN INNER SPAN AND `.step-sum` IS ON THE PARAGRAPH, which
         is the idiom `ChipSpine.tsx` already uses and is not a style choice.
         Both rules are one class deep and `.step-sum`'s `color` is declared
         later in design-system.css, so the two on one element resolve to the
         muted ink and the warn class does nothing: measured through
         `drive surfaces`, the line reported `ink: #333333` light and `#cccccc`
         dark, which is a class the markup claims and the page does not have.

         `factRun` for the reason every other run on this surface takes it: a box
         and the stage it is in are one address, and a plain join offers the
         browser a break inside it. */
      <p className="step-sum">
        <span className="fact-warn">{`${t("betaFlowOwedBoxesLead")}: ${factRun(owed)}`}</span>
      </p>
    );
  if (facts.length === 0 && note === null) {
    return owedLine ?? <p className="step-sum">{t("betaHeldStepBlank")}</p>;
  }
  return (
    <>
      {/* A paragraph per line, inside one element rather than as several.
          `.record` is a grid with a `--space-xs` row gap, so loose paragraphs
          would put the gap that separates the step's name from its facts
          between every stage as well, and a numbered sequence set that far
          apart reads as a list of unrelated facts. Preflight leaves a paragraph
          no margin, so inside the wrapper they stack as the lines they are.

          Keyed on the position, because two stages of one recipe can hold the
          same figures and read identically. */}
      <div>
        {facts.map((line, at) => (
          <p className="step-sum" key={at}>
            {line}
          </p>
        ))}
      </div>
      {owedLine}
      {note === null ? null : <p className="slot-memo">{note}</p>}
    </>
  );
}
