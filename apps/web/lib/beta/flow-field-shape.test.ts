import { describe, expect, it } from "vitest";
import { fieldsAt, fieldsOf, gatedBoxesOf, qualifierOf, stageFieldsOf } from "./flow-fields";
import { STEP_TYPES, pickedCatalogsOf, type StepType } from "./step-registry";

/**
 * Every box the step-editing form draws, for all eleven step types and for every
 * answer their gates take, as one block of text.
 *
 * ONE ASSERTION FOR A WHOLE SURFACE, which is what the position round needed and
 * what no per-case test could give it. Moving the three axes onto `RenderField`
 * touched the field table, both of the pane's readers of it and the type every
 * one of them returns, and the one thing that had to stay true was that the form
 * asks for the same boxes in the same order. Twelve tests each holding one case
 * prove twelve cases; this holds the set, the order, the kinds, the catalog
 * pairings and the gate arms at once, and prints the one line that moved.
 *
 * THE BAGS ARE THE PRODUCT OF EVERY GATE'S ANSWERS AND NOT ONE REPRESENTATIVE
 * BAG, including the unanswered arm of each, because three of the five readers
 * take the parameters and the etch reads two gates conjunctively. Thirty-three
 * bags across the eleven types, which is what makes the empty diff mean
 * something: an etch bag answering only the mask type leaves the bake figures
 * off, and a test that drove only `EVERY_BOX_OFFERED` would have reported them
 * drawn nowhere either way.
 *
 * IT IS A RECORD AND NOT A RULE, so a change the owner asks for shows up here as
 * a diff to read rather than as a failure to work around. A line that moves on
 * purpose is this literal being edited in the same commit, which is the review
 * the position round wanted. The third pack's own `above` lines are here for
 * that reason and were not: while nothing declared `aboveStages` they would have
 * been thirty-two empty lines, and the unit that moved the coat's eight boxes
 * into it would have had a record with nowhere for them to appear.
 */
const EXPECTED = `## chip_prep
every | chipWidthMm:decimal chipHeightMm:decimal substrateThicknessUm:decimal
beside substrate | -
lead {} | -
above {} | -
pack {} | chipWidthMm:decimal chipHeightMm:decimal substrateThicknessUm:decimal
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## cleaning
every | stages:recipeStages
beside cleaning_recipe | -
lead {} | -
above {} | -
pack {} | stages:recipeStages
stage null | temperatureC:decimal durationMin:decimal ultrasonic:flag ratioText:phrase
stage ebeam | temperatureC:decimal durationMin:decimal ultrasonic:flag ratioText:phrase
stage sputter | temperatureC:decimal durationMin:decimal ultrasonic:flag ratioText:phrase
stage protectant | temperatureC:decimal durationMin:decimal ultrasonic:flag ratioText:phrase
## resist_coating
every | dehydrationBake:pick dehydrationBakeC:decimal dehydrationBakeS:integer rfAshing:pick rfAshingW:decimal rfAshingO2Sccm:decimal rfAshingMtorr:decimal rfAshingS:integer stages:recipeStages
beside coating_recipe | -
gate dehydrationBake | params: dehydrationBakeC dehydrationBakeS | catalogs: -
gate rfAshing | params: rfAshingW rfAshingO2Sccm rfAshingMtorr rfAshingS | catalogs: -
lead dehydrationBake=yes,rfAshing=yes | -
above dehydrationBake=yes,rfAshing=yes | dehydrationBake:pick dehydrationBakeC:decimal dehydrationBakeS:integer rfAshing:pick rfAshingW:decimal rfAshingO2Sccm:decimal rfAshingMtorr:decimal rfAshingS:integer
pack dehydrationBake=yes,rfAshing=yes | stages:recipeStages
lead dehydrationBake=yes,rfAshing=no | -
above dehydrationBake=yes,rfAshing=no | dehydrationBake:pick dehydrationBakeC:decimal dehydrationBakeS:integer rfAshing:pick
pack dehydrationBake=yes,rfAshing=no | stages:recipeStages
lead dehydrationBake=yes | -
above dehydrationBake=yes | dehydrationBake:pick dehydrationBakeC:decimal dehydrationBakeS:integer rfAshing:pick
pack dehydrationBake=yes | stages:recipeStages
lead dehydrationBake=no,rfAshing=yes | -
above dehydrationBake=no,rfAshing=yes | dehydrationBake:pick rfAshing:pick rfAshingW:decimal rfAshingO2Sccm:decimal rfAshingMtorr:decimal rfAshingS:integer
pack dehydrationBake=no,rfAshing=yes | stages:recipeStages
lead dehydrationBake=no,rfAshing=no | -
above dehydrationBake=no,rfAshing=no | dehydrationBake:pick rfAshing:pick
pack dehydrationBake=no,rfAshing=no | stages:recipeStages
lead dehydrationBake=no | -
above dehydrationBake=no | dehydrationBake:pick rfAshing:pick
pack dehydrationBake=no | stages:recipeStages
lead rfAshing=yes | -
above rfAshing=yes | dehydrationBake:pick rfAshing:pick rfAshingW:decimal rfAshingO2Sccm:decimal rfAshingMtorr:decimal rfAshingS:integer
pack rfAshing=yes | stages:recipeStages
lead rfAshing=no | -
above rfAshing=no | dehydrationBake:pick rfAshing:pick
pack rfAshing=no | stages:recipeStages
lead {} | -
above {} | dehydrationBake:pick rfAshing:pick
pack {} | stages:recipeStages
stage null | rpm:integer accelRpmPerS:integer durationS:integer softBakeC:decimal softBakeS:integer thicknessNm:decimal
stage ebeam | rpm:integer accelRpmPerS:integer durationS:integer softBakeC:decimal softBakeS:integer thicknessNm:decimal
stage sputter | rpm:integer accelRpmPerS:integer durationS:integer softBakeC:decimal softBakeS:integer thicknessNm:decimal
stage protectant | rpm:integer accelRpmPerS:integer durationS:integer softBakeC:decimal softBakeS:integer
## ebeam_litho
every | exposures:exposureGroups beamCurrentNa:decimal developS:integer alignment:pick alignMarks:alignMarks
beside ebeam_recipe | -
beside resist | -
beside developer | developS:integer
gate alignment | params: alignMarks | catalogs: -
lead alignment=aligned | -
above alignment=aligned | -
pack alignment=aligned | exposures:exposureGroups beamCurrentNa:decimal alignment:pick alignMarks:alignMarks
lead alignment=plain | -
above alignment=plain | -
pack alignment=plain | exposures:exposureGroups beamCurrentNa:decimal alignment:pick
lead {} | -
above {} | -
pack {} | exposures:exposureGroups beamCurrentNa:decimal alignment:pick
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## etch
every | maskType:pick hardBake:pick hardBakeC:decimal hardBakeS:integer resistThicknessNm:decimal hardMaskThicknessNm:decimal durationS:integer targetFilm:choice
beside resist | resistThicknessNm:decimal
beside film | hardMaskThicknessNm:decimal
beside etch_chemistry | targetFilm:choice
gate maskType | params: resistThicknessNm hardBake hardBakeC hardBakeS hardMaskThicknessNm | catalogs: resist film
gate hardBake | params: hardBakeC hardBakeS | catalogs: -
lead maskType=resist,hardBake=yes | maskType:pick hardBake:pick hardBakeC:decimal hardBakeS:integer
above maskType=resist,hardBake=yes | -
pack maskType=resist,hardBake=yes | durationS:integer
lead maskType=resist,hardBake=no | maskType:pick hardBake:pick
above maskType=resist,hardBake=no | -
pack maskType=resist,hardBake=no | durationS:integer
lead maskType=resist | maskType:pick hardBake:pick
above maskType=resist | -
pack maskType=resist | durationS:integer
lead maskType=hardmask,hardBake=yes | maskType:pick
above maskType=hardmask,hardBake=yes | -
pack maskType=hardmask,hardBake=yes | durationS:integer
lead maskType=hardmask,hardBake=no | maskType:pick
above maskType=hardmask,hardBake=no | -
pack maskType=hardmask,hardBake=no | durationS:integer
lead maskType=hardmask | maskType:pick
above maskType=hardmask | -
pack maskType=hardmask | durationS:integer
lead hardBake=yes | maskType:pick
above hardBake=yes | -
pack hardBake=yes | durationS:integer
lead hardBake=no | maskType:pick
above hardBake=no | -
pack hardBake=no | durationS:integer
lead {} | maskType:pick
above {} | -
pack {} | durationS:integer
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## cvd
every | thicknessNm:decimal
beside film | -
lead {} | -
above {} | -
pack {} | thicknessNm:decimal
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## photolitho
every | peb:pick exposureMjCm2:decimal exposedLayers:exposureLayers pebC:decimal pebS:integer developS:integer
beside photo_recipe | -
beside resist | -
beside developer | developS:integer
gate peb | params: pebC pebS | catalogs: -
lead peb=yes | peb:pick
above peb=yes | -
pack peb=yes | exposureMjCm2:decimal exposedLayers:exposureLayers pebC:decimal pebS:integer
lead peb=no | peb:pick
above peb=no | -
pack peb=no | exposureMjCm2:decimal exposedLayers:exposureLayers
lead {} | peb:pick
above {} | -
pack {} | exposureMjCm2:decimal exposedLayers:exposureLayers
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## metal_deposition
every | kind:pick method:pick stages:recipeStages
beside cleaning_chemistry | -
beside deposition_recipe | method:pick
gate kind | params: - | catalogs: cleaning_chemistry
lead kind=liftoff | kind:pick
above kind=liftoff | -
pack kind=liftoff | stages:recipeStages
lead kind=plain | kind:pick
above kind=plain | -
pack kind=plain | stages:recipeStages
lead {} | kind:pick
above {} | -
pack {} | stages:recipeStages
stage null | -
stage ebeam | rateAPerS:decimal thicknessNm:decimal
stage sputter | powerW:decimal pressureMtorr:decimal argonSccm:decimal thicknessNm:decimal
stage protectant | -
## cmp
every | stages:recipeStages
beside polish_recipe | -
lead {} | -
above {} | -
pack {} | stages:recipeStages
stage null | durationS:integer removedNm:decimal roughnessRaNm:decimal
stage ebeam | durationS:integer removedNm:decimal roughnessRaNm:decimal
stage sputter | durationS:integer removedNm:decimal roughnessRaNm:decimal
stage protectant | durationS:integer removedNm:decimal roughnessRaNm:decimal
## dicing
every | -
lead {} | -
above {} | -
pack {} | -
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -
## custom
every | name:text quantities:quantities
lead {} | -
above {} | -
pack {} | name:text quantities:quantities
stage null | -
stage ebeam | -
stage sputter | -
stage protectant | -`;

/**
 * Every answer each step type's gates take, plus the unanswered arm of each, as
 * the product.
 *
 * Written out rather than read off `gatedBoxesOf`, because a bag built from the
 * same table the report reads would move with it and the report would then hold
 * nothing: a gate deleted from `GATED_BY` would take its own bags out of the
 * expectation and the diff would be a block that quietly vanished.
 */
const BAGS: Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>> = {
  etch: ["resist", "hardmask", "-"].flatMap((maskType) =>
    ["yes", "no", "-"].map((hardBake) => ({
      ...(maskType === "-" ? {} : { maskType }),
      ...(hardBake === "-" ? {} : { hardBake }),
    })),
  ),
  resist_coating: ["yes", "no", "-"].flatMap((dehydrationBake) =>
    ["yes", "no", "-"].map((rfAshing) => ({
      ...(dehydrationBake === "-" ? {} : { dehydrationBake }),
      ...(rfAshing === "-" ? {} : { rfAshing }),
    })),
  ),
  photolitho: ["yes", "no", "-"].map((peb) => (peb === "-" ? {} : { peb })),
  metal_deposition: ["liftoff", "plain", "-"].map((kind) => (kind === "-" ? {} : { kind })),
  ebeam_litho: ["aligned", "plain", "-"].map((alignment) =>
    alignment === "-" ? {} : { alignment },
  ),
};

/** The three a stage card can be read against: no method named, and each of the deposition's two. */
const VARIANTS: readonly (string | null)[] = [null, "ebeam", "sputter"];

function say(fields: readonly { readonly key: string; readonly kind: string }[]): string {
  return fields.length === 0 ? "-" : fields.map((field) => `${field.key}:${field.kind}`).join(" ");
}

function bagText(bag: Readonly<Record<string, unknown>>): string {
  const entries = Object.entries(bag);
  return entries.length === 0 ? "{}" : entries.map(([k, v]) => `${k}=${String(v)}`).join(",");
}

function bagsFor(stepType: StepType): readonly Readonly<Record<string, unknown>>[] {
  return BAGS[stepType] ?? [{}];
}

function report(): string {
  const lines: string[] = [];
  for (const stepType of STEP_TYPES) {
    lines.push(`## ${stepType}`);
    lines.push(`every | ${say(fieldsOf(stepType))}`);
    for (const catalogKey of pickedCatalogsOf(stepType)) {
      const beside = qualifierOf(stepType, catalogKey);
      lines.push(`beside ${catalogKey} | ${beside === null ? "-" : say([beside])}`);
    }
    for (const gate of gatedBoxesOf(stepType)) {
      const params = gate.withholds.join(" ") || "-";
      const catalogs = gate.withholdsCatalogs.join(" ") || "-";
      lines.push(`gate ${gate.key} | params: ${params} | catalogs: ${catalogs}`);
    }
    for (const bag of bagsFor(stepType)) {
      lines.push(`lead ${bagText(bag)} | ${say(fieldsAt(stepType, "aboveCatalogs", bag))}`);
      lines.push(`above ${bagText(bag)} | ${say(fieldsAt(stepType, "aboveStages", bag))}`);
      lines.push(`pack ${bagText(bag)} | ${say(fieldsAt(stepType, "pack", bag))}`);
    }
    for (const variant of VARIANTS) {
      lines.push(`stage ${variant ?? "null"} | ${say(stageFieldsOf(stepType, variant))}`);
    }
    const protectant = stageFieldsOf(stepType, null, { resist: { coatClass: "protectant" } });
    lines.push(`stage protectant | ${say(protectant)}`);
  }
  return lines.join("\n");
}

describe("the boxes the step form draws", () => {
  it("asks for the same boxes in the same order, for every step type and every gate answer", () => {
    expect(report()).toBe(EXPECTED);
  });

  /**
   * The owner's sentence, which is the one claim about the third pack the report
   * above cannot make.
   *
   * 도포 단계 위쪽, 도포 레시피 아래 섹션에 다음 옵션 추가. The report holds the
   * whole set and its order, so a box leaving this pack is a line of it to read.
   * What a hundred-and-eighty-line literal cannot say is which of the three
   * places is the owner's and that ALL EIGHT of the coat's boxes are in it. The
   * eight are two 여부 questions and the six figures they open, and splitting
   * them is the one way this requirement comes back half-delivered: the
   * questions would stand above 도포 단계 and their own answers below it. Nothing
   * in the types refuses that, so it is named here.
   */
  it("draws both of the coat's questions and all six of their figures above the stage card", () => {
    const answered = { dehydrationBake: "yes", rfAshing: "yes" };
    expect(fieldsAt("resist_coating", "aboveStages", answered).map((field) => field.key)).toEqual([
      "dehydrationBake",
      "dehydrationBakeC",
      "dehydrationBakeS",
      "rfAshing",
      "rfAshingW",
      "rfAshingO2Sccm",
      "rfAshingMtorr",
      "rfAshingS",
    ]);
    /* The stage card and nothing else, which is the other half of 도포 단계
       위쪽: a figure left in the pack would render under the card. */
    expect(fieldsAt("resist_coating", "pack", answered).map((field) => field.key)).toEqual([
      "stages",
    ]);
  });
});
