import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import MaterialPicker from "@/app/(beta)/chips/[id]/MaterialPicker";
import { listedChoice, type Choice } from "./choice";
import { unnamedRecipeAnswerOf } from "./recipe-ownership";
import { recipeChoiceCatalogOf, STEP_TYPES, type StepType } from "./step-registry";

/**
 * WHAT THE EMPTY OPTION OF A RECIPE BOX IS CALLED, READ OFF THE OPTION.
 *
 * The defect this file exists for is an option that renamed itself as a result
 * of being picked. Measured on chip 5's cleaning step: the box held 표준 피라냐
 * 세정, the empty option read 선택 안 함, and picking it left that same
 * `<option value="">` reading 직접입력 and selected. Nothing in the gates could
 * see it, because every reader of the distinction agreed with itself; what
 * disagreed was the option's name before the pick and after it.
 *
 * SO THE CLAIM HERE IS A PAIR OF RENDERS AND NOT A RETURN VALUE. The option is
 * what a designer clicks, so what it says is the behaviour, and the two states
 * are one gesture apart: 선택 안 함은 아무것도 복사하지 않고 아무것도 지우지
 * 않는다, so picking it takes the name out of the materials bag and leaves the
 * parameters exactly as they were. That is the second render below, built by
 * dropping one key.
 *
 * jsdom AS A LIBRARY AND `node` AS THE ENVIRONMENT, which field-render.test.tsx
 * measured and argued: vitest resolves an environment package relative to its
 * own install, so the per-file pragma dies under a worktree running the main
 * checkout's binary, and building the document here runs under either.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

/** The option list of one box, as a reader gets it with the dropdown open. */
function optionsOf(document: Document, catalogKey: string): readonly string[] {
  const select = document.querySelector(`select[name="material_${catalogKey}"]`);
  if (select === null) throw new Error(`no box for ${catalogKey}`);
  return [...select.querySelectorAll("option")].map(
    (option) => `${option.getAttribute("value") ?? ""}=${option.textContent}`,
  );
}

/**
 * What the box is sitting on, which is the half of the state no option label
 * carries.
 *
 * Read off the option and not off the select, because React renders a
 * controlled select's value as `selected` on the option that matches and writes
 * no `value` attribute at all. A reader of the attribute answers `""` for every
 * state, which is a claim that passes on the defect.
 */
function selectionOf(document: Document, catalogKey: string): string {
  const select = document.querySelector(`select[name="material_${catalogKey}"]`);
  if (select === null) throw new Error(`no box for ${catalogKey}`);
  const on = [...select.querySelectorAll("option")].filter((option) => option.hasAttribute("selected"));
  if (on.length !== 1) throw new Error(`${catalogKey} has ${on.length} options selected`);
  return on[0].getAttribute("value") ?? "";
}

function pickerFor(
  stepType: StepType,
  chosen: Readonly<Record<string, Choice>>,
  params: Readonly<Record<string, unknown>>,
): Document {
  return documentOf(
    <MaterialPicker
      stepType={stepType}
      chosen={chosen}
      recorded={{}}
      recordedInParams={{}}
      offered={{
        cleaning_recipe: [
          { id: 31, label: "표준 피라냐 세정", labelEn: null, pairedResistIds: [], details: {}, spinCurve: null, imageFileId: null },
        ],
        photo_recipe: [
          { id: 44, label: "표준 포토", labelEn: null, pairedResistIds: [], details: {}, spinCurve: null, imageFileId: null },
        ],
      }}
      params={params}
      editable
      busy={false}
      onPick={() => {}}
      onSetParam={() => {}}
    />,
  );
}

/** The one stage a cleaning recipe's pick writes, which is the whole of what that step owns. */
const STAGES = [{ cleaning_chemistry: listedChoice(7), durationMin: 10 }];

describe("the recipe box a cleaning step draws", () => {
  /**
   * A BOX COUNT FIRST, because every claim below passes on a document with
   * nothing in it, and a render that lost its boxes to a failed import is
   * exactly the shape that produces one.
   */
  it("draws one box, which is the recipe box", () => {
    const document = pickerFor("cleaning", {}, {});
    expect([...document.querySelectorAll("select")].map((box) => box.getAttribute("name"))).toEqual([
      "material_cleaning_recipe",
    ]);
  });

  it("calls the empty option 선택 안 함 on a step with nothing written in it", () => {
    expect(optionsOf(pickerFor("cleaning", {}, {}), "cleaning_recipe")).toEqual([
      "=선택 안 함",
      "31=표준 피라냐 세정",
    ]);
  });

  it("calls it 직접입력 once the values that recipe would have filled are written", () => {
    expect(optionsOf(pickerFor("cleaning", {}, { stages: STAGES }), "cleaning_recipe")).toEqual([
      "=직접입력",
      "31=표준 피라냐 세정",
    ]);
  });

  /**
   * THE DEFECT, AS THE TWO RENDERS ONE GESTURE APART.
   *
   * The box holds a recipe over the values it seeded, which is every step that
   * ever picked one. Picking the empty option drops the name and keeps the
   * values, so the second render is the first with one key gone, and a reader
   * who clicked an option named 선택 안 함 used to be left looking at 직접입력.
   */
  it("does not rename the empty option as a result of its being picked", () => {
    const named = pickerFor("cleaning", { cleaning_recipe: listedChoice(31) }, { stages: STAGES });
    const picked = pickerFor("cleaning", {}, { stages: STAGES });
    expect(selectionOf(named, "cleaning_recipe")).toBe("31");
    expect(selectionOf(picked, "cleaning_recipe")).toBe("");
    expect(optionsOf(named, "cleaning_recipe")).toEqual(optionsOf(picked, "cleaning_recipe"));
    expect(optionsOf(named, "cleaning_recipe")).toEqual(["=직접입력", "31=표준 피라냐 세정"]);
  });
});

/**
 * 704f7c7'S PROPERTY, WHICH IS THE ONE A CARELESS FIX HERE BREAKS.
 *
 * Deleting the derivation would stop the rename and would put that commit's
 * defect back: `peb` is one of the seven slots the photo recipe owns and it is
 * also the step's first question, because GATED_BY reads it to decide whether
 * the two bake figures exist. So the owner's own order of work, PEB 여부를 먼저
 * 선택하고, reaches a step whose every recipe-filled box is blank, and that step
 * must not claim to have answered anything. Held at the box a designer reads
 * rather than only at the reader behind it.
 */
describe("a photolitho step that has answered only its gate", () => {
  it("still calls its recipe box's empty option 선택 안 함", () => {
    const document = pickerFor("photolitho", {}, { peb: "no" });
    expect(optionsOf(document, "photo_recipe")).toEqual(["=선택 안 함", "44=표준 포토"]);
  });

  it("calls it 직접입력 only once every box the step is asking for is written", () => {
    const answered = pickerFor(
      "photolitho",
      { resist: listedChoice(4), developer: listedChoice(6) },
      { peb: "no", developS: 60, exposureMjCm2: 120 },
    );
    expect(optionsOf(answered, "photo_recipe")).toEqual(["=직접입력", "44=표준 포토"]);
  });
});

/**
 * THE SAME CLAIM OVER ALL SIX, AT THE READER RATHER THAN AT THE BOX.
 *
 * The two renders above are the cleaning step's, and five other step types draw
 * a recipe box whose option says the same two things. A name in the materials
 * bag may not move this answer for any of them, which is what makes the option's
 * name a fixed point of picking it rather than a property of one step type.
 */
describe("what every recipe box's empty option reads", () => {
  const WITH_RECIPES = STEP_TYPES.filter((type) => recipeChoiceCatalogOf(type) !== null);

  it("finds the six step types that draw one", () => {
    expect(WITH_RECIPES.length).toBe(6);
  });

  it("is the same whether or not a recipe is named in it", () => {
    const moved = WITH_RECIPES.flatMap((type) => {
      const catalogKey = recipeChoiceCatalogOf(type);
      if (catalogKey === null) return [];
      /* Both value states, because the two readings are what could differ and a
         sweep over one of them would pass on either. */
      return [{}, { stages: STAGES, peb: "no", developS: 60 }].flatMap((params) => {
        const unnamed = unnamedRecipeAnswerOf(type, {}, params);
        const named = unnamedRecipeAnswerOf(type, { [catalogKey]: listedChoice(31) }, params);
        return named === unnamed ? [] : [`${type}: ${unnamed} becomes ${named} under a name`];
      });
    });
    expect(moved).toEqual([]);
  });
});
