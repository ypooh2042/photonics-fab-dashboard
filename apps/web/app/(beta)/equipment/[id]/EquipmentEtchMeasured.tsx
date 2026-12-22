import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { Choice } from "@/lib/beta/choice";
import { fitExclusionOf, isInFit, type EtchFitGroup, type FitExclusion } from "@/lib/beta/etch-fit";
import type { EtchedFilm, EtchMeasurement } from "@/lib/beta/etch-measurement";
import type { MeasuredEtchRecord } from "@/lib/beta/etch-records";
import { etchRateOf, selectivityFor } from "@/lib/beta/etch-prediction";
import { factRun } from "@/lib/beta/fact-run";
import { labelFor, type CatalogOption, type CatalogOptionId } from "@/lib/beta/step-registry";
import EtchFitGraph from "./EtchFitGraph";

/**
 * An etcher's 식각 실측: every measured etch run on it, grouped by recipe and
 * the film it went into, with the lab's fit above each group's table, in figures
 * and as a graph.
 *
 * The owner: 이 데이터를 공정 장비에서 조회할 수 있음. So the conditions each run
 * had sit in its row (chip size, substrate, mask, film, time) beside the two
 * step heights and what they derive, and the fit line names its n and the
 * recipe's own figure so a reader can see how far the lab's runs are from it.
 *
 * Every record stays in the table. A full etch shows its bounds with ≥ and the
 * owner's own words, a record whose mask cleared and one with no rate say so in
 * 비고, and none of the three feeds the fit unless a person puts it in on the
 * graph (etch-fit.ts says why). 비고 says where a person took a record out, and
 * where one put in a record that would have stayed out.
 *
 * A TABLE THAT SCROLLS INSIDE ITS OWN COLUMN, which is `.step-desc-scroll`'s
 * job: thirteen columns do not fit a phone, and a stacked record per run would
 * cost the one thing a table gives here, reading a column of rates down.
 */

const EXCLUSION_LABELS: Readonly<Record<FitExclusion, DictKey>> = {
  fullEtch: "betaFlowEtchMeasuredFullEtch",
  maskCleared: "betaEquipmentEtchMaskCleared",
  notComputable: "betaEquipmentEtchNoResult",
};

const COLUMNS: readonly DictKey[] = [
  "betaEquipmentEtchDate",
  "betaEquipmentEtchFlow",
  "betaEquipmentEtchChipSize",
  "betaEquipmentEtchSubstrate",
  "betaEquipmentEtchMask",
  "betaEquipmentEtchFilm",
  "betaEquipmentEtchTime",
  "betaEquipmentEtchBefore",
  "betaEquipmentEtchAfter",
  "betaEquipmentEtchRate",
  "betaEquipmentEtchMaskRate",
  "betaEquipmentEtchSelectivity",
  "betaEquipmentEtchNoteColumn",
];

function rate(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function ratio(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function figure(value: number | null): string {
  return value === null ? "" : String(value);
}

/** 비고: why a record is out by itself, then what a person decided about it. */
function remarksOf(record: MeasuredEtchRecord): readonly DictKey[] {
  const exclusion = fitExclusionOf(record.measurement);
  return [
    ...(exclusion === null ? [] : [EXCLUSION_LABELS[exclusion]]),
    ...(record.fitChoice === false ? ["betaEquipmentEtchTakenOut" as const] : []),
    ...(exclusion !== null && isInFit(record) ? ["betaEquipmentEtchPutIn" as const] : []),
  ];
}

/** The three derived cells: film rate, mask rate, selectivity, with ≥ on a full etch's bounds. */
function derivedCells(measurement: EtchMeasurement): readonly [string, string, string] {
  const { derivation } = measurement;
  if (derivation.kind === "notComputable") return ["", "", ""];
  const maskRate = derivation.mask.kind === "eroded" ? rate(derivation.mask.rateNmPerMin) : "";
  if (derivation.kind === "throughEtch") {
    return [
      `≥ ${rate(derivation.filmRateAtLeastNmPerMin)}`,
      maskRate,
      derivation.mask.kind === "eroded" ? `≥ ${ratio(derivation.mask.selectivityAtLeast)}` : "",
    ];
  }
  return [
    rate(derivation.filmRateNmPerMin),
    maskRate,
    derivation.mask.kind === "eroded" ? ratio(derivation.mask.selectivity) : "",
  ];
}

export default function EquipmentEtchMeasured({
  groups,
  options,
  editable,
  lang,
}: {
  groups: readonly EtchFitGroup<MeasuredEtchRecord>[];
  /** Every catalog row the records name, retired ones included. */
  options: ReadonlyMap<CatalogOptionId, CatalogOption>;
  /** Whether the reader may decide what each fit uses. */
  editable: boolean;
  lang: Lang;
}) {
  if (groups.length === 0) return null;
  const t = (key: DictKey) => translate(key, lang);
  const optionOf = (choice: Choice | null) =>
    choice?.kind === "listed" ? options.get(choice.optionId as CatalogOptionId) : undefined;
  const nameOf = (choice: Choice | null): string => {
    if (choice === null) return "";
    if (choice.kind === "typed") return choice.text;
    const option = optionOf(choice);
    return option === undefined ? "" : labelFor(option, lang);
  };
  const filmName = (film: EtchedFilm | null): string => {
    if (film === null) return t("betaEquipmentEtchUnknownFilm");
    if (film.kind === "film") return nameOf(film.film);
    const top = t("betaEquipmentEtchSubstrateTop").replace("{name}", nameOf(film.substrate));
    return film.material === null ? top : `${top} (${film.material})`;
  };

  return (
    <div className="equipment-section equipment-etch">
      <h2 className="body-strong">{t("betaEquipmentEtchMeasured")}</h2>
      <p className="meta">{t("betaEquipmentEtchMeasuredNote")}</p>
      {groups.map((group) => {
        const recipe = optionOf(group.recipe)?.details;
        const recipeRate = recipe === undefined ? null : etchRateOf(recipe);
        const recipeValue = (value: string | null) =>
          value === null ? "" : `${t("betaEquipmentEtchRecipeValue")} ${value}`;
        const fitted = group.rate;
        const delayS = Math.round(fitted?.deadTimeS ?? 0);
        const lineText =
          fitted === null
            ? []
            : [
                `${rate(fitted.rateNmPerMin)} nm/min`,
                ...(delayS > 0 ? [t("betaEtchDeadTime").replace("{s}", String(delayS))] : []),
              ];
        const fitFacts =
          fitted === null
            ? [t("betaEquipmentEtchFit"), t("betaEquipmentEtchFitNone")]
            : [`${t("betaEquipmentEtchFit")} ${lineText.join(", ")} (n=${fitted.n})`];
        const key = `${nameOf(group.recipe)}|${filmName(group.film)}|${group.records[0]?.stepId ?? 0}`;
        return (
          <section className="equipment-etch-group" key={key}>
            <h3 className="caption-strong">
              {factRun([group.recipe === null ? t("betaEquipmentEtchNoRecipe") : nameOf(group.recipe), filmName(group.film)])}
            </h3>
            <p className="step-sum equipment-etch-fit">
              {factRun([...fitFacts, recipeValue(recipeRate === null ? null : rate(recipeRate))])}
            </p>
            {group.selectivities.map((selectivity) => {
              const stated = recipe === undefined ? null : selectivityFor(recipe, selectivity.mask);
              return (
                <p className="step-sum equipment-etch-fit" key={nameOf(selectivity.mask)}>
                  {factRun([
                    `${t("betaEquipmentEtchSelectivityFit").replace("{mask}", nameOf(selectivity.mask))} ${t("betaEquipmentEtchFit")} ${ratio(selectivity.ratio)} (n=${selectivity.n})`,
                    recipeValue(stated === null ? null : ratio(stated)),
                  ])}
                </p>
              );
            })}
            <EtchFitGraph
              group={group}
              lineText={lineText}
              fitText={factRun(fitFacts)}
              editable={editable}
              lang={lang}
            />
            <div className="step-desc-scroll">
              <table className="step-desc-table equipment-etch-table">
                <thead>
                  <tr>
                    {COLUMNS.map((column) => (
                      <th scope="col" key={column}>
                        {t(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.records.map((record) => {
                    const { context, readings } = record.measurement;
                    const size = context.chipSizeMm;
                    return (
                      <tr key={record.stepId}>
                        <td className="equipment-when">{record.day ?? ""}</td>
                        <td>{record.chipName}</td>
                        <td>{size === null ? "" : `${size.width} × ${size.height}`}</td>
                        <td>{nameOf(context.substrate)}</td>
                        <td>{nameOf(context.mask.material)}</td>
                        <td>{filmName(context.etchedFilm)}</td>
                        <td>{figure(readings.durationS)}</td>
                        <td>{figure(readings.beforeStripNm)}</td>
                        <td>{figure(readings.afterStripNm)}</td>
                        {derivedCells(record.measurement).map((cell, index) => (
                          <td key={index}>{cell}</td>
                        ))}
                        <td>{factRun(remarksOf(record).map(t))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
