import { describe, expect, it } from "vitest";
import { FACT_SEPARATOR } from "./fact-run";
import {
  CATALOG_DETAIL_FIELDS,
  CVD_THICKNESS_KEY,
  DETAILED_CATALOG_KEYS,
  describeDetails,
  detailFieldsOf,
  detailsWriteSchema,
  fixedThicknessForStep,
  fixedThicknessOf,
  gasFlowsIncomplete,
  gasFlowsOf,
  hardBakeStandardOf,
  hardMasksForStep,
  lithoDoseDefaultOf,
  maskMaterialsOf,
  needsHardBakeNotice,
  readStoredDetails,
  recipeSeedOf,
  recipeStagesForStep,
  recipeVariantForStep,
  recipeStagesIncomplete,
  recipeStagesOf,
  resistSelectivitiesOf,
  resistsForExposure,
  resistsForStep,
  selectivityProblemOf,
  nameCatalogChoice,
  needsResistClassNotice,
  needsResistExposureNotice,
  optionNoteOf,
  unofferedChoiceIds,
  unofferedStageIds,
  ETCH_FIXED_CONDITION_KEYS,
} from "./catalog-details";
import {
  CATALOG_KEYS,
  DEHYDRATION_KEYS,
  EXPOSURE_DOSE_KEY,
  LITHO_DEVELOP_KEY,
  PEB_KEYS,
  PHOTO_DOSE_KEY,
  RECIPE_STAGES_KEY,
  RF_ASHING_KEYS,
  STEP_REGISTRY,
  STEP_TYPES,
  stageMaterialsOf,
  stepTypeOfRecipe,
  type CatalogDetails,
  type CatalogKey,
  type StepType,
} from "./step-registry";
import { listedChoice, typedChoice } from "./choice";
import { offersParam, type ChoiceNamer } from "./flow-fields";
import { SI_DIMENSION_KEY, SI_DIMENSION_VALUES } from "./units";
import { dictionary, type DictKey } from "@/lib/i18n";

/**
 * The namer every call below passes, because there is no default any more.
 *
 * It answers `#41` for a listed choice nobody resolved, which is the point: the
 * default this replaced answered `?`, and a `?` on a line of figures reads as a
 * number somebody left blank rather than as a name the caller never supplied.
 * F12 was one page omitting that argument and nothing noticing for a year. Most
 * bags below name no option at all, so this is never called for them; the few
 * that do and care what a name looks like pass their own.
 */
const unresolved: ChoiceNamer = (choice) =>
  choice.kind === "typed" ? choice.text : `#${choice.optionId}`;

/**
 * The field table and the two schemas are three statements of one list, and the
 * compiler can see only part of that. `satisfies` fails a catalog with no entry
 * and a key no catalog has; what it cannot see is a field in the table that no
 * schema accepts, or a schema key with no box for it, because a short list is
 * still a list.
 */

function writeKeysOf(catalogKey: CatalogKey): string[] {
  const { shape } = detailsWriteSchema(catalogKey) as unknown as {
    readonly shape: Readonly<Record<string, unknown>>;
  };
  return Object.keys(shape).sort();
}

function fieldKeysOf(catalogKey: CatalogKey): string[] {
  return detailFieldsOf(catalogKey)
    .map((field) => field.key)
    .sort();
}

/** The translator a page would pass, printing the dictionary key so a label swap is visible in the assertion. */
const t = (key: string) => key;

describe("the field table and the write schema", () => {
  it("name the same fields for every catalog", () => {
    for (const catalogKey of CATALOG_KEYS) {
      expect(fieldKeysOf(catalogKey), catalogKey).toEqual(writeKeysOf(catalogKey));
    }
  });

  it("gives every field its own label, so no two boxes read the same", () => {
    for (const catalogKey of CATALOG_KEYS) {
      const labels = detailFieldsOf(catalogKey).map((field) => field.label);
      expect(new Set(labels).size, catalogKey).toBe(labels.length);
    }
  });

  /**
   * The list is a string key into a details bag, so tsc cannot say that every
   * key in it is a field the etch recipe has. The reading on the etch step is
   * driven off this list, and a key that named no field would be a condition
   * the pane silently never shows.
   */
  it("names only fields the etch recipe actually carries as conditions it fixes", () => {
    const fields = detailFieldsOf("etch_chemistry").map((field) => field.key);
    for (const key of ETCH_FIXED_CONDITION_KEYS) {
      expect(fields, key).toContain(key);
    }
  });

  it("leaves the catalogs whose entries are a name and nothing else empty", () => {
    expect([...DETAILED_CATALOG_KEYS].sort()).toEqual([
      "cleaning_recipe",
      "coating_recipe",
      "deposition_recipe",
      "ebeam_recipe",
      "etch_chemistry",
      "film",
      "photo_recipe",
      "polish_recipe",
      "resist",
      "substrate",
      // A unit's symbol is its name, and what it is a unit of plus its
      // arithmetic is three fields, which is the whole of why it is a catalog
      // kind rather than a table.
      "unit",
    ]);
    expect(CATALOG_DETAIL_FIELDS.cleaning_chemistry).toEqual([]);
    expect(CATALOG_DETAIL_FIELDS.developer).toEqual([]);
    expect(CATALOG_DETAIL_FIELDS.metal).toEqual([]);
    expect(CATALOG_DETAIL_FIELDS.slurry).toEqual([]);
    // 패드는 거칠기 기준으로 분류됨. (ex: 10um pad, 100um pad 등). The grain is
    // the entry's name, so a roughness field here would be the same figure
    // stored twice.
    expect(CATALOG_DETAIL_FIELDS.polish_pad).toEqual([]);
  });
});

describe("what the write schema accepts", () => {
  it("takes a partly filled entry, because a name goes on the list before the lab measures it", () => {
    expect(detailsWriteSchema("substrate").safeParse({}).success).toBe(true);
    expect(detailsWriteSchema("substrate").safeParse({ subMaterial: "Si" }).success).toBe(true);
  });

  it("refuses a field this catalog does not have", () => {
    expect(detailsWriteSchema("substrate").safeParse({ selectivity: 2 }).success).toBe(false);
    expect(detailsWriteSchema("cleaning_chemistry").safeParse({ subMaterial: "Si" }).success).toBe(false);
  });

  it("refuses a value outside the bounds that catch a mistyped order of magnitude", () => {
    expect(detailsWriteSchema("film").safeParse({ fixedThicknessNm: 0 }).success).toBe(false);
    expect(detailsWriteSchema("film").safeParse({ fixedThicknessNm: 1e9 }).success).toBe(false);
    expect(detailsWriteSchema("etch_chemistry").safeParse({ rfPowerW: -1 }).success).toBe(false);
    expect(detailsWriteSchema("etch_chemistry").safeParse({ rfPowerW: 0 }).success).toBe(true);
  });

  it("trims a name the manager typed with a stray space", () => {
    expect(detailsWriteSchema("substrate").parse({ subMaterial: "  Si  " })).toEqual({ subMaterial: "Si" });
  });

  /**
   * ONE SPELLING PER DIMENSION, WHICH IS THE POINT OF THE ENUM. `kg·m²/s³`,
   * `m^2 kg s^-3` and `W` all name a watt's dimension, and two units are
   * comparable only when their stored strings are equal, so a second spelling
   * reaching the column is a comparison that silently answers no. The select
   * offers these fifteen and the route refuses everything else.
   */
  it("takes every dimension the units tab offers and refuses any other spelling of one", () => {
    for (const canonical of SI_DIMENSION_VALUES) {
      expect(
        detailsWriteSchema("unit").safeParse({ [SI_DIMENSION_KEY]: canonical }).success,
        canonical,
      ).toBe(true);
    }
    for (const wrong of ["kg·m²/s³", "m^2 kg s^-3", "W", "pressure", "m", ""]) {
      expect(
        detailsWriteSchema("unit").safeParse({ [SI_DIMENSION_KEY]: wrong }).success,
        wrong,
      ).toBe(false);
    }
  });
});

/**
 * The read side has the opposite job. A row on disk is history, so it carries
 * no bounds and drops what it does not know rather than throwing a page away.
 */
describe("what a stored row reads back as", () => {
  it("keeps a value a narrower bound would now refuse", () => {
    expect(readStoredDetails("film", { fixedThicknessNm: 1e9 })).toEqual({ fixedThicknessNm: 1e9 });
  });

  it("drops a key this version does not know, rather than failing the page", () => {
    expect(readStoredDetails("film", { fixedThicknessNm: 300, somethingLater: 7 })).toEqual({
      fixedThicknessNm: 300,
    });
  });

  it("reads an entry in a catalog with no fields as empty", () => {
    expect(readStoredDetails("resist", { anything: 1 })).toEqual({});
  });

  it("answers empty for a value that is not an object at all", () => {
    expect(readStoredDetails("substrate", null)).toEqual({});
    expect(readStoredDetails("substrate", "{}")).toEqual({});
  });

  /**
   * A dimension this version does not offer is dropped and the rest of the row
   * survives, which is why the stored side is a string and not the write side's
   * enum: a sixteenth quantity added later must not turn every page that reads a
   * unit into a throw with no migration having run.
   */
  it("keeps a dimension the units tab offers and drops one it does not", () => {
    expect(readStoredDetails("unit", { [SI_DIMENSION_KEY]: "kg1 m-1 s-2", siFactor: 133 })).toEqual({
      [SI_DIMENSION_KEY]: "kg1 m-1 s-2",
      siFactor: 133,
    });
    expect(readStoredDetails("unit", { [SI_DIMENSION_KEY]: "cd2 mol-7", siFactor: 133 })).toEqual({
      siFactor: 133,
    });
  });
});

describe("the thickness a film fixes", () => {
  it("is the number the manager wrote, which is what makes the CVD box read-only", () => {
    expect(fixedThicknessOf({ catalogKey: "film", details: { fixedThicknessNm: 300 } })).toBe(300);
  });

  it("is null for a film nobody fixed, which is what makes the box a box", () => {
    expect(fixedThicknessOf({ catalogKey: "film", details: {} })).toBeNull();
  });

  it("is null for anything that is not a film, so no other catalog can lock a form", () => {
    expect(fixedThicknessOf({ catalogKey: "resist", details: { fixedThicknessNm: 300 } })).toBeNull();
  });

  it("is null for a stored value that is not a usable thickness", () => {
    expect(fixedThicknessOf({ details: { fixedThicknessNm: 0 } })).toBeNull();
    expect(fixedThicknessOf({ details: { fixedThicknessNm: "300" } })).toBeNull();
  });
});

describe("the line a row shows", () => {
  it("names each value, because a row of bare numbers is facts with no names", () => {
    expect(
      describeDetails("substrate", { subMaterial: "Si", subThicknessUm: 525 }, t as never, unresolved),
    ).toBe(`betaCatalogFieldSubMaterial Si${FACT_SEPARATOR}betaCatalogFieldSubThicknessUm 525`);
  });

  it("keeps the table's order whatever order the row was written in", () => {
    expect(
      describeDetails("substrate", { topMaterial: "SiN", subMaterial: "Si" }, t as never, unresolved),
    ).toBe(
      `betaCatalogFieldSubMaterial Si${FACT_SEPARATOR}betaCatalogFieldTopMaterial SiN`,
    );
  });

  it("is empty for an entry nobody filled in, so the row shows no line at all", () => {
    expect(describeDetails("substrate", {}, t as never, unresolved)).toBe("");
    expect(describeDetails("resist", {}, t as never, unresolved)).toBe("");
  });

  /**
   * A unit's row carries the exponents and not only the quantity's name.
   *
   * The name alone asks a reader to trust that they and the field table agree
   * about what 전력 means, and the owner named the exponents as the thing he
   * wanted on screen: SI base unit으로 표시했을 때 단위가 어떻게 되는지. 예를
   * 들어서 W라고 하면 kg*m^2/s^3 이잖음. The select cannot carry them, because a
   * pick renders at the `code` measure and the widest bracketed option overran
   * it by 25px in Korean, so this is the surface that does and the assertion is
   * what keeps `longForm` wired to it.
   */
  it("spells a unit's SI dimension out beside the quantity it names", () => {
    expect(describeDetails("unit", { siDimension: "kg1 m2 s-3" }, t as never, unresolved)).toBe(
      "betaCatalogFieldSiDimension betaSiDimensionPower (kg·m²·s⁻³)",
    );
  });

  /** The dimensionless one has no symbol to put an exponent on, and passes through as itself. */
  it("writes the dimensionless quantity as 1", () => {
    expect(describeDetails("unit", { siDimension: "1" }, t as never, unresolved)).toBe(
      "betaCatalogFieldSiDimension betaSiDimensionNone (1)",
    );
  });

  /**
   * The one assertion here against the real dictionary rather than against the
   * identity `t` above, because the thing being pinned is what the parentheses
   * in a label do on the line. Every other test in this file reads a key name,
   * which carries no unit at all and so cannot see this.
   *
   * D18 measured the old spelling on this very row: `식각률 (nm/min) 60`, eight
   * facts deep, with every unit in front of the number it belonged to.
   */
  /**
   * D242, on the two rows it was filed about.
   *
   * The whole row rather than the factor alone, because the defect was what the
   * column looked like and not what a function returned: 같은 양의 두 행이 서로
   * 다른 표기로 찍혀서 그 둘의 관계가 안 읽힌다. These two assertions are the
   * pair side by side, and the thousand between them is three steps of exponent
   * under one significand. units.test.ts holds the form and why it is the form;
   * this holds the line.
   */
  it("prints two units of one quantity so the factor between them is readable", () => {
    expect(
      describeDetails(
        "unit",
        { siDimension: "m3 s-1", siFactor: 1.6666666666666667e-5 },
        t as never,
        unresolved,
      ),
    ).toBe(
      `betaCatalogFieldSiDimension betaSiDimensionVolumeFlow (m³·s⁻¹)${FACT_SEPARATOR}betaCatalogFieldSiFactor 1.666667×10⁻⁵`,
    );
    expect(
      describeDetails(
        "unit",
        { siDimension: "m3 s-1", siFactor: 1.6666666666666667e-8 },
        t as never,
        unresolved,
      ),
    ).toBe(
      `betaCatalogFieldSiDimension betaSiDimensionVolumeFlow (m³·s⁻¹)${FACT_SEPARATOR}betaCatalogFieldSiFactor 1.666667×10⁻⁸`,
    );
  });

  /**
   * The notation is the factor's own and reaches no other figure on this
   * surface, which is what keying the arm by field rather than by kind buys and
   * is what a later reader is most likely to undo. A substrate thickness is a
   * measurement in a named unit and 525 is how the lab writes it.
   */
  it("leaves every other number on the surface as a person writes it", () => {
    expect(describeDetails("substrate", { subThicknessUm: 525 }, t as never, unresolved)).toBe(
      "betaCatalogFieldSubThicknessUm 525",
    );
    expect(describeDetails("unit", { siFactor: 1, siOffset: 273.15 }, t as never, unresolved)).toBe(
      `betaCatalogFieldSiFactor 1${FACT_SEPARATOR}betaCatalogFieldSiOffset 273.15`,
    );
  });

  it("puts each unit behind its own figure, the way a measurement is written", () => {
    const real = (key: DictKey) => dictionary[key].ko;
    expect(
      describeDetails(
        "etch_chemistry",
        { etches: "SiN", etchRateNmPerMin: 60, rfPowerW: 50, icpPowerW: 600, pressureMtorr: 5 },
        real,
        unresolved,
      ),
    ).toBe(
      // U+00A0 between each figure and its unit, so no line break lands there. D177.
      `식각\u00a0대상 SiN${FACT_SEPARATOR}식각률 60\u00a0nm/min${FACT_SEPARATOR}RF\u00a0파워 50\u00a0W${FACT_SEPARATOR}ICP\u00a0파워 600\u00a0W${FACT_SEPARATOR}압력 5\u00a0mTorr`,
    );
  });
});

describe("an etch recipe's gases", () => {
  it("reads a stored list, keeping a flow nobody measured absent rather than zero", () => {
    expect(gasFlowsOf([{ gas: "CF4", flowSccm: 40 }, { gas: "O2" }])).toEqual([
      { gas: "CF4", flowSccm: 40 },
      { gas: "O2", flowSccm: undefined },
    ]);
  });

  it("reads anything it cannot use as no gases rather than throwing over a row", () => {
    expect(gasFlowsOf(undefined)).toEqual([]);
    expect(gasFlowsOf("CF4")).toEqual([]);
    expect(gasFlowsOf([null, { gas: 7, flowSccm: "40" }])).toEqual([
      { gas: "", flowSccm: undefined },
      { gas: "", flowSccm: undefined },
    ]);
  });

  it("calls a row with no gas named incomplete, which is the one thing the server refuses", () => {
    expect(gasFlowsIncomplete([{ gas: "CF4" }])).toBe(false);
    expect(gasFlowsIncomplete([{ gas: "CF4" }, { gas: "  " }])).toBe(true);
    expect(gasFlowsIncomplete([])).toBe(false);
  });

  it("prints the gases joined by a plus, because they flow together rather than in order", () => {
    expect(
      describeDetails(
        "etch_chemistry",
        { etches: "SiN", gases: [{ gas: "CF4", flowSccm: 40 }, { gas: "O2" }] },
        t as never,
        unresolved,
      ),
    ).toBe(`betaCatalogFieldEtches SiN${FACT_SEPARATOR}betaCatalogFieldEtchGases CF4 40 + O2 betaCatalogSccm`);
  });

  /**
   * The unit is on the line and not in the label, so a list whose flows nobody
   * has measured must not trail one. The label names the list and only the
   * numbers are sccm.
   */
  it("leaves the unit off when no flow has been measured", () => {
    expect(describeDetails("etch_chemistry", { gases: [{ gas: "CF4" }] }, t as never, unresolved)).toBe(
      "betaCatalogFieldEtchGases CF4",
    );
  });

  it("prints no label at all for an empty list, rather than a name with nothing after it", () => {
    expect(describeDetails("etch_chemistry", { gases: [] }, t as never, unresolved)).toBe("");
  });

  it("takes up to eight gases and refuses a ninth, which is why the add button stops at eight", () => {
    const gases = (count: number) => ({ gases: Array.from({ length: count }, () => ({ gas: "Ar" })) });

    expect(detailsWriteSchema("etch_chemistry").safeParse(gases(8)).success).toBe(true);
    expect(detailsWriteSchema("etch_chemistry").safeParse(gases(9)).success).toBe(false);
  });

  it("refuses a gas with no name, because a gas is its name", () => {
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({ gases: [{ gas: " ", flowSccm: 40 }] }).success,
    ).toBe(false);
  });
});

/**
 * Selectivity per resist, which 0031 made of the scalar this recipe used to
 * carry. 선택비가 레지스트별로 다름.
 */
describe("an etch recipe's per-resist selectivities", () => {
  const listed = { kind: "listed", optionId: 1 } as const;

  it("reads a stored list, keeping a ratio nobody measured absent rather than zero", () => {
    expect(resistSelectivitiesOf([{ resist: listed, ratio: 0.5 }, { resist: listed }])).toEqual([
      { resist: listed, ratio: 0.5 },
      { resist: listed },
    ]);
  });

  it("reads anything it cannot use as no selectivities rather than throwing over a row", () => {
    expect(resistSelectivitiesOf(undefined)).toEqual([]);
    expect(resistSelectivitiesOf(0.6)).toEqual([]);
  });

  /**
   * A row whose resist cannot be read becomes a blank typed answer rather than
   * being dropped, which is what lets the + add a row before anybody has picked
   * a resist for it. metal_deposition.layers drops such a row and says why the
   * two differ: nothing re-renders a flow step's layers through its own reader
   * on every keystroke, and the pen renders this one.
   */
  it("reads an unreadable resist as a blank typed answer, so the pen can hold a fresh row", () => {
    expect(resistSelectivitiesOf([{}, { ratio: 2 }, { resist: null }, { resist: "ZEP520A" }])).toEqual([
      { resist: { kind: "typed", text: "" } },
      { resist: { kind: "typed", text: "" }, ratio: 2 },
      { resist: { kind: "typed", text: "" } },
      { resist: { kind: "typed", text: "" } },
    ]);
  });

  it("calls a row with no resist chosen unnamed, which is the one state the server refuses", () => {
    expect(selectivityProblemOf([{ resist: listed, ratio: 2 }])).toBeNull();
    expect(selectivityProblemOf([])).toBeNull();
    expect(selectivityProblemOf([{ resist: { kind: "typed", text: "  " } }])).toBe("unnamed");
  });

  /** Selectivity is a function of the resist, so two answers for one resist is not a function. spinCurveSchema refuses a repeated rpm for the same reason. */
  it("calls one resist on two rows repeated, folding case on a typed name", () => {
    expect(selectivityProblemOf([{ resist: listed, ratio: 2 }, { resist: listed, ratio: 3 }])).toBe(
      "repeated",
    );
    expect(
      selectivityProblemOf([
        { resist: { kind: "typed", text: "AZ5214" } },
        { resist: { kind: "typed", text: " az5214 " } },
      ]),
    ).toBe("repeated");
    expect(
      selectivityProblemOf([{ resist: listed, ratio: 2 }, { resist: { kind: "listed", optionId: 2 }, ratio: 3 }]),
    ).toBeNull();
  });

  it("refuses a repeated resist on the way in, so the mask check cannot read a replaced figure", () => {
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({
        selectivities: [{ resist: listed, ratio: 2 }, { resist: listed, ratio: 3 }],
      }).success,
    ).toBe(false);
  });

  it("refuses a row naming no resist, because a selectivity is a ratio against one", () => {
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({ selectivities: [{ ratio: 2 }] }).success,
    ).toBe(false);
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({
        selectivities: [{ resist: { kind: "typed", text: "" }, ratio: 2 }],
      }).success,
    ).toBe(false);
  });

  /** A ratio below 1 is a resist going faster than the film, which is this lab's own measured case rather than an edge. */
  it("accepts a ratio below one, and a row the manager has named and not measured", () => {
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({ selectivities: [{ resist: listed, ratio: 0.6 }] })
        .success,
    ).toBe(true);
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({ selectivities: [{ resist: listed }] }).success,
    ).toBe(true);
    expect(detailsWriteSchema("etch_chemistry").safeParse({ selectivities: [] }).success).toBe(true);
  });

  it("takes up to eight resists and refuses a ninth, which is why the add button stops at eight", () => {
    const rows = (count: number) => ({
      selectivities: Array.from({ length: count }, (_, at) => ({
        resist: { kind: "listed", optionId: at + 1 },
      })),
    });

    expect(detailsWriteSchema("etch_chemistry").safeParse(rows(8)).success).toBe(true);
    expect(detailsWriteSchema("etch_chemistry").safeParse(rows(9)).success).toBe(false);
  });

  it("prints each resist with its ratio, naming the resist through the caller's own namer", () => {
    expect(
      describeDetails(
        "etch_chemistry",
        { selectivities: [{ resist: listed, ratio: 0.6 }, { resist: { kind: "typed", text: "AZ5214" } }] },
        t as never,
        (choice) => (choice.kind === "typed" ? choice.text : `#${choice.optionId}`),
      ),
    ).toBe("betaCatalogFieldSelectivities #1 0.6 + AZ5214");
  });

  it("prints no label at all for an empty list, rather than a name with nothing after it", () => {
    expect(describeDetails("etch_chemistry", { selectivities: [] }, t as never, unresolved)).toBe("");
  });

  it("no longer takes the one gas and one flow the two boxes were", () => {
    expect(detailsWriteSchema("etch_chemistry").safeParse({ gas: "CF4" }).success).toBe(false);
    expect(detailsWriteSchema("etch_chemistry").safeParse({ flowSccm: 40 }).success).toBe(false);
  });
});

describe("what the CVD thickness box does", () => {
  const films = [
    { id: 1, details: { fixedThicknessNm: 300 } },
    { id: 2, details: {} },
  ];

  it("is fixed by the film the step names", () => {
    expect(fixedThicknessForStep("cvd", films, 1)).toBe(300);
  });

  it("is the designer's to type for a film nobody fixed", () => {
    expect(fixedThicknessForStep("cvd", films, 2)).toBeNull();
  });

  it("is the designer's to type before a film is picked", () => {
    expect(fixedThicknessForStep("cvd", films, undefined)).toBeNull();
  });

  /**
   * A metal deposition records a thicknessNm too and names no film. A rule that
   * did not ask the step type would lock a box nothing had fixed.
   */
  it("locks nothing on a step type that is not a deposition from a film", () => {
    expect(fixedThicknessForStep("metal_deposition", films, 1)).toBeNull();
    expect(fixedThicknessForStep("etch", films, 1)).toBeNull();
  });

  it("locks nothing when the film it names is not on the list the page holds", () => {
    expect(fixedThicknessForStep("cvd", films, 99)).toBeNull();
  });

  it("names the parameter the lock writes, so the form and the save cannot disagree", () => {
    expect(CVD_THICKNESS_KEY).toBe("thicknessNm");
  });
});

/**
 * A cleaning solution after the figures came off it.
 *
 * 이제는 완전히 레시피를 분리를 했으니 굳이 세정 약품에 기본 온도, 기본 세정
 * 시간을 지정할 필요는 없어보임. 이거는 완전히 레시피 쪽에 위임하자. Three
 * things make that removal real rather than cosmetic, and they are the three
 * asserted here: no box draws the pair, the write route refuses it, and a row
 * that still holds it reads back as a bare name.
 */
describe("a cleaning solution, which is a name and nothing else", () => {
  it("draws no boxes, so no figure on a bottle is the manager's to type", () => {
    expect(detailFieldsOf("cleaning_chemistry")).toEqual([]);
  });

  it("takes a bare entry and refuses the pair it used to take", () => {
    expect(detailsWriteSchema("cleaning_chemistry").safeParse({}).success).toBe(true);
    expect(detailsWriteSchema("cleaning_chemistry").safeParse({ durationMin: 7 }).success).toBe(false);
    expect(detailsWriteSchema("cleaning_chemistry").safeParse({ temperatureC: 33 }).success).toBe(false);
  });

  /**
   * THE LIVE ROWS ARE WHY THIS IS A READ AND NOT A MIGRATION. Some of the lab's
   * bottles still carry the pair, and dropping it here is what makes it
   * unreadable: neither screen can show a figure the stored reader does not
   * return, so nothing has to rewrite a row to retire a field.
   * etch_chemistry's withdrawn conditions kept their spellings the same way.
   */
  it("reads a row that still holds the pair back as a bare name", () => {
    expect(readStoredDetails("cleaning_chemistry", { durationMin: 7, temperatureC: 33 })).toEqual({});
  });

  it("says nothing on the catalog row, because there is nothing left on it to say", () => {
    expect(
      describeDetails("cleaning_chemistry", { durationMin: 7, temperatureC: 33 }, t as never, unresolved),
    ).toBe("");
  });
});

/**
 * A recipe's published stages, which are the same shape the step stores and
 * the same card the designer edits.
 *
 * What is worth asserting is the three things the compiler cannot see: that the
 * two homes really are one schema, that a half-typed stage survives the reader
 * a form holds it in, and that a pick seeds what the manager published and
 * nothing else.
 */
describe("the stages a cleaning recipe publishes", () => {
  const solution = { kind: "listed" as const, optionId: 3 };
  const recipes = [
    {
      id: 1,
      details: {
        stages: [
          { cleaning_chemistry: solution, ratioText: "3:1", temperatureC: 90, durationMin: 10 },
          { cleaning_chemistry: { kind: "typed" as const, text: "DI 린스" }, durationMin: 3 },
        ],
      },
    },
    { id: 2, details: {} },
  ];

  it("takes a sequence whose stages name a solution and leave every figure optional", () => {
    expect(detailsWriteSchema("cleaning_recipe").safeParse(recipes[0].details).success).toBe(true);
    expect(
      detailsWriteSchema("cleaning_recipe").safeParse({ stages: [{ cleaning_chemistry: solution }] })
        .success,
    ).toBe(true);
  });

  /**
   * The one field a stage cannot do without, which is what makes a stage a
   * stage. The control refuses it in the browser and this is the schema behind
   * that refusal.
   */
  it("refuses a stage that names no solution", () => {
    expect(detailsWriteSchema("cleaning_recipe").safeParse({ stages: [{ durationMin: 10 }] }).success).toBe(
      false,
    );
  });

  it("refuses a ninth stage, which is the cap the add button stops offering at", () => {
    const stage = { cleaning_chemistry: solution };
    expect(
      detailsWriteSchema("cleaning_recipe").safeParse({ stages: Array.from({ length: 8 }, () => stage) })
        .success,
    ).toBe(true);
    expect(
      detailsWriteSchema("cleaning_recipe").safeParse({ stages: Array.from({ length: 9 }, () => stage) })
        .success,
    ).toBe(false);
  });

  it("refuses a field a stage does not have, so a key no box draws cannot be written", () => {
    expect(
      detailsWriteSchema("cleaning_recipe").safeParse({
        stages: [{ cleaning_chemistry: solution, sonicationW: 40 }],
      }).success,
    ).toBe(false);
  });

  it("reads a stored stage back and drops one whose solution it cannot read", () => {
    expect(readStoredDetails("cleaning_recipe", { stages: [{ durationMin: 10 }] })).toEqual({ stages: [] });
    expect(
      readStoredDetails("cleaning_recipe", {
        stages: [{ cleaning_chemistry: solution, durationMin: 1e6 }],
      }),
    ).toEqual({ stages: [{ cleaning_chemistry: solution, durationMin: 1e6 }] });
  });

  it("reads a half-typed stage as the bag a form holds, because that is the ordinary state of the card", () => {
    expect(recipeStagesOf([{}, { durationMin: 10 }])).toEqual([{}, { durationMin: 10 }]);
    expect(recipeStagesOf(undefined)).toEqual([]);
    expect(recipeStagesOf("stages")).toEqual([]);
  });

  it("calls a stage with no material incomplete, which is the sentence the card renders", () => {
    expect(recipeStagesIncomplete([{ cleaning_chemistry: solution }], ["cleaning_chemistry"])).toBe(false);
    expect(recipeStagesIncomplete([{}], ["cleaning_chemistry"])).toBe(true);
    // Two materials per stage is the polish case, and both have to be named.
    expect(recipeStagesIncomplete([{ slurry: solution }], ["slurry", "polish_pad"])).toBe(true);
  });

  it("seeds a step with what the recipe published, and with nothing from a recipe that published nothing", () => {
    expect(recipeStagesForStep("cleaning", recipes, 1)).toEqual(recipes[0].details.stages);
    expect(recipeStagesForStep("cleaning", recipes, 2)).toEqual([]);
    expect(recipeStagesForStep("cleaning", recipes, undefined)).toBeNull();
    expect(recipeStagesForStep("cleaning", recipes, 99)).toBeNull();
  });

  /**
   * A step type with no stage list has no field to write one into, so a rule
   * that did not ask could put a stage list on a step nothing draws it on.
   */
  it("seeds nothing on a step type that records no stages", () => {
    expect(recipeStagesForStep("cvd", recipes, 1)).toBeNull();
    expect(recipeStagesForStep("custom", recipes, 1)).toBeNull();
  });

  /**
   * The other thing a pick copies, which is the answer that decides what the
   * stages it just copied draw. 증착 레시피 단에서 증착 방식을 지정해야 함.
   *
   * Null for every case that seeds nothing, which is the same set the stages'
   * own null and empty cover between them, so a pick cannot half-apply.
   */
  it("seeds the method a deposition recipe publishes, with the key the step records it under", () => {
    const published = [
      { id: 1, details: { method: "sputter", stages: [{ metal: { kind: "typed", text: "Au" } }] } },
      { id: 2, details: { stages: [{ metal: { kind: "typed", text: "Au" } }] } },
      { id: 3, details: {} },
    ];
    expect(recipeVariantForStep("metal_deposition", published, 1)).toEqual({
      key: "method",
      value: "sputter",
    });
    // A recipe the manager has not answered yet copies nothing, so the step
    // keeps whatever it already said.
    expect(recipeVariantForStep("metal_deposition", published, 2)).toBeNull();
    expect(recipeVariantForStep("metal_deposition", published, 3)).toBeNull();
    expect(recipeVariantForStep("metal_deposition", published, undefined)).toBeNull();
    expect(recipeVariantForStep("metal_deposition", published, 99)).toBeNull();
    // A step type with no variant has no key to write one under.
    expect(recipeVariantForStep("cleaning", published, 1)).toBeNull();
  });

  /**
   * A recipe reads as the step it seeds, through that step's own walk, which is
   * what lets one line carry the method AND the figures that method's boxes
   * draw. Walking the catalog's fields one at a time would have handed the
   * stages over without the method beside them and printed a sequence of metals
   * with no figures at all.
   */
  it("reads a deposition recipe's method and the figures it decides as one line", () => {
    const details = {
      method: "sputter",
      stages: [
        { metal: { kind: "listed", optionId: 9 }, powerW: 150, pressureMtorr: 5 },
        { metal: { kind: "typed", text: "Au" }, powerW: 200 },
      ],
    };
    expect(
      describeDetails("deposition_recipe", details, t as never, (choice) =>
        choice.kind === "typed" ? choice.text : "Ti",
      ),
    ).toBe(
      `betaFlowFieldDepositionMethod betaFlowDepositionSputter${FACT_SEPARATOR}betaFlowFieldDepositionStages Ti 150 5 → Au 200`,
    );
    // The same stages with no method say the metals and nothing else, because
    // no box draws a figure until somebody says which machine ran it.
    expect(
      describeDetails("deposition_recipe", { stages: details.stages }, t as never, (choice) =>
        choice.kind === "typed" ? choice.text : "Ti",
      ),
    ).toBe("betaFlowFieldDepositionStages Ti → Au");
  });

  /**
   * The recipe row reads in the same words the step's own rail row does,
   * through the same walk, which is what keeps the manager's list and the
   * designer's step from describing one sequence two ways. The namer is the
   * caller's because resolving an id to a name is.
   */
  it("reads a published sequence as one line, with the caller naming each material", () => {
    expect(
      describeDetails("cleaning_recipe", recipes[0].details, t as never, (choice) =>
        choice.kind === "typed" ? choice.text : "피라냐",
      ),
    ).toBe("betaFlowFieldCleaningStages 피라냐 90 10 3:1 → DI 린스 3");
  });

  it("says nothing for a recipe nobody has typed the stages of", () => {
    expect(describeDetails("cleaning_recipe", {}, t as never, unresolved)).toBe("");
    expect(describeDetails("cleaning_recipe", { stages: [] }, t as never, unresolved)).toBe("");
  });
});

/**
 * The two answers a resist entry carries, and the one pair of them that cannot
 * both be given.
 *
 * 레지스트와 기타 보호제의 분리, and 레지스트 타입의 분리. Both are fields on one
 * vocabulary rather than two lists, which is the owner's own scope: 공정 항목
 * 관리에서는 도포 레시피와 레지스트&기타 보호제만이 관리됨.
 */
describe("what a resist entry says it is", () => {
  const t = (key: string) => key;

  it("takes either answer on its own, and an entry with neither", () => {
    for (const details of [
      {},
      { coatClass: "resist" },
      { coatClass: "protectant" },
      { coatClass: "resist", tone: "positive" },
      { tone: "negative" },
    ]) {
      expect(detailsWriteSchema("resist").safeParse(details).success, JSON.stringify(details)).toBe(true);
    }
  });

  /**
   * THE ONE PAIR REFUSED, AND IT IS REFUSED RATHER THAN IGNORED. A tone is about
   * what develops and 실제 패턴이 현상되지 않으므로 nothing develops in a
   * protectant, so a row holding both would read back as a protectant whose box
   * says Positive. Refusing is the only way the pair stays unrepresentable.
   */
  it("refuses a tone on a protectant", () => {
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "protectant", tone: "positive" }).success).toBe(
      false,
    );
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "protectant", tone: "negative" }).success).toBe(
      false,
    );
  });

  it("refuses an answer that is on neither list, because both boxes draw from a closed set", () => {
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "primer" }).success).toBe(false);
    expect(detailsWriteSchema("resist").safeParse({ tone: "image reversal" }).success).toBe(false);
  });

  /**
   * 둘 다 속하는 경우도 있으니까, which is the case a pair of ticks is for and a
   * closed list of named answers would have needed a third answer to state.
   */
  it("takes either tick, both ticks and neither", () => {
    for (const details of [
      { ebeamResist: true },
      { photoResist: true },
      { ebeamResist: true, photoResist: true },
      { coatClass: "resist", tone: "negative", ebeamResist: true },
      {},
    ]) {
      expect(detailsWriteSchema("resist").safeParse(details).success, JSON.stringify(details)).toBe(true);
    }
  });

  /**
   * A tick records a claim, so absence is the whole of "no" and a stored
   * `false` would be a second spelling of it. FieldBoxes drops the key rather
   * than writing one, and this is what keeps the second spelling off the row.
   */
  it("refuses an untick written as false, because absence is the only spelling of no", () => {
    expect(detailsWriteSchema("resist").safeParse({ ebeamResist: false }).success).toBe(false);
    expect(detailsWriteSchema("resist").safeParse({ photoResist: "yes" }).success).toBe(false);
  });

  /**
   * NOTHING EXPOSES A PROTECTANT, which is the tone refusal one step along.
   * Both lithography boxes already leave every protectant out, so a tick on one
   * is a claim no screen could act on and a row that read back as a protectant
   * whose box says 전자빔.
   */
  it("refuses a protectant that claims an exposure", () => {
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "protectant", ebeamResist: true }).success).toBe(
      false,
    );
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "protectant", photoResist: true }).success).toBe(
      false,
    );
    // A protectant with neither tick is the ordinary protectant, and an entry
    // with no class at all may tick either: an unset class reads as a resist.
    expect(detailsWriteSchema("resist").safeParse({ coatClass: "protectant" }).success).toBe(true);
    expect(detailsWriteSchema("resist").safeParse({ ebeamResist: true }).success).toBe(true);
  });

  /**
   * The stored reader keeps no bound, which is its whole rule, so an answer a
   * later version writes is dropped rather than fatal. The pair the write guard
   * refuses is NOT dropped here: the manager has to be able to see what the row
   * says in order to fix it.
   */
  it("drops an unlisted answer on read and carries the refused pair through", () => {
    expect(readStoredDetails("resist", { coatClass: "primer", tone: "positive" })).toEqual({
      tone: "positive",
    });
    expect(readStoredDetails("resist", { coatClass: "protectant", tone: "positive" })).toEqual({
      coatClass: "protectant",
      tone: "positive",
    });
    expect(readStoredDetails("resist", { coatClass: "protectant", ebeamResist: true })).toEqual({
      coatClass: "protectant",
      ebeamResist: true,
    });
  });

  /**
   * A tick is dropped unless it is true rather than being the one value that
   * makes a whole row unreadable: a failed parse hands back an empty bag, so a
   * stricter schema would take this entry's class and tone down with a
   * hand-edited tick.
   */
  it("drops a tick that is not a tick and keeps the rest of the row", () => {
    expect(readStoredDetails("resist", { coatClass: "resist", ebeamResist: "yes" })).toEqual({
      coatClass: "resist",
    });
    expect(readStoredDetails("resist", { ebeamResist: false, photoResist: true })).toEqual({
      photoResist: true,
    });
  });

  /**
   * THE ANSWER'S OWN NAME AND NOT THE STORED TOKEN, which is the arm this walk
   * was missing until a catalog carried a pick: the row read `분류 protectant`,
   * because the value is a code constant and only its label translates.
   */
  it("prints a chosen answer's label rather than the value stored for it", () => {
    expect(describeDetails("resist", { coatClass: "protectant" }, t as never, unresolved)).toBe(
      "betaCatalogFieldCoatClass betaCatalogCoatClassProtectant",
    );
    expect(describeDetails("resist", { coatClass: "resist", tone: "positive" }, t as never, unresolved)).toBe(
      `betaCatalogFieldCoatClass betaCatalogCoatClassResist${FACT_SEPARATOR}betaCatalogFieldResistTone betaCatalogResistTonePositive`,
    );
    expect(describeDetails("resist", {}, t as never, unresolved)).toBe("");
    // An answer no longer on the list contributes nothing rather than its token,
    // which is what the stored reader already decided by dropping it.
    expect(describeDetails("resist", { coatClass: "primer" }, t as never, unresolved)).toBe("");
  });

  /**
   * A tick's own label is the whole entry, which is the one kind this walk does
   * not put a name in front of: 전자빔 레지스트 전자빔 레지스트 is the row saying
   * it twice.
   */
  it("prints a tick as its own label and an untick as nothing", () => {
    expect(describeDetails("resist", { ebeamResist: true, photoResist: true }, t as never, unresolved)).toBe(
      `betaCatalogFieldEbeamResist${FACT_SEPARATOR}betaCatalogFieldPhotoResist`,
    );
    expect(
      describeDetails("resist", { coatClass: "resist", photoResist: true }, t as never, unresolved),
    ).toBe(`betaCatalogFieldCoatClass betaCatalogCoatClassResist${FACT_SEPARATOR}betaCatalogFieldPhotoResist`);
    expect(describeDetails("resist", { ebeamResist: false }, t as never, unresolved)).toBe("");
  });

  /**
   * 이 레지스트를 레지스트 도포 스텝에서 선택했을 때 타입이 무엇인지 공정 설계자가
   * 알 수 있도록 명시해주는게 필요함. The note goes in the option's own label, so
   * the designer reads the tone while deciding rather than after choosing.
   */
  it("says the tone beside a resist's name and the class beside a protectant's", () => {
    expect(optionNoteOf("resist", { tone: "positive" })).toBe("betaCatalogResistTonePositive");
    expect(optionNoteOf("resist", { coatClass: "resist", tone: "negative" })).toBe(
      "betaCatalogResistToneNegative",
    );
    expect(optionNoteOf("resist", { coatClass: "protectant" })).toBe("betaCatalogCoatClassProtectant");
    // Nothing to say for an entry nobody has filled in, and nothing for a
    // catalog that carries no such fact.
    expect(optionNoteOf("resist", {})).toBeNull();
    expect(optionNoteOf("cleaning_chemistry", { durationMin: 10 })).toBeNull();
    expect(optionNoteOf("metal", {})).toBeNull();
  });

  /**
   * On the row for the reason the missing spin curve is: the default is silent,
   * and until somebody classifies the entry it is still offered to every
   * exposure step.
   */
  it("tells the manager when nobody has said what an entry is, and only for a resist", () => {
    expect(needsResistClassNotice({ catalogKey: "resist", details: {} })).toBe(true);
    expect(needsResistClassNotice({ catalogKey: "resist", details: { tone: "positive" } })).toBe(true);
    expect(needsResistClassNotice({ catalogKey: "resist", details: { coatClass: "resist" } })).toBe(false);
    expect(needsResistClassNotice({ catalogKey: "resist", details: { coatClass: "protectant" } })).toBe(false);
    expect(needsResistClassNotice({ catalogKey: "metal", details: {} })).toBe(false);
  });

  /**
   * The same sentence for the same cause, one field along. Neither tick is read
   * as both, so the entry is on offer to the e-beam step and the
   * photolithography step both, and a generous default nothing says out loud is
   * one the manager never learns about.
   */
  it("tells the manager when nobody has ticked an exposure, and not once they have", () => {
    expect(needsResistExposureNotice({ catalogKey: "resist", details: {} })).toBe(true);
    expect(needsResistExposureNotice({ catalogKey: "resist", details: { coatClass: "resist" } })).toBe(true);
    expect(needsResistExposureNotice({ catalogKey: "resist", details: { ebeamResist: true } })).toBe(false);
    expect(needsResistExposureNotice({ catalogKey: "resist", details: { photoResist: true } })).toBe(false);
    // Unticking both brings the sentence back, which is what keeps an entry
    // from quietly falling out of every box the manager can see.
    expect(
      needsResistExposureNotice({ catalogKey: "resist", details: { ebeamResist: false } }),
    ).toBe(true);
    // Nothing exposes a protectant, so a protectant is owed no sentence about
    // what exposes it. The class notice cannot make that distinction, because
    // an entry with no class is the entry it is talking about.
    expect(
      needsResistExposureNotice({ catalogKey: "resist", details: { coatClass: "protectant" } }),
    ).toBe(false);
    expect(needsResistExposureNotice({ catalogKey: "metal", details: {} })).toBe(false);
  });
});

/**
 * 전자빔 레지스트로 설정된 레지스트들만 전자빔 공정에 뜨도록 함. 마찬가지로
 * 포토레지스트로 설정된 레지스트들만 포토 공정에 뜨도록 함.
 *
 * THE UNTICKED ENTRY IS THE CASE WORTH THE TESTS, exactly as the unset class
 * was: every resist row the lab holds carries neither tick, so what an untouched
 * catalog offers is not an edge case but the state both lithography steps are in
 * on the day this ships.
 *
 * Invented names throughout. The lab's own stock list is not a fixture.
 */
describe("the resists one step's own box may offer", () => {
  const entry = (id: number, details: Readonly<Record<string, unknown>>) => ({ id, details });
  const beamOnly = entry(1, { coatClass: "resist", ebeamResist: true });
  const lightOnly = entry(2, { coatClass: "resist", photoResist: true });
  const both = entry(3, { coatClass: "resist", ebeamResist: true, photoResist: true });
  const unticked = entry(4, { coatClass: "resist" });
  const silent = entry(5, {});
  const prime = entry(6, { coatClass: "protectant" });
  const all = [beamOnly, lightOnly, both, unticked, silent, prime];

  const idsFor = (stepType: StepType | null) => resistsForStep(stepType, all).map((option) => option.id);

  it("offers an e-beam step the resists ticked for an electron beam, and not the ones ticked for light", () => {
    expect(idsFor("ebeam_litho")).toEqual([beamOnly.id, both.id, unticked.id, silent.id]);
  });

  it("offers a photolithography step the resists ticked for light, and not the ones ticked for a beam", () => {
    expect(idsFor("photolitho")).toEqual([lightOnly.id, both.id, unticked.id, silent.id]);
  });

  /**
   * The other reading would empty both boxes over a catalog nobody has ticked
   * yet, which is the same thing resistClassOf refused to do to the class.
   */
  it("keeps an entry nobody has ticked on offer to both, which is what keeps the boxes filled", () => {
    for (const stepType of ["ebeam_litho", "photolitho"] as const) {
      expect(idsFor(stepType), stepType).toContain(unticked.id);
      expect(idsFor(stepType), stepType).toContain(silent.id);
    }
  });

  /** 실제 패턴이 현상되지 않으므로: nothing exposes a protectant, whichever box is asking. */
  it("offers a protectant to neither, and to no step type at all", () => {
    for (const stepType of [...STEP_TYPES, null]) {
      expect(idsFor(stepType), String(stepType)).not.toContain(prime.id);
    }
  });

  /**
   * A step type that writes no pattern is narrowed by the class alone, which is
   * every type but the two. None of them draws a resist box of its own today, so
   * this is the reading a box would get rather than a box that exists: a coat's
   * resist is picked inside a stage, off the unfiltered list.
   */
  it("narrows by the class alone for a step that exposes nothing, and for no step at all", () => {
    for (const stepType of ["resist_coating", "etch", null] as const) {
      expect(idsFor(stepType), String(stepType)).toEqual([
        beamOnly.id,
        lightOnly.id,
        both.id,
        unticked.id,
        silent.id,
      ]);
    }
  });

  /**
   * THE NARROWING IS THE OFFER AND NOTHING ELSE, which is the invariant a
   * stored step depends on. MaterialPicker sets its `keptId` from exactly this
   * difference: an id the step names and this list no longer carries is drawn
   * as the kept value rather than dropped, so a manager unticking an exposure
   * cannot take a resist off a flow that already names it. flows.test.ts holds
   * the server's half, which is that the save accepts it too.
   */
  it("leaves the list it was given untouched, so a step's own answer is still there to keep", () => {
    const offered = [...all];
    const narrowed = resistsForStep("ebeam_litho", offered);

    expect(offered).toEqual(all);
    expect(narrowed.length).toBeLessThan(offered.length);
    expect(narrowed).not.toContain(lightOnly);
    // The entry the box stopped offering is still on the list the page holds,
    // which is what lets the kept value be named rather than read as missing.
    expect(offered).toContain(lightOnly);
  });
});

/**
 * A polish recipe's published stages, which are the fourth and last instance of
 * one schema in two homes.
 *
 * The thing worth asserting here that the other three cannot is the PAIR: this
 * is the only stage shape that names two materials, so it is the only one where
 * a recipe can be half published, and the manager publishing one has to be
 * refused the same half-stage the designer is held on.
 */
describe("the stages a polish recipe publishes", () => {
  const slurry = { kind: "listed" as const, optionId: 11 };
  const pad = { kind: "typed" as const, text: "100um pad" };

  it("takes a sequence whose stages name both materials and leave every figure optional", () => {
    expect(
      detailsWriteSchema("polish_recipe").safeParse({
        stages: [
          { slurry, polish_pad: pad, durationS: 180, removedNm: 800 },
          { slurry, polish_pad: pad },
        ],
      }).success,
    ).toBe(true);
  });

  /**
   * 1개 연마 단계에는 1가지 슬러리/패드 조합이 대응되어야 함. The control says
   * which box is empty in the browser and this is the schema behind that, in the
   * manager's home of it as well as the designer's.
   */
  it("refuses a stage that names one material and not the other", () => {
    expect(detailsWriteSchema("polish_recipe").safeParse({ stages: [{ slurry }] }).success).toBe(false);
    expect(detailsWriteSchema("polish_recipe").safeParse({ stages: [{ polish_pad: pad }] }).success).toBe(
      false,
    );
    expect(detailsWriteSchema("polish_recipe").safeParse({ stages: [{ durationS: 180 }] }).success).toBe(
      false,
    );
  });

  /**
   * ONE SCHEMA WITH TWO HOMES, driven through both with one set of probes rather
   * than compared as source, because what has to agree is the verdict and not
   * the spelling. A default the recipe accepted and the step refused would seed
   * a form that can never save.
   */
  it("accepts exactly what the step's own parameters accept", () => {
    const probes: readonly Record<string, unknown>[] = [
      { slurry, polish_pad: pad },
      { slurry, polish_pad: pad, durationS: 180, removedNm: 800, roughnessRaNm: 0.3 },
      { slurry, polish_pad: pad, removedNm: 10_001 },
      { slurry, polish_pad: pad, roughnessRaNm: 10_001 },
      { slurry, polish_pad: pad, durationS: 0 },
      { slurry, polish_pad: pad, roughnessRaNm: 0 },
      { slurry },
      { polish_pad: pad },
      {},
    ];
    for (const probe of probes) {
      expect(
        detailsWriteSchema("polish_recipe").safeParse({ stages: [probe] }).success,
        JSON.stringify(probe),
      ).toBe(STEP_REGISTRY.cmp.params.safeParse({ stages: [probe] }).success);
    }
  });

  it("refuses a ninth stage, which is the cap the add button stops offering at", () => {
    const stage = { slurry, polish_pad: pad };
    expect(
      detailsWriteSchema("polish_recipe").safeParse({ stages: Array.from({ length: 8 }, () => stage) })
        .success,
    ).toBe(true);
    expect(
      detailsWriteSchema("polish_recipe").safeParse({ stages: Array.from({ length: 9 }, () => stage) })
        .success,
    ).toBe(false);
  });

  /** A recipe with no stages yet is publishable, which every entry in the write table is partial for. */
  it("takes a recipe nobody has laid out, and seeds a step with nothing from it", () => {
    expect(detailsWriteSchema("polish_recipe").safeParse({}).success).toBe(true);
    expect(recipeStagesForStep("cmp", [{ id: 1, details: {} }], 1)).toEqual([]);
  });

  /**
   * A stored stage missing either half is dropped on read, and a surviving one
   * is still read, which is the non-destructive direction for a page nobody has
   * migrated.
   */
  it("drops a stored stage that names one material and not the other", () => {
    expect(
      readStoredDetails("polish_recipe", {
        stages: [{ slurry }, { slurry, polish_pad: pad, durationS: 60 }],
      }).stages,
    ).toEqual([{ slurry, polish_pad: pad, durationS: 60 }]);
  });
});

/**
 * F12. The manager's listing and the designer's reference page printed one etch
 * recipe's selectivity two ways, `레지스트별 선택비 <resist> 1.5` against
 * `선택비 ? 1.5`, because one of them called describeDetails without a namer
 * and the module-level default answered `?` for a listed resist. The namer is
 * required now, so the omission cannot recur, and this is the answer both pages
 * get from the one lookup they share.
 */
describe("the name a catalog page gives an option one of its entries names", () => {
  const rows = [
    { id: 1, label: "ZEP520A", labelEn: null },
    { id: 2, label: "감광액", labelEn: "Photoresist" },
  ];
  const ko = (key: DictKey) => dictionary[key].ko;
  const en = (key: DictKey) => dictionary[key].en;

  it("resolves a listed id to the row's own name", () => {
    expect(nameCatalogChoice(rows, "ko", ko)({ kind: "listed", optionId: 1 })).toBe("ZEP520A");
  });

  it("gives an English reader the English name where the manager wrote one", () => {
    expect(nameCatalogChoice(rows, "en", en)({ kind: "listed", optionId: 2 })).toBe("Photoresist");
    expect(nameCatalogChoice(rows, "en", en)({ kind: "listed", optionId: 1 })).toBe("ZEP520A");
  });

  /** A resist somebody typed is their own vocabulary rather than the lab's, and a reader has to be able to tell which. */
  it("marks an answer nobody published", () => {
    expect(nameCatalogChoice(rows, "ko", ko)({ kind: "typed", text: "AZ5214" })).toBe(
      `AZ5214${FACT_SEPARATOR}${dictionary.betaChoiceTypedMark.ko}`,
    );
  });

  /**
   * THE ONE ANSWER THAT MUST NEVER BE A STAND-IN. An id off the list is a row
   * the lab retired, which is a real state rather than an error, so the line
   * says the name could not be found. The `?` this replaced said the same state
   * in a way a reader reads as a figure nobody filled in.
   */
  it("says the name could not be found for an id the page does not hold", () => {
    expect(nameCatalogChoice(rows, "ko", ko)({ kind: "listed", optionId: 99 })).toBe(
      dictionary.betaFlowMaterialMissing.ko,
    );
    expect(nameCatalogChoice([], "ko", ko)({ kind: "listed", optionId: 1 })).toBe(
      dictionary.betaFlowMaterialMissing.ko,
    );
  });
});

/**
 * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로 뜨게
 * 하면 좋겠는데 … 하드베이크여부/하드베이크온도/시간 을 디폴트 표준조건을 설정할
 * 수 있도록 하고싶어. 예를 들어서 ZEP520A는 하드베이크를 안하고, ma-N 2403은
 * 하드베이크를 하거든?
 *
 * The entries below are a made-up name and made-up figures. This lab's own
 * resists and its own measured conditions stay out of a public repository's
 * tests, and nothing here is a claim about either.
 */
describe("the standard hard bake a resist publishes", () => {
  const schema = detailsWriteSchema("resist");

  it("takes an answer with both figures, and an answer with neither", () => {
    expect(schema.safeParse({ hardBake: "yes", hardBakeC: 120, hardBakeS: 600 }).success).toBe(true);
    expect(schema.safeParse({ hardBake: "yes" }).success).toBe(true);
    expect(schema.safeParse({ hardBake: "no" }).success).toBe(true);
    // A figure with no answer beside it, which is the ordinary half-filled entry
    // every field in this table is partial for.
    expect(schema.safeParse({ hardBakeC: 120 }).success).toBe(true);
  });

  /** 안 함 and a temperature is two answers to one question, and the etch step would read the second. */
  it("refuses a figure on an entry that says it is not baked", () => {
    expect(schema.safeParse({ hardBake: "no", hardBakeC: 120 }).success).toBe(false);
    expect(schema.safeParse({ hardBake: "no", hardBakeS: 600 }).success).toBe(false);
  });

  it("refuses an answer no box offers", () => {
    expect(schema.safeParse({ hardBake: "maybe" }).success).toBe(false);
  });

  /**
   * THE ETCH STEP'S OWN BOUNDS, held here rather than trusted. A figure this
   * accepted and the step refused would seed a box whose every save answers a
   * generic refusal with nothing on screen naming the number at fault.
   */
  it("holds both figures to the bounds the etch step holds its own boxes to", () => {
    const step = STEP_REGISTRY.etch.params;
    for (const figures of [
      { hardBakeC: 19 },
      { hardBakeC: 401 },
      { hardBakeS: 0 },
      { hardBakeS: 86_401 },
      { hardBakeS: 60.5 },
    ]) {
      expect(schema.safeParse({ hardBake: "yes", ...figures }).success, JSON.stringify(figures)).toBe(
        false,
      );
      expect(step.safeParse({ durationS: 60, ...figures }).success, JSON.stringify(figures)).toBe(
        false,
      );
    }
    expect(schema.safeParse({ hardBake: "yes", hardBakeC: 20, hardBakeS: 86_400 }).success).toBe(
      true,
    );
    expect(step.safeParse({ durationS: 60, hardBakeC: 20, hardBakeS: 86_400 }).success).toBe(true);
  });

  /** A stored answer no version of this code wrote is dropped rather than making the whole row unreadable. */
  it("drops an unlisted stored answer and keeps the figures", () => {
    expect(readStoredDetails("resist", { hardBake: "sometimes", hardBakeC: 120 })).toEqual({
      hardBakeC: 120,
    });
    expect(readStoredDetails("resist", { hardBake: "yes", hardBakeC: 120, hardBakeS: 600 })).toEqual({
      hardBake: "yes",
      hardBakeC: 120,
      hardBakeS: 600,
    });
    // The pair the write guard refuses reads back with both, so the manager can
    // see what a hand-edited row says and fix it.
    expect(readStoredDetails("resist", { hardBake: "no", hardBakeC: 120 })).toEqual({
      hardBake: "no",
      hardBakeC: 120,
    });
  });

  /**
   * THE ANSWER IS IN THE BAG AND IT USED TO BE DROPPED, which the etch step's
   * own 하드 베이크 여부 box forced: the figures are gated behind that question
   * now, so an entry's figures copied without its answer would land in boxes the
   * pane does not draw.
   */
  it("copies the answer and whichever figures the entry states, spelled the way the step spells them", () => {
    expect(hardBakeStandardOf({ hardBake: "yes", hardBakeC: 120, hardBakeS: 600 })).toEqual({
      hardBake: "yes",
      hardBakeC: 120,
      hardBakeS: 600,
    });
    expect(hardBakeStandardOf({ hardBake: "yes", hardBakeC: 120 })).toEqual({
      hardBake: "yes",
      hardBakeC: 120,
    });
    // 함 WITH NO FIGURES IS NO LONGER NOTHING TO COPY. The answer is what opens
    // the boxes, so a step that copies 예 and two empty boxes is in the honest
    // state rather than in the unanswered one.
    expect(hardBakeStandardOf({ hardBake: "yes" })).toEqual({ hardBake: "yes" });
  });

  /**
   * 안 함 IS A PUBLISHED ANSWER AND NOT AN ABSENT ONE. 예를 들어서 ZEP520A는
   * 하드베이크를 안하고: the manager designated that, so the step's own box opens
   * on 아니오 rather than on 선택 안 함, which is the whole of what the step had
   * no way to say.
   */
  it("copies 아니오 and no figures for an entry that says 안 함", () => {
    expect(hardBakeStandardOf({ hardBake: "no" })).toEqual({ hardBake: "no" });
    // 안 함 with a figure on it is read as 안 함. The box that decides is the
    // answer, and the write guard is what keeps such a row off the list.
    expect(hardBakeStandardOf({ hardBake: "no", hardBakeC: 120 })).toEqual({ hardBake: "no" });
  });

  /** An entry nobody has designated, which is the one case left with nothing to copy: the step's box stays on 선택 안 함. */
  it("copies nothing for an entry that says nothing about a bake", () => {
    expect(hardBakeStandardOf({})).toBeNull();
    expect(hardBakeStandardOf({ hardBakeC: 120 })).toBeNull();
    expect(hardBakeStandardOf({ hardBake: "maybe" })).toBeNull();
  });

  /**
   * The row's own sentence, because the silent reading is indistinguishable on
   * the designer's screen from a resist the lab knows is not baked.
   */
  it("tells the manager when nobody has said, and only where the fact could exist", () => {
    expect(needsHardBakeNotice({ catalogKey: "resist", details: {} })).toBe(true);
    expect(needsHardBakeNotice({ catalogKey: "resist", details: { hardBake: "no" } })).toBe(false);
    expect(needsHardBakeNotice({ catalogKey: "resist", details: { hardBake: "yes" } })).toBe(false);
    // Nothing masks an etch with a protectant, so a protectant is owed no
    // sentence about its bake. The exposure notice makes the same departure.
    expect(
      needsHardBakeNotice({ catalogKey: "resist", details: { coatClass: "protectant" } }),
    ).toBe(false);
    expect(needsHardBakeNotice({ catalogKey: "film", details: {} })).toBe(false);
  });
});

/**
 * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거 설정하고.
 * The ids and thicknesses below are made up. This lab's own film list stays out
 * of a public repository's tests.
 */
describe("the films that may be named as a hard mask", () => {
  const films = [
    { id: 1, details: { hardMask: true } },
    { id: 2, details: {} },
    { id: 3, details: { fixedThicknessNm: 500, hardMask: true } },
    { id: 4, details: { hardMask: false } },
  ];
  const idsFor = (stepType: StepType | null) =>
    hardMasksForStep(stepType, films).map((option) => option.id);

  /**
   * UNTICKED IS NOT A HARD MASK, which is the opposite reading to the resist
   * exposures and the reason is that the alternative is the opposite too:
   * reading silence generously here would offer the etch every film the lab
   * deposits, which is the list the owner asked to narrow.
   */
  it("offers the ticked films on an etch and nothing else", () => {
    expect(idsFor("etch")).toEqual([1, 3]);
  });

  /**
   * The CVD step draws on the same catalog and must keep the whole list. A film
   * being usable as a hard mask says nothing about whether the lab deposits it.
   */
  it("offers every film on the step that puts a film down, and wherever no step is open", () => {
    expect(idsFor("cvd")).toEqual([1, 2, 3, 4]);
    expect(idsFor(null)).toEqual([1, 2, 3, 4]);
    for (const stepType of STEP_TYPES) {
      if (stepType === "etch") continue;
      expect(idsFor(stepType), stepType).toEqual([1, 2, 3, 4]);
    }
  });

  it("takes a tick and refuses the second spelling of an untick", () => {
    expect(detailsWriteSchema("film").safeParse({ hardMask: true }).success).toBe(true);
    expect(detailsWriteSchema("film").safeParse({}).success).toBe(true);
    // A tick records a claim, so absence is the whole of "no" and a stored
    // false would be a second spelling of it.
    expect(detailsWriteSchema("film").safeParse({ hardMask: false }).success).toBe(false);
  });

  /** Anything but true means unticked, so it is dropped rather than taking the entry's thickness down with it. */
  it("drops a stored value that is not the tick and keeps the thickness", () => {
    expect(readStoredDetails("film", { fixedThicknessNm: 500, hardMask: "yes" })).toEqual({
      fixedThicknessNm: 500,
    });
    expect(readStoredDetails("film", { fixedThicknessNm: 500, hardMask: true })).toEqual({
      fixedThicknessNm: 500,
      hardMask: true,
    });
  });
});

/**
 * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거 설정하고
 * 식각 레시피에서 선택비도 설정할 수 있도록. The figure was always a fact about
 * the pair of a chemistry and whatever is over the chip; what widened is what
 * may answer the left box of a row.
 */
describe("what an etch recipe may state a selectivity against", () => {
  const resists: readonly { id: number; details: CatalogDetails }[] = [
    { id: 1, details: {} },
    { id: 2, details: { coatClass: "protectant" } },
  ];
  const films: readonly { id: number; details: CatalogDetails }[] = [
    { id: 11, details: { hardMask: true } },
    { id: 12, details: {} },
  ];

  it("offers every resist and the designated films, in that order", () => {
    expect(maskMaterialsOf(resists, films).map((option) => option.id)).toEqual([1, 2, 11]);
  });

  /** Only a designated film can mask, which is the film vocabulary's own reading of an unticked entry. */
  it("leaves out a film nobody has designated", () => {
    expect(maskMaterialsOf(resists, films).map((option) => option.id)).not.toContain(12);
    expect(maskMaterialsOf([], films).map((option) => option.id)).toEqual([11]);
    expect(maskMaterialsOf(resists, [])).toHaveLength(2);
  });

  /**
   * A STORED ROW IS READ EXACTLY AS IT WAS, which is the half of this change
   * that must not move. The key on disk is `resist` and the lab's rows carry the
   * one selectivity it has measured, so nothing renames them.
   */
  it("reads a row stored under the resist key unchanged", () => {
    expect(
      resistSelectivitiesOf([{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }]),
    ).toEqual([{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }]);
    expect(
      readStoredDetails("etch_chemistry", {
        selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }],
      }),
    ).toEqual({ selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }] });
    expect(
      detailsWriteSchema("etch_chemistry").safeParse({
        selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }],
      }).success,
    ).toBe(true);
  });

  /**
   * A film answers the same box the same way, and the repeat refusal reaches
   * across the two vocabularies because ids are unique across the whole table.
   */
  it("takes a film as the answer and still refuses one entry twice", () => {
    const schema = detailsWriteSchema("etch_chemistry");
    expect(
      schema.safeParse({
        selectivities: [
          { resist: { kind: "listed", optionId: 1 }, ratio: 0.5 },
          { resist: { kind: "listed", optionId: 11 }, ratio: 3 },
        ],
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        selectivities: [
          { resist: { kind: "listed", optionId: 11 }, ratio: 0.5 },
          { resist: { kind: "listed", optionId: 11 }, ratio: 3 },
        ],
      }).success,
    ).toBe(false);
  });
});

/**
 * 전자빔리소그래피 레시피에 포함될 항목: 레지스트/현상액/현상시간/노광도즈. 선택
 * 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨. 하지만 사용자가
 * 레시피 설정된 디폴트 값을 수정할 수 있음.
 *
 * Every name and every figure below is made up. This lab's own resists and its
 * own measured doses stay out of a public repository's tests, and nothing here
 * is a claim about either.
 */
describe("what an e-beam exposure recipe publishes", () => {
  const schema = detailsWriteSchema("ebeam_recipe");

  /** One recipe as a row, with a resist, a developer, a develop time and a dose. */
  const filled: CatalogDetails = {
    resist: listedChoice(3),
    developer: listedChoice(4),
    [LITHO_DEVELOP_KEY]: 90,
    [EXPOSURE_DOSE_KEY]: 200,
  };

  it("names the same four keys the form draws and the schema accepts", () => {
    expect(detailFieldsOf("ebeam_recipe").map((field) => field.key)).toEqual([
      "resist",
      "developer",
      LITHO_DEVELOP_KEY,
      EXPOSURE_DOSE_KEY,
    ]);
    expect(schema.safeParse(filled).success).toBe(true);
    // Every field partial, which is the whole table's rule: the manager puts the
    // name on the list and fills the conditions in as the lab writes them down.
    expect(schema.safeParse({}).success).toBe(true);
  });

  /**
   * THE EXPOSURE STEP'S OWN BOUNDS, held here rather than trusted, which is the
   * resist's hard bake one catalog over and for its reason: a figure this
   * accepted and the step refused would seed a box whose every save answers a
   * generic refusal with nothing on screen naming the number at fault.
   *
   * The dose's bound is the GROUP's rather than the step's, because that is
   * where a dose lives, so it is checked through a whole exposures list.
   */
  it("holds every figure to the bound the exposure step holds its own box to", () => {
    const step = STEP_REGISTRY.ebeam_litho.params;
    const asStep = (dose: number) => ({ exposures: [{ doseUcCm2: dose }], beamCurrentNa: 1 });
    for (const develop of [0, 3_601, 60.5]) {
      expect(schema.safeParse({ [LITHO_DEVELOP_KEY]: develop }).success, String(develop)).toBe(false);
      expect(
        step.safeParse({ ...asStep(100), [LITHO_DEVELOP_KEY]: develop }).success,
        String(develop),
      ).toBe(false);
    }
    for (const dose of [0, -1, 10_001]) {
      expect(schema.safeParse({ [EXPOSURE_DOSE_KEY]: dose }).success, String(dose)).toBe(false);
      expect(step.safeParse(asStep(dose)).success, String(dose)).toBe(false);
    }
    expect(schema.safeParse({ [LITHO_DEVELOP_KEY]: 3_600, [EXPOSURE_DOSE_KEY]: 10_000 }).success).toBe(
      true,
    );
    expect(step.safeParse({ ...asStep(10_000), [LITHO_DEVELOP_KEY]: 3_600 }).success).toBe(true);
  });

  /** A stored answer this surface could not have written is a box the form cannot show, so it is dropped rather than carried. */
  it("drops a stored choice it cannot read and keeps the figures", () => {
    expect(
      readStoredDetails("ebeam_recipe", {
        resist: { kind: "listed", optionId: 0 },
        developer: listedChoice(4),
        [LITHO_DEVELOP_KEY]: 90,
      }),
    ).toEqual({ resist: undefined, developer: listedChoice(4), [LITHO_DEVELOP_KEY]: 90 });
  });

  /**
   * A listed answer printed through the shared namer rather than as the object
   * it is. Without the `choice` arm the row read `레지스트 [object Object]`.
   */
  it("reads a row as the names of what it picks beside its figures", () => {
    const said = describeDetails("ebeam_recipe", filled, t, (choice) =>
      choice.kind === "typed" ? choice.text : `행 ${choice.optionId}`,
    );
    expect(said).toContain("행 3");
    expect(said).toContain("행 4");
    expect(said).toContain("90");
    expect(said).toContain("200");
  });

  /** 기타 with nothing typed into it is a state the form may hold and a row may not, so the line leaves it out rather than printing a caption with nothing after it. */
  it("says nothing about a box holding a blank typed answer", () => {
    expect(describeDetails("ebeam_recipe", { resist: typedChoice("  ") }, t, unresolved)).toBe("");
  });
});

/**
 * 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨.
 *
 * Made-up ids and made-up figures throughout, for the reason the block above
 * says.
 */
describe("the defaults a picked exposure recipe fills in", () => {
  const recipes = [
    {
      id: 7,
      details: {
        resist: listedChoice(3),
        developer: listedChoice(4),
        [LITHO_DEVELOP_KEY]: 90,
        [EXPOSURE_DOSE_KEY]: 200,
      } as CatalogDetails,
    },
    /** A recipe the manager has named and not filled in, which is the one case the pane puts a sentence on. */
    { id: 8, details: {} as CatalogDetails },
  ];
  /**
   * What the lab offers, which is the fourth argument every call below passes.
   *
   * A seeded id has to be on it, because a default the designer's own save
   * refuses is worse than no default: the step never named the id, so it is not
   * `kept` either, and the box would show nothing they could clear.
   */
  const offered = { resist: [{ id: 3 }], developer: [{ id: 4 }] };

  /**
   * THE DOSE IS IN NEITHER BAG, which is the whole of the owner's own sentence
   * about it: 새로 레이어를 추가할 때 디폴트로 설정되는 도즈값이 이 레시피에 속한
   * 값으로 설정됨. A step holds doses rather than a dose, so there is no box on
   * it for the recipe's figure to land in, and a seed that wrote it into the
   * first exposure would type over a figure somebody measured.
   */
  it("files each value under the bag the step keeps it in, and leaves the dose out", () => {
    expect(recipeSeedOf("ebeam_litho", recipes, 7, offered)).toEqual({
      materials: { resist: listedChoice(3), developer: listedChoice(4) },
      params: { [LITHO_DEVELOP_KEY]: 90 },
    });
  });

  /**
   * A FIGURE THE STEP WOULD NOT DRAW IS NOT A DEFAULT, WHICH IS D311.
   *
   * The write schema accepts a bake temperature with no bake answer beside it,
   * and that is deliberate: `WRITE.coating_recipe`'s own docblock says a
   * manager writes the name down and fills the numbers in as the lab measures
   * them, which is what every entry in this table is partial for. What is not
   * deliberate is seeding such a figure into a step's draft. `GATED_BY` says
   * the step draws no bake temperature until the chip is answered as baked, so
   * the designer sees no box, cannot clear it, and `wireOf` filters it out of
   * the row. A value nobody can see and nobody stores is not a default.
   *
   * The ANSWER seeds and the figure follows it, which is the other half: a
   * recipe that publishes both is a recipe whose figures the step does draw.
   */
  it("leaves out a figure the step's own gate would not draw", () => {
    const gated = [
      {
        id: 11,
        details: { [DEHYDRATION_KEYS.temperature]: 180, [DEHYDRATION_KEYS.duration]: 300 },
      },
      {
        id: 12,
        details: {
          [DEHYDRATION_KEYS.answer]: "yes",
          [DEHYDRATION_KEYS.temperature]: 180,
          [DEHYDRATION_KEYS.duration]: 300,
        },
      },
    ];

    expect(recipeSeedOf("resist_coating", gated, 11, offered)?.params).toEqual({});
    expect(recipeSeedOf("resist_coating", gated, 12, offered)?.params).toEqual({
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 180,
      [DEHYDRATION_KEYS.duration]: 300,
    });
  });

  /** The dose is read on its own, at the moment a designer adds an exposure. */
  it("answers the recipe's dose as what a newly added exposure opens at", () => {
    expect(lithoDoseDefaultOf("ebeam_litho", recipes, 7)).toBe(200);
    // A recipe nobody has typed a dose into offers no default, which leaves the
    // added exposure's box empty for the designer to type.
    expect(lithoDoseDefaultOf("ebeam_litho", recipes, 8)).toBeNull();
    expect(lithoDoseDefaultOf("ebeam_litho", recipes, undefined)).toBeNull();
    // A step type that picks no exposure recipe at all.
    expect(lithoDoseDefaultOf("cleaning", recipes, 7)).toBeNull();
  });

  /**
   * Null is "nothing is in play" and empty bags are "this recipe publishes
   * nothing", which are different answers to the pane: one is a step nobody has
   * picked for, and the other is the pick that visibly fills nothing in and so
   * needs a sentence of its own.
   */
  it("tells a recipe nobody filled in apart from no recipe at all", () => {
    expect(recipeSeedOf("ebeam_litho", recipes, 8, offered)).toEqual({ materials: {}, params: {} });
    expect(recipeSeedOf("ebeam_litho", recipes, undefined, offered)).toBeNull();
    // A recipe the offered list cannot resolve, which is one the lab has
    // withdrawn since the step named it.
    expect(recipeSeedOf("ebeam_litho", recipes, 999, offered)).toBeNull();
    // Every step type with no recipe box at all, which is what keeps a resist
    // off a step that has no box for one.
    expect(recipeSeedOf("custom", recipes, 7, offered)).toBeNull();
    expect(recipeSeedOf("etch", recipes, 7, offered)).toBeNull();
    // A step that HAS a recipe box reads its own catalog's field table and
    // nothing else, so an exposure's details asked as a cleaning recipe copy
    // nothing: a cleaning recipe publishes a stage list and the walk leaves that
    // to `recipeStagesForStep`. This read null while the seed answered for the
    // two exposures alone, and the empty bags are the same guarantee stated
    // structurally rather than by a step type being out of scope.
    expect(recipeSeedOf("cleaning", recipes, 7, offered)).toEqual({ materials: {}, params: {} });
  });

  /**
   * A blank 기타 is a value the manager's row cannot hold and the step's save
   * refuses, and `readStoredChoice` is the one reader that decides it: it
   * answers null for blank-trimmed text exactly as it does for an unreadable
   * value, so the seed needs no test of its own for the empty case.
   */
  it("seeds no answer out of a box holding a blank typed name", () => {
    expect(
      recipeSeedOf(
        "ebeam_litho",
        [{ id: 9, details: { resist: typedChoice(" "), developer: typedChoice("developer A") } }],
        9,
        offered,
      ),
    ).toEqual({ materials: { developer: typedChoice("developer A") }, params: {} });
  });

  /**
   * A DEFAULT THAT CANNOT BE SAVED IS WORSE THAN NO DEFAULT, which is
   * `readStepMaterials`' own sentence about this value and the reason the
   * offered lists are an argument here.
   *
   * A recipe can go on naming a resist after the lab withdraws it, because
   * retiring is not gated by what names the row. Seeded, that id makes the
   * designer's every later save answer 400 with the box showing nothing they
   * can clear: the step never named it, so the `kept` path does not reach it.
   */
  it("drops a seeded entry the lab no longer offers rather than making the step unsaveable", () => {
    expect(recipeSeedOf("ebeam_litho", recipes, 7, { resist: [{ id: 3 }], developer: [] })).toEqual({
      materials: { resist: listedChoice(3) },
      params: { [LITHO_DEVELOP_KEY]: 90 },
    });
    expect(recipeSeedOf("ebeam_litho", recipes, 7, {})).toEqual({
      materials: {},
      params: { [LITHO_DEVELOP_KEY]: 90 },
    });
    // A name somebody typed is on no list, so nothing can withdraw it and the
    // offered lists do not reach it. choiceSchema's typed arm is its whole guard.
    expect(
      recipeSeedOf("ebeam_litho", [{ id: 9, details: { resist: typedChoice("resist A") } }], 9, {}),
    ).toEqual({ materials: { resist: typedChoice("resist A") }, params: {} });
  });

  /**
   * A FIGURE IS HELD TO THE STEP'S OWN DRAFT GUARD FOR THE SAME REASON, and the
   * seed replacing rather than filling is what makes it matter: a stored figure
   * carries no bound, so a hand-edited row would type over a good value and then
   * block every save. `seededHardBake` only ever fills an empty box and so
   * cannot do that.
   */
  it("drops a seeded figure the step's own guard refuses", () => {
    const bad = [
      { id: 11, details: { [LITHO_DEVELOP_KEY]: 99_999 } as CatalogDetails },
      { id: 12, details: { [LITHO_DEVELOP_KEY]: 60.5 } as CatalogDetails },
    ];
    for (const recipe of bad) {
      expect(recipeSeedOf("ebeam_litho", bad, recipe.id, offered), String(recipe.id)).toEqual({
        materials: {},
        params: {},
      });
    }
  });

  /** The dose takes the same reading, through the bound the exposure's own box takes. */
  it("offers no dose default the exposure's own box would refuse", () => {
    const over = [{ id: 13, details: { [EXPOSURE_DOSE_KEY]: 50_000 } as CatalogDetails }];
    expect(lithoDoseDefaultOf("ebeam_litho", over, 13)).toBeNull();
    expect(lithoDoseDefaultOf("ebeam_litho", [{ id: 14, details: { [EXPOSURE_DOSE_KEY]: -5 } }], 14)).toBeNull();
    expect(
      lithoDoseDefaultOf("ebeam_litho", [{ id: 15, details: { [EXPOSURE_DOSE_KEY]: 10_000 } }], 15),
    ).toBe(10_000);
  });
});

/**
 * 전자빔 레지스트로 설정된 레지스트들만 전자빔 공정에 뜨도록 함. 마찬가지로
 * 포토레지스트로 설정된 레지스트들만 포토 공정에 뜨도록 함.
 *
 * The rule the step's own box keeps, asked with the exposure directly, which is
 * what an exposure recipe's box needs: a recipe naming a resist the exposure
 * does not write in is a recipe no step of that kind can be run with.
 */
describe("the resists an exposure recipe may name", () => {
  const ebeamOnly = { id: 1, details: { ebeamResist: true } as CatalogDetails };
  const photoOnly = { id: 2, details: { photoResist: true } as CatalogDetails };
  const both = { id: 3, details: { ebeamResist: true, photoResist: true } as CatalogDetails };
  /** Neither tick, which reads as every exposure, because every row the lab held when the pair shipped carried neither. */
  const unticked = { id: 4, details: {} as CatalogDetails };
  const protectant = { id: 5, details: { coatClass: "protectant" } as CatalogDetails };
  const all = [ebeamOnly, photoOnly, both, unticked, protectant];

  it("offers what the step's own box offers, read off the exposure rather than the step", () => {
    expect(resistsForExposure("ebeam", all)).toEqual(resistsForStep("ebeam_litho", all));
    expect(resistsForExposure("ebeam", all).map((option) => option.id)).toEqual([1, 3, 4]);
    expect(resistsForExposure("photo", all).map((option) => option.id)).toEqual([2, 3, 4]);
  });

  /** Null narrows by the class alone, which is what a caller holding no exposure gets. A protectant is out of every list, because nothing writes a pattern into one. */
  it("drops every protectant and narrows by nothing else when no exposure is named", () => {
    expect(resistsForExposure(null, all).map((option) => option.id)).toEqual([1, 2, 3, 4]);
  });
});

/**
 * 포토리소그래피 레시피에 포함될 항목:
 * 레지스트/현상액/현상시간/노광량/PEB여부/PEB온도/PEB시간.
 *
 * Made-up names and made-up figures throughout, for the reason the e-beam
 * recipe's own block says.
 */
/**
 * The eight conditions a coat's recipe publishes beside its sequence.
 *
 * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터. They are
 * the photolithography bake's shape twice over, and the thing to read here is
 * what the doubling costs: two independent questions, so the pairs are refused
 * separately and the gates are asked separately.
 */
describe("what a coating recipe publishes before the first coat", () => {
  const schema = detailsWriteSchema("coating_recipe");
  /** The least a legal sequence is, so a bound test below is about the figure it names and never about the stages. */
  const stages = [{ resist: listedChoice(4) }];

  it("names the eight before the sequence, which is the order the chip meets them in", () => {
    expect(detailFieldsOf("coating_recipe").map((field) => field.key)).toEqual([
      "dehydrationBake",
      "dehydrationBakeC",
      "dehydrationBakeS",
      "rfAshing",
      "rfAshingW",
      "rfAshingO2Sccm",
      "rfAshingMtorr",
      "rfAshingS",
      "stages",
    ]);
  });

  /**
   * 아니오 CARRIES NO FIGURES, which is the photolithography bake's rule one
   * catalog over, and the two questions are refused apart because a procedure
   * may bake and not ash or ash and not bake.
   */
  it("refuses 아니오 carrying a figure, one question at a time", () => {
    expect(
      schema.safeParse({ dehydrationBake: "yes", dehydrationBakeC: 180, dehydrationBakeS: 300 })
        .success,
    ).toBe(true);
    expect(schema.safeParse({ dehydrationBake: "no", rfAshing: "no" }).success).toBe(true);
    // A figure with no answer beside it, which is the ordinary half-filled entry
    // every field in this table is partial for.
    expect(schema.safeParse({ dehydrationBakeC: 180 }).success).toBe(true);
    expect(schema.safeParse({ dehydrationBake: "no", dehydrationBakeC: 180 }).success).toBe(false);
    expect(schema.safeParse({ dehydrationBake: "no", dehydrationBakeS: 300 }).success).toBe(false);
    for (const key of ["rfAshingW", "rfAshingO2Sccm", "rfAshingMtorr", "rfAshingS"]) {
      expect(schema.safeParse({ rfAshing: "no", [key]: 50 }).success, key).toBe(false);
    }
    // Baked and not ashed, which is the pair one refinement over both would have
    // refused and no process forbids.
    expect(
      schema.safeParse({
        dehydrationBake: "yes",
        dehydrationBakeC: 180,
        rfAshing: "no",
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ dehydrationBake: "maybe" }).success).toBe(false);
    expect(schema.safeParse({ rfAshing: "maybe" }).success).toBe(false);
  });

  /** The coating step's own bounds, held here rather than trusted, for the e-beam recipe's reason. */
  it("holds every figure to the bound the coating step holds its own box to", () => {
    const step = STEP_REGISTRY.resist_coating.params;
    for (const figures of [
      { dehydrationBakeC: 19 },
      { dehydrationBakeC: 401 },
      { dehydrationBakeS: 0 },
      { dehydrationBakeS: 3_601 },
      { dehydrationBakeS: 300.5 },
      { rfAshingW: 0 },
      { rfAshingW: 1_001 },
      { rfAshingO2Sccm: 0 },
      { rfAshingO2Sccm: 1_001 },
      { rfAshingMtorr: 0 },
      { rfAshingMtorr: 10_001 },
      { rfAshingS: 0 },
      { rfAshingS: 3_601 },
      { rfAshingS: 60.5 },
    ]) {
      const said = JSON.stringify(figures);
      expect(
        schema.safeParse({ dehydrationBake: "yes", rfAshing: "yes", ...figures }).success,
        said,
      ).toBe(false);
      expect(step.safeParse({ stages, ...figures }).success, said).toBe(false);
    }
    const legal = {
      dehydrationBakeC: 20,
      dehydrationBakeS: 3_600,
      rfAshingW: 1_000,
      rfAshingO2Sccm: 1_000,
      rfAshingMtorr: 10_000,
      rfAshingS: 3_600,
    };
    expect(schema.safeParse({ dehydrationBake: "yes", rfAshing: "yes", ...legal }).success).toBe(true);
    expect(
      step.safeParse({ stages, dehydrationBake: "yes", rfAshing: "yes", ...legal }).success,
    ).toBe(true);
  });

  /** A stored answer no version of this code wrote is dropped rather than making the row unreadable, which is the photolithography bake's own answer. */
  it("drops an unlisted stored answer and keeps the figures", () => {
    expect(
      readStoredDetails("coating_recipe", { dehydrationBake: "sometimes", dehydrationBakeC: 180 }),
    ).toEqual({ dehydrationBake: undefined, dehydrationBakeC: 180 });
  });

  /**
   * 안 적혀 있다 IS NOT 아니오, AND THIS IS WHERE THE TWO SEPARATE.
   *
   * Every coating recipe the lab published before this shipped carries neither
   * key. The step's own reader catches a silent coating ROW at 아니오, because
   * 기본은 "아니오" is what that box opens showing, and this one must not: a
   * recipe that says nothing has published no condition, and defaulting here
   * would be a backfill written as a parse. The line a manager reads is what
   * tells the two apart, so it is asserted beside the parse.
   */
  it("reads a recipe that answers nothing as answering nothing, and says so on the row", () => {
    expect(readStoredDetails("coating_recipe", { stages: [] })).toEqual({ stages: [] });
    expect(readStoredDetails("coating_recipe", { stages: [] }).dehydrationBake).toBeUndefined();
    const silent = describeDetails("coating_recipe", { stages: [] }, t, unresolved);
    expect(silent).not.toContain("betaFlowFieldDehydrationBake");
    expect(silent).not.toContain("betaFlowFieldRfAshing");
    const said = describeDetails(
      "coating_recipe",
      { stages: [], dehydrationBake: "no", rfAshing: "no" },
      t,
      unresolved,
    );
    expect(said).toContain("betaFlowDehydrationNo");
    expect(said).toContain("betaFlowRfAshingNo");
  });
});

describe("what a photolithography recipe publishes", () => {
  const schema = detailsWriteSchema("photo_recipe");

  it("names the owner's seven, in the order he names them", () => {
    expect(detailFieldsOf("photo_recipe").map((field) => field.key)).toEqual([
      "resist",
      "developer",
      LITHO_DEVELOP_KEY,
      PHOTO_DOSE_KEY,
      PEB_KEYS.answer,
      PEB_KEYS.temperature,
      PEB_KEYS.duration,
    ]);
  });

  /**
   * 안 함 CARRIES NO FIGURES, which is `resist`'s hard bake rule one catalog
   * over: an entry saying the bake does not happen and carrying 110 °C is two
   * answers to one question, and the step would read the first and shut the
   * boxes over the second.
   */
  it("takes an answer with both figures and refuses 안 함 with either", () => {
    expect(
      schema.safeParse({ [PEB_KEYS.answer]: "yes", [PEB_KEYS.temperature]: 110, [PEB_KEYS.duration]: 90 })
        .success,
    ).toBe(true);
    expect(schema.safeParse({ [PEB_KEYS.answer]: "no" }).success).toBe(true);
    // A figure with no answer beside it, which is the ordinary half-filled entry
    // every field in this table is partial for.
    expect(schema.safeParse({ [PEB_KEYS.temperature]: 110 }).success).toBe(true);
    expect(schema.safeParse({ [PEB_KEYS.answer]: "no", [PEB_KEYS.temperature]: 110 }).success).toBe(
      false,
    );
    expect(schema.safeParse({ [PEB_KEYS.answer]: "no", [PEB_KEYS.duration]: 90 }).success).toBe(false);
    expect(schema.safeParse({ [PEB_KEYS.answer]: "maybe" }).success).toBe(false);
  });

  /** The photolitho step's own bounds, held here rather than trusted, for the e-beam recipe's reason. */
  it("holds every figure to the bound the photolithography step holds its own box to", () => {
    const step = STEP_REGISTRY.photolitho.params;
    for (const figures of [
      { [PHOTO_DOSE_KEY]: 0 },
      { [PHOTO_DOSE_KEY]: 100_001 },
      { [PEB_KEYS.temperature]: 19 },
      { [PEB_KEYS.temperature]: 401 },
      { [PEB_KEYS.duration]: 0 },
      { [PEB_KEYS.duration]: 3_601 },
      { [PEB_KEYS.duration]: 90.5 },
      { [LITHO_DEVELOP_KEY]: 3_601 },
    ]) {
      const said = JSON.stringify(figures);
      expect(schema.safeParse({ [PEB_KEYS.answer]: "yes", ...figures }).success, said).toBe(false);
      expect(
        step.safeParse({ [PHOTO_DOSE_KEY]: 180, exposedLayers: undefined, ...figures }).success,
        said,
      ).toBe(false);
    }
    const legal = {
      [PHOTO_DOSE_KEY]: 100_000,
      [PEB_KEYS.temperature]: 20,
      [PEB_KEYS.duration]: 3_600,
      [LITHO_DEVELOP_KEY]: 3_600,
    };
    expect(schema.safeParse({ [PEB_KEYS.answer]: "yes", ...legal }).success).toBe(true);
    expect(step.safeParse({ ...legal, [PEB_KEYS.answer]: "yes" }).success).toBe(true);
  });

  /** A stored answer no version of this code wrote is dropped rather than making the row unreadable, which is the resist's class one catalog over. */
  it("drops an unlisted stored answer and keeps the figures", () => {
    expect(
      readStoredDetails("photo_recipe", {
        [PEB_KEYS.answer]: "sometimes",
        [PEB_KEYS.temperature]: 110,
      }),
    ).toEqual({ [PEB_KEYS.answer]: undefined, [PEB_KEYS.temperature]: 110 });
  });
});

/**
 * The three the bake is, and what the step's own gate does with each answer.
 *
 * PEB 여부를 먼저 선택하고, 예를 선택하면 온도와 시간을 설정할 수 있도록 하는걸로.
 * The recipe publishes the answer as well as the figures, which is what makes
 * this a pair of behaviours rather than one: a recipe that says 함 opens the two
 * boxes with its figures in them, and a recipe that says 안 함 shuts them, and
 * the figures then fall off the row because the pane stores what it offers.
 */
describe("the bake a photolithography recipe seeds and the gate over it", () => {
  const baked = {
    id: 21,
    details: {
      [LITHO_DEVELOP_KEY]: 45,
      [PHOTO_DOSE_KEY]: 180,
      [PEB_KEYS.answer]: "yes",
      [PEB_KEYS.temperature]: 110,
      [PEB_KEYS.duration]: 90,
    } as CatalogDetails,
  };
  /** The other half of the owner's two cases, and the one the write guard holds to carrying no figures. */
  const unbaked = {
    id: 22,
    details: {
      [LITHO_DEVELOP_KEY]: 45,
      [PHOTO_DOSE_KEY]: 180,
      [PEB_KEYS.answer]: "no",
    } as CatalogDetails,
  };
  const recipes = [baked, unbaked];
  /** Neither recipe names a material, so the offered lists are not reached and the empty map says so. */
  const offered = {};

  it("seeds all three when the recipe says the bake happened, and the gate then draws the pair", () => {
    const seed = recipeSeedOf("photolitho", recipes, baked.id, offered);
    expect(seed?.params).toEqual({
      [LITHO_DEVELOP_KEY]: 45,
      [PHOTO_DOSE_KEY]: 180,
      [PEB_KEYS.answer]: "yes",
      [PEB_KEYS.temperature]: 110,
      [PEB_KEYS.duration]: 90,
    });
    for (const key of [PEB_KEYS.temperature, PEB_KEYS.duration]) {
      expect(offersParam("photolitho", key, seed?.params ?? {}), key).toBe(true);
    }
  });

  /**
   * THE ANSWER TRAVELS AND THE FIGURES DO NOT, AND THE GATE IS WHY IT MATTERS.
   * A designer who had typed 130 °C and then picks this recipe gets the answer
   * written over theirs, the two boxes withheld, and both figures dropped from
   * what a save stores, which is `offersParam` being the filter `wireOf` runs.
   * Without the answer in the seed, the recipe's 안 함 would be a claim the step
   * never heard and the pane would go on offering the pair.
   */
  it("shuts the pair when the recipe says the bake did not happen", () => {
    const seed = recipeSeedOf("photolitho", recipes, unbaked.id, offered);
    expect(seed?.params[PEB_KEYS.answer]).toBe("no");
    expect(seed?.params[PEB_KEYS.temperature]).toBeUndefined();
    expect(seed?.params[PEB_KEYS.duration]).toBeUndefined();

    // What the pane holds after the pick, which is the designer's own figures
    // still in the draft under the recipe's answer.
    const afterPick = { ...seed?.params, [PEB_KEYS.temperature]: 130, [PEB_KEYS.duration]: 60 };
    for (const key of [PEB_KEYS.temperature, PEB_KEYS.duration]) {
      expect(offersParam("photolitho", key, afterPick), key).toBe(false);
    }
    // And what a save stores, which is the same filter the pane runs over its
    // draft: a figure whose box the step withholds does not reach the row.
    const stored = Object.keys(afterPick).filter((key) => offersParam("photolitho", key, afterPick));
    expect(stored.sort()).toEqual([LITHO_DEVELOP_KEY, PEB_KEYS.answer, PHOTO_DOSE_KEY].sort());
  });

  /** A recipe that has not answered withholds the pair too, which is `shownOn` rather than `hiddenOn`: silence is not the claim that the bake happened. */
  it("withholds the pair for a recipe that answers nothing", () => {
    const seed = recipeSeedOf("photolitho", [{ id: 23, details: {} }], 23, offered);
    expect(seed).toEqual({ materials: {}, params: {} });
    expect(offersParam("photolitho", PEB_KEYS.temperature, seed?.params ?? {})).toBe(false);
  });
});

/**
 * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터, as the
 * eight boxes a coating pick now fills in.
 *
 * THE SEED IS WHAT MAKES THE OWNERSHIP TRUE AND IT WAS THE MISSING HALF.
 * `recipeOwnershipOf` already reported all eight as the recipe's, so an edit to
 * one dropped the recipe's name, while the pick copied none of them: measured on
 * the running app, a step naming a recipe that publishes 예, 180 °C and 300 s
 * stored `dehydrationBake: "no"`, and the designer who corrected the box to
 * agree with the recipe was the one who dropped its name.
 *
 * The gate pair below is the photolithography bake's block one process back,
 * asked twice because this step has two independent questions where that one has
 * one. Made-up figures throughout, for the reason the e-beam block says.
 */
describe("the conditions a picked coating recipe seeds and the gates over them", () => {
  const treated = {
    id: 31,
    details: {
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 180,
      [DEHYDRATION_KEYS.duration]: 300,
      [RF_ASHING_KEYS.answer]: "yes",
      [RF_ASHING_KEYS.power]: 100,
      [RF_ASHING_KEYS.oxygen]: 50,
      [RF_ASHING_KEYS.pressure]: 300,
      [RF_ASHING_KEYS.duration]: 60,
      [RECIPE_STAGES_KEY]: [{ resist: listedChoice(3), rpm: 4_000 }],
    } as CatalogDetails,
  };
  /** Baked and not ashed, which is the independence the schema states by carrying two refinements rather than one. */
  const bakedOnly = {
    id: 32,
    details: {
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 150,
      [DEHYDRATION_KEYS.duration]: 600,
      [RF_ASHING_KEYS.answer]: "no",
    } as CatalogDetails,
  };
  /** A recipe the manager has named and not filled in, which is the one that must not write 아니오 into a step. */
  const silent = { id: 33, details: {} as CatalogDetails };
  const recipes = [treated, bakedOnly, silent];
  /** The stage's resist is the only listed answer any of these name, and a coating recipe publishes no `choice` box, so the seed never reaches this map. */
  const offered = { resist: [{ id: 3 }] };

  it("fills in all eight and leaves the sequence to its own reader", () => {
    const seed = recipeSeedOf("resist_coating", recipes, treated.id, offered);
    expect(seed?.params).toEqual({
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 180,
      [DEHYDRATION_KEYS.duration]: 300,
      [RF_ASHING_KEYS.answer]: "yes",
      [RF_ASHING_KEYS.power]: 100,
      [RF_ASHING_KEYS.oxygen]: 50,
      [RF_ASHING_KEYS.pressure]: 300,
      [RF_ASHING_KEYS.duration]: 60,
    });
    expect(seed?.materials).toEqual({});
    // One value, one writer. The stages travel with the same pick through
    // `recipeStagesForStep`, which is what tells a recipe publishing none from a
    // step nobody has picked for, so this walk does not write them a second time.
    expect(seed?.params[RECIPE_STAGES_KEY]).toBeUndefined();
    expect(recipeStagesForStep("resist_coating", recipes, treated.id)).toEqual(
      treated.details[RECIPE_STAGES_KEY],
    );
    // And the six figure boxes are on the form, because the two answers travelled
    // with them. A seed of figures alone would be numbers in boxes nobody draws.
    for (const key of [
      DEHYDRATION_KEYS.temperature,
      DEHYDRATION_KEYS.duration,
      RF_ASHING_KEYS.power,
      RF_ASHING_KEYS.oxygen,
      RF_ASHING_KEYS.pressure,
      RF_ASHING_KEYS.duration,
    ]) {
      expect(offersParam("resist_coating", key, seed?.params ?? {}), key).toBe(true);
    }
  });

  /**
   * TWO QUESTIONS AND NOT ONE, which the schema's own pair of refinements says
   * and this is the behaviour of: a procedure that bakes the chip and does not
   * ash it opens three boxes and shuts four, and the designer's own ashing
   * figures then fall off the row because the pane stores what it offers.
   */
  it("opens one question's boxes and shuts the other's, per the recipe's answers", () => {
    const seed = recipeSeedOf("resist_coating", recipes, bakedOnly.id, offered);
    expect(seed?.params).toEqual({
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 150,
      [DEHYDRATION_KEYS.duration]: 600,
      [RF_ASHING_KEYS.answer]: "no",
    });
    const afterPick = { ...seed?.params, [RF_ASHING_KEYS.power]: 80, [RF_ASHING_KEYS.duration]: 30 };
    expect(offersParam("resist_coating", DEHYDRATION_KEYS.temperature, afterPick)).toBe(true);
    expect(offersParam("resist_coating", RF_ASHING_KEYS.power, afterPick)).toBe(false);
    const stored = Object.keys(afterPick).filter((key) =>
      offersParam("resist_coating", key, afterPick),
    );
    expect(stored.sort()).toEqual(
      [
        DEHYDRATION_KEYS.answer,
        DEHYDRATION_KEYS.temperature,
        DEHYDRATION_KEYS.duration,
        RF_ASHING_KEYS.answer,
      ].sort(),
    );
  });

  /**
   * 안 적혀 있다 AND 아니오 ARE DIFFERENT ANSWERS, which is where a seed that
   * defaulted would do the damage this unit is about in the other direction: a
   * recipe nobody has filled in would assert that no chip is ever baked, over a
   * step where a designer had already written 예 and the figures.
   */
  it("touches none of the eight for a recipe that publishes nothing", () => {
    const seed = recipeSeedOf("resist_coating", recipes, silent.id, offered);
    expect(seed).toEqual({ params: {}, materials: {} });
    const typed = {
      [DEHYDRATION_KEYS.answer]: "yes",
      [DEHYDRATION_KEYS.temperature]: 120,
      [RF_ASHING_KEYS.answer]: "yes",
    };
    expect({ ...typed, ...seed?.params }).toEqual(typed);
  });

  /**
   * WHAT THE WIDENING DID NOT CHANGE, measured per recipe kind rather than
   * argued: the three other stage recipes publish nothing this walk copies, so a
   * pick on them is the two readers it always was.
   *
   * A deposition's method is the one value that looked like it would move. It is
   * `recipeVariantForStep`'s, so it is skipped here and asserted there, which is
   * what keeps one value to one writer.
   */
  it("copies nothing new onto a cleaning, a deposition or a polish", () => {
    const stages = [{ id: 41, details: { [RECIPE_STAGES_KEY]: [{ metal: listedChoice(5) }] } }];
    for (const stepType of ["cleaning", "metal_deposition", "cmp"] as const) {
      const published = [
        { id: 41, details: { ...stages[0].details, method: "sputter" } as CatalogDetails },
      ];
      expect(recipeSeedOf(stepType, published, 41, {}), stepType).toEqual({
        params: {},
        materials: {},
      });
    }
    expect(recipeVariantForStep("metal_deposition", stages, 41)).toBeNull();
    expect(
      recipeVariantForStep(
        "metal_deposition",
        [{ id: 41, details: { method: "sputter" } as CatalogDetails }],
        41,
      ),
    ).toEqual({ key: "method", value: "sputter" });
  });
});

/**
 * D341. What the admin catalog's server component has to resolve before its
 * stage card can say which boxes a stage draws.
 *
 * The listing is the only argument, which is the property worth asserting:
 * deleting an entry a recipe's stage names archives it, so it leaves the
 * listing's own catalog and stays inside a recipe entry's `details_json` on
 * that same listing. Everything below is one list read against itself.
 */
describe("the rows a listing's recipes name and the listing no longer offers", () => {
  const empty = Object.fromEntries(
    CATALOG_KEYS.map((key) => [key, [] as { id: number; details: CatalogDetails }[]]),
  ) as Record<CatalogKey, { id: number; details: CatalogDetails }[]>;

  function coating(
    stages: readonly Readonly<Record<string, unknown>>[],
    resists: readonly number[],
  ) {
    return {
      ...empty,
      resist: resists.map((id) => ({ id, details: {} as CatalogDetails })),
      coating_recipe: [{ id: 90, details: { [RECIPE_STAGES_KEY]: stages } as CatalogDetails }],
    };
  }

  it("names the withdrawn entry a recipe's stage still holds", () => {
    const listing = coating([{ resist: listedChoice(7) }], []);
    expect(unofferedStageIds(listing)).toEqual([7]);
  });

  it("leaves out an entry the listing still offers, because `offered` already resolves it", () => {
    const listing = coating([{ resist: listedChoice(7) }], [7]);
    expect(unofferedStageIds(listing)).toEqual([]);
  });

  /** The two answers that name no row. A free name was never on a list and a blank box is nobody having answered. */
  it("names nothing for a typed answer or an empty stage", () => {
    expect(unofferedStageIds(coating([{ resist: typedChoice("손으로 적은 보호제") }], []))).toEqual(
      [],
    );
    expect(unofferedStageIds(coating([{}], []))).toEqual([]);
  });

  /** One id however many stages hold it, because the caller feeds this to `resolveOptions` under a cap. */
  it("names a withdrawn entry once however many stages hold it", () => {
    const listing = coating(
      [{ resist: listedChoice(7) }, { resist: listedChoice(7) }, { resist: listedChoice(8) }],
      [],
    );
    expect([...unofferedStageIds(listing)].sort()).toEqual([7, 8]);
  });

  /**
   * A figure that happens to equal an id is not an id, which is the same
   * narrowing `OPTION_REFERENCE_SOURCES` makes with `nesting: "params"`: a
   * recipe's stage holds rpm and degrees beside its choices.
   */
  it("reads only the stage's own catalog boxes and never a figure beside them", () => {
    expect(unofferedStageIds(coating([{ rpm: 3000, softBakeC: 110 }], []))).toEqual([]);
  });

  /**
   * A vocabulary catalog publishes no stages, so nothing in one can name
   * anything, and a recipe whose stages name some other catalog does not read a
   * `resist` key. Both halves are the registry's answer rather than a list here,
   * so a fifth recipe kind arrives already covered.
   */
  it("reads a stage list under every recipe catalog and under no other", () => {
    const answering = CATALOG_KEYS.filter(
      (catalogKey) =>
        unofferedStageIds({
          ...empty,
          [catalogKey]: [
            {
              id: 90,
              details: { [RECIPE_STAGES_KEY]: [{ resist: listedChoice(7) }] } as CatalogDetails,
            },
          ],
        }).length > 0,
    );
    const coatsAResist = CATALOG_KEYS.filter((catalogKey) => {
      const stepType = stepTypeOfRecipe(catalogKey);
      return stepType !== null && stageMaterialsOf(stepType).includes("resist");
    });
    expect(answering).toEqual(coatsAResist);
    expect(coatsAResist).toEqual(["coating_recipe"]);
  });
});

/**
 * D347. The same question one layer up: what the admin catalog has to resolve
 * before a recipe's OWN vocabulary box can say what it holds.
 *
 * The same property the stage walk asserts, over the other table. An exposure
 * recipe publishes its resist and its developer as top-level `choice` fields of
 * `CATALOG_DETAIL_FIELDS`, so deleting one of those archives it, it leaves the
 * listing's own catalog, and it stays inside that recipe's `details_json` on
 * that same listing. One list read against itself again.
 */
describe("the rows a listing's recipes name in their own boxes and the listing no longer offers", () => {
  const empty = Object.fromEntries(
    CATALOG_KEYS.map((key) => [key, [] as { id: number; details: CatalogDetails }[]]),
  ) as Record<CatalogKey, { id: number; details: CatalogDetails }[]>;

  function exposure(details: CatalogDetails, resists: readonly number[]) {
    return {
      ...empty,
      resist: resists.map((id) => ({ id, details: {} as CatalogDetails })),
      ebeam_recipe: [{ id: 90, details }],
    };
  }

  it("names the withdrawn entry a recipe's own box still holds", () => {
    expect(unofferedChoiceIds(exposure({ resist: listedChoice(7) }, []))).toEqual([7]);
  });

  it("leaves out an entry the listing still offers, because `offered` already resolves it", () => {
    expect(unofferedChoiceIds(exposure({ resist: listedChoice(7) }, [7]))).toEqual([]);
  });

  /** The two answers that name no row. A free name was never on a list and an empty box is nobody having answered. */
  it("names nothing for a typed answer or an unanswered box", () => {
    expect(unofferedChoiceIds(exposure({ resist: typedChoice("손으로 적은 레지스트") }, []))).toEqual(
      [],
    );
    expect(unofferedChoiceIds(exposure({}, []))).toEqual([]);
  });

  /** One id however many recipes hold it, because the caller feeds this to `resolveOptions` under a cap. */
  it("names a withdrawn entry once however many recipes hold it", () => {
    const listing = {
      ...empty,
      ebeam_recipe: [
        { id: 90, details: { resist: listedChoice(7) } as CatalogDetails },
        { id: 91, details: { resist: listedChoice(7), developer: listedChoice(8) } as CatalogDetails },
      ],
    };
    expect([...unofferedChoiceIds(listing)].sort()).toEqual([7, 8]);
  });

  /**
   * A figure that happens to equal an id is not an id, which is the narrowing
   * `OPTION_REFERENCE_SOURCES` makes with `nesting: "params"`: an exposure
   * recipe holds a develop time and a dose beside its two choices.
   */
  it("reads only the entry's own choice boxes and never a figure beside them", () => {
    expect(
      unofferedChoiceIds(exposure({ [LITHO_DEVELOP_KEY]: 7, [EXPOSURE_DOSE_KEY]: 8 }, [])),
    ).toEqual([]);
  });

  /**
   * Every catalog whose field table has a `choice` box and no other, which is
   * the field table's answer rather than a list here, so the next recipe kind
   * that publishes a material arrives already covered.
   */
  it("reads a top-level choice under every catalog whose field table has one", () => {
    const answering = CATALOG_KEYS.filter(
      (catalogKey) =>
        unofferedChoiceIds({
          ...empty,
          [catalogKey]: [{ id: 90, details: { resist: listedChoice(7) } as CatalogDetails }],
        }).length > 0,
    );
    const publishing = CATALOG_KEYS.filter((catalogKey) =>
      detailFieldsOf(catalogKey).some((field) => field.kind === "choice" && field.key === "resist"),
    );
    expect(answering).toEqual(publishing);
    expect(publishing).toEqual(["ebeam_recipe", "photo_recipe"]);
  });

  /**
   * THE TWO WALKS ARE DISJOINT OVER THIS LISTING AND THE PAGE RELIES ON THAT
   * BEING FINE EITHER WAY. A recipe names a row in a stage or in a box of its
   * own, and no catalog today has both, but an id both reach is a legal state
   * that costs nothing: the page concatenates the two and `resolveOptions`
   * returns a Map, so a row named twice is one option.
   */
  it("answers for an entry's own box where the stage walk answers for nothing", () => {
    const listing = exposure({ resist: listedChoice(7) }, []);
    expect(unofferedChoiceIds(listing)).toEqual([7]);
    expect(unofferedStageIds(listing)).toEqual([]);
  });
});
