import Link from "next/link";
import { ChevronLeftIcon } from "../../glyphs";
import { notFound } from "next/navigation";
import { getServerLang } from "@/lib/i18n-server";
import { getDb } from "@/lib/db";
import { findAdminContact } from "@/lib/beta/accounts";
import { translate, type DictKey } from "@/lib/i18n";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { fieldsOf, type FieldNeed } from "@/lib/beta/flow-fields";
import { frameClass } from "@/lib/beta/page-frame";
import { NESTED_RECORD, RECORD, RECORD_FACTS, RECORD_LIST, RECORD_NAME } from "@/lib/beta/record-shape";
import { requireActive } from "@/lib/beta/session";
import { describeDetails, nameCatalogChoice } from "@/lib/beta/catalog-details";
import { offeredOptions } from "@/lib/beta/step-catalog";
import { isDescribedStepType } from "@/lib/beta/step-description-markup";
import { stepDescriptionOf } from "@/lib/beta/step-descriptions";
import {
  STEP_REGISTRY,
  allCatalogsOf,
  catalogLabelFor,
  labelFor,
  needsSpinCurveNotice,
  stepTypeSchema,
  type CatalogOption,
} from "@/lib/beta/step-registry";
import CatalogFigure from "../../CatalogFigure";
import StepDescription from "../../StepDescription";
import CatalogImage from "../../CatalogImage";
import SpinCurveChart from "../../SpinCurveChart";

/**
 * One step type, explained.
 *
 * The segment is the step type's own name and never a number. The eleven are
 * code, so there is no row to carry an id, and `/steps/ebeam_litho` is
 * also the only form of this URL somebody can read or type. It is parsed
 * against the StepType union at the boundary like any other external string,
 * because a URL is external data, and anything that is not one of the eleven is
 * a 404 rather than a page drawn around a value no code understands.
 *
 * Three sections, in the order a designer needs them. What the step is, what
 * can go in it, and what it writes down. The last of those is the one the
 * surface never said anywhere before this page: it is read off the schemas the
 * registry already holds, so it costs nothing and is the thing a designer most
 * wants before they lay a flow down.
 *
 * The fourth section was the conditions a manager had published for this step
 * type, and 0029 withdrew that library: a slot fixes what a commission runs at,
 * so the numbers live on the member step and nowhere else.
 */
/**
 * What this page says about each of a step's boxes, which is three answers
 * where it used to give two.
 *
 * THE THIRD ONE IS THE WHOLE OF WHAT THE OLD READ COULD NOT SAY. A hard bake's
 * temperature is a figure nothing refuses: the schema takes a step without it
 * and a booking goes through, so `requiredParamsOf` called it optional and this
 * page told a designer it was fine to leave blank. It is also a dial on an oven
 * that somebody has to set, which is what `FieldNeed`'s `expected` means and
 * what the badge this page's verdict is now shared with exists to warn about.
 * Folding it into 선택 would have moved the surface's two voices one notch down
 * rather than collapsing them.
 *
 * A table and not a conditional, so adding a fourth value to `FieldNeed` fails
 * tsc here instead of rendering as 선택.
 */
const NEED_SAID: Readonly<Record<FieldNeed, DictKey>> = {
  required: "betaStepTypeRequired",
  expected: "betaStepTypeExpected",
  optional: "betaStepTypeOptional",
};

export default async function BetaStepTypePage({ params }: { params: Promise<{ type: string }> }) {
  // Parsed before the session is read, so somebody who followed a link here
  // while signed out comes back to the step they asked for rather than to the
  // index. A URL that names no step type is a 404 either way, and the eleven
  // names are in the shipped code, so answering it before the guard says
  // nothing a reader could not already see.
  const parsed = stepTypeSchema.safeParse((await params).type);
  if (!parsed.success) notFound();
  const stepType = parsed.data;
  const me = await requireActive(`/steps/${stepType}`);

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const spec = STEP_REGISTRY[stepType];
  /**
   * The long document, for the seven types that have one, read off disk at
   * request time. `null` for the other four, and also for one of the seven
   * whose markdown nobody has placed on this box: the documents are
   * gitignored, so a fresh clone has none of them and this page is the
   * registry's own paragraph without the long prose under it.
   */
  const description = isDescribedStepType(stepType) ? stepDescriptionOf(stepType, lang) : null;
  /**
   * Every catalog this step draws on, however many times it names one.
   *
   * `allCatalogsOf` rather than `catalogsOf`, because a step names some
   * catalogs once per stage rather than once per step and the picker loops only
   * the second kind. This page is a reference: a reader asking what a metal
   * deposition is made of has to be told about the metal catalog, and with the
   * narrow reader the page would list only the liftoff solvent and the
   * recipe.
   */
  const catalogs = allCatalogsOf(stepType);
  const offered = offeredOptions(me);
  /**
   * What an option this page's own entries name is called, which on an etch
   * recipe is the resist each selectivity was measured against.
   *
   * Passed rather than left out, and the omission is what F12 was: without it
   * this page printed `선택비 ? 1.5` while /admin/catalog printed
   * `레지스트별 선택비 <resist> 1.5` off the same row, because the namer it was
   * missing used to have a default that answered `?`. Every catalog whose
   * stages name a material by id read that way here, not only etch.
   */
  const nameChoice = nameCatalogChoice(Object.values(offered).flat(), lang, t);
  /** What the manager wrote on one entry, with the no-curve sentence after it. The catalog page builds the same line. */
  const factsOf = (option: CatalogOption) =>
    [
      describeDetails(option.catalogKey, option.details, t, nameChoice),
      needsSpinCurveNotice(option) ? t("betaCatalogNoSpinCurve") : null,
    ]
      .filter((fact) => fact !== null && fact !== "")
      .join(FACT_SEPARATOR);

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      {/* 상단의 "공정 정보"를 누르면 공정 정보 페이지로 돌아가는데, "← 공정 정보" 로
          확실하게 뒤로 돌아가는 버튼이라는 느낌을 주면 좋을 듯. The chevron is the whole of
          that feeling and it says nothing out loud, so the name says it
          instead: this link and the bar's own 공정 정보 go to the same page,
          and without the label they would be two controls with one name and no
          way to tell which one steps back. */}
      <Link className="text-link text-link-back" href="/steps" aria-label={t("betaStepTypeBackAria")}>
        <ChevronLeftIcon />
        {t("betaStepTypeBack")}
      </Link>

      <h1 className="display-md">{t(spec.label)}</h1>
      <p className="body">{t(spec.about)}</p>

      {/* The owner's own long description of this process, for the types they
          have written and reviewed. `step-description-markup.ts` holds which
          those are, and no count belongs here: this said seven and four through
          three publishes after that stopped being true.

          It is drawn under the registry's one-paragraph answer rather than in
          place of it: `about` is the surface's own summary and the only part an
          English reader can read, while the document is Korean and runs to a
          hundred lines. The CMP pair shows why both: the summary is where the
          page says Ra is what decides a bond, and the document only asks for
          the number.

          `findAdminContact` is read here and inside the branch, so a page for a
          type with no document issues no query. What it answers
          fills the `{{adminName}}` and `{{adminEmail}}` spans in the NNFC
          procedure; lib/beta/accounts.ts says why those are spans rather than
          words in the markdown. */}
      {description === null ? null : (
        <StepDescription description={description} lang={lang} admin={findAdminContact(getDb())} />
      )}

      <h2 className="tagline">{t("betaStepsChoicesHeading")}</h2>
      {catalogs.length === 0 ? (
        <p className="meta">{t("betaStepsNoCatalog")}</p>
      ) : (
        <div className={RECORD_LIST}>
          {catalogs.map((catalogKey) => {
            // Ordered by the name this reader sees, which SQL cannot do: the
            // query sorts on the primary label, so an English reader would
            // otherwise get their options in Korean collation order and read
            // them as unsorted.
            const options = [...offered[catalogKey]].sort((left, right) =>
              labelFor(left, lang).localeCompare(labelFor(right, lang), lang),
            );
            return (
              <div className={RECORD} key={catalogKey}>
                <p className={RECORD_NAME}>{t(catalogLabelFor(stepType, catalogKey))}</p>
                {options.length === 0 ? <p className="meta">{t("betaStepsChoicesEmpty")}</p> : null}
                <div className={RECORD_LIST}>
                  {options.map((option) => (
                    <div className={NESTED_RECORD} key={option.id}>
                      <p className={RECORD_NAME}>{labelFor(option, lang)}</p>
                      {/* What the process manager wrote down about this entry,
                          which on an etch recipe is what it etches, how fast
                          and how selectively, and is the whole reason a
                          designer can pick one without naming a gas. The one
                          sentence after it is for a resist nobody measured: a
                          curve is the only fact here that can be absent and
                          worth saying so, and an empty chart would say it
                          worse. */}
                      {factsOf(option) === "" ? null : (
                        <p className={`${RECORD_FACTS} meta`}>{factsOf(option)}</p>
                      )}
                      {option.imageFileId === null ? null : (
                        <CatalogFigure caption={`${labelFor(option, lang)} · ${t("betaCatalogSpinCurvePhoto")}`}>
                          <CatalogImage
                            fileId={option.imageFileId}
                            alt={`${labelFor(option, lang)} ${t("betaCatalogFieldSpinCurveImage")}`}
                          />
                        </CatalogFigure>
                      )}
                      {option.spinCurve === null ? null : (
                        <CatalogFigure caption={`${labelFor(option, lang)} · ${t("betaCatalogSpinCurveDrawn")}`}>
                          <SpinCurveChart points={option.spinCurve} lang={lang} />
                        </CatalogFigure>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="tagline">{t("betaStepTypeRecordsHeading")}</h2>
      <p className="meta">{t("betaStepTypeRecordsIntro")}</p>
      <div className={RECORD_LIST}>
        {/* The field's own `need` and no longer `requiredParamsOf`, which is
            what gave this surface two voices about one question. That function
            read each parameter's schema, so this page called an etch's mask
            type optional while the owner's own sentence makes it the first
            thing a designer answers, and the editing form read none of it at
            all. `FieldNeed` is now the one place the verdict is written, and
            lib/beta/step-debt.ts is the other reader of it.

            THE JUDGE ITSELF IS NOT CALLED HERE AND THAT IS NOT AN OVERSIGHT.
            It answers what one step still owes, read against that step's own
            answers, and this page describes a kind of step rather than one: a
            hardmask thickness is required of an etch that uses a hardmask, and
            a judge handed an empty step would be told by the gate that the
            etch in front of it uses a resist and report that box as optional.
            A reference page wants the declaration and an editing surface wants
            it applied. */}
        {fieldsOf(stepType).map((field) => (
          <div className={RECORD} key={field.key}>
            <p className={RECORD_NAME}>{t(field.label)}</p>
            {/* Two clauses on the four boxes that carry both facts, which is
                what closes F2. That row's remaining defect was this page
                publishing 빔 전류 as 필수 입력 when a commissioned chip's
                e-beam runs at its slot's current and the box is shut: 의뢰
                공정인 경우엔 어차피 슬롯에 의해 결정되고 수정이 불가능하니까.
                Dropping 필수 instead would be false the other way, because
                내가 직접공정을 하면 내가 빔 전류를 결정할 수 있으니까, and
                `StepBox.shuttable` exists as a member of its own precisely
                because one box holds both answers. Joined with the separator
                this surface already joins facts with. */}
            <p className={`${RECORD_FACTS} meta`}>
              {factRun(
                [
                  t(NEED_SAID[field.need]),
                  field.shuttable === true ? t("betaStepTypeShuttable") : null,
                ].filter((said) => said !== null),
              )}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
