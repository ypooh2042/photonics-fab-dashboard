import type { DictKey } from "@/lib/i18n";
import {
  ETCH_FIXED_CONDITION_KEYS,
  detailFieldsOf,
  gasFlowsLine,
  hardBakeStandardOf,
  resistSelectivitiesOf,
} from "./catalog-details";
import { sameChoice, type Choice } from "./choice";
import { coatRowsOf, resistThicknessesIn, rowThicknesses } from "./measured-fields";
import {
  MASK_MATERIAL_CATALOGS,
  MASK_THICKNESS_KEYS,
  maskTypeOf,
  type CatalogDetails,
  type MaskType,
  type StepType,
} from "./step-registry";

/**
 * What an etch will do, read off the recipe it names rather than asked of the
 * designer.
 *
 * The owner's three sentences, which are one feature: 수정가능한 파라미터는 식각
 * 시간 외에는 없어야 함, then 식각 레시피에 기록되어 있는 식각률을 기반으로 식각
 * 깊이가 어떻게 되는지 계산하여 보여주는 게 좋을 듯, then 레지스트 목표 두께 및
 * 선택비를 기반으로 계산했을 때 해당 식각 시간 동안 레지스트 마스크가 버티지
 * 못하면 경고 문구를 띄워주기.
 *
 * ITS OWN MODULE BECAUSE THE QUESTION CROSSES TWO LAYERS AND NEITHER MAY OWN
 * IT. catalog-details.ts holds what an etch recipe carries and knows nothing
 * about a flow; lib/beta/flows.ts reads the database. A mask check needs a
 * catalog entry, a step's own duration and thickness, and a different step's
 * coat to default that thickness from, so it belongs to neither and would be
 * untestable inside the pane that renders it.
 *
 * Pure, with no database import, so it runs in the browser where the designer is
 * typing the seconds and can be tested without an instance. That is
 * developer-pairing.ts's property and for its reason.
 *
 * EVERY FIGURE HERE IS A PREDICTION AND NOT A MEASUREMENT. The recipe's rate is
 * what the lab measured once on its own film; what this etch actually removes is
 * a fact nobody has yet. The pane is therefore required to say so beside each
 * number, and the step's own parameters deliberately no longer carry a depth,
 * so a stored figure and a computed one can never be mistaken for each other.
 *
 * The depth itself is etch-fit.ts's `predictedDepthNm` now, because the rate it
 * multiplies may be the lab's fit of this recipe on this film rather than the
 * recipe's stated one, and the fit carries a dead time this module's arithmetic
 * had no room for. What stays here is the recipe's own reading: its rate, its
 * selectivity against a mask, and the verdict on a selectivity once chosen.
 */

/** The rate this recipe states, or null. Read through one function because the pane prints it beside the depth so a designer can check the arithmetic. */
export function etchRateOf(details: CatalogDetails): number | null {
  const rate = details.etchRateNmPerMin;
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * The etch recipe entry a step names, or null when nothing here fixes anything.
 *
 * The step type is asked for the reason fixedThicknessForStep asks it: no other
 * step type draws on this catalog, and a rule that did not ask would read a
 * recipe onto a step that records no such thing.
 *
 * A chosen id that resolves to no offered entry answers null rather than an
 * empty bag, which is fixedThicknessForStep's answer and matters more here. The
 * reading this feeds names every condition the recipe is silent about, so an
 * unresolved recipe would print four 적혀 있지 않음 rows about a recipe that in
 * fact states all four, which is the page telling the designer something false
 * about a retired entry rather than nothing about it.
 *
 * THE ENTRY AND NOT ITS `details`, which the heading forced: "이 레시피가 고정한
 * 조건" -> "[식각 레시피 이름] 조건" needs the name as well as the figures, and
 * the caller looking the same id up a second time to get it is the shape
 * assumption that drifts. Generic over the row so a caller's own view type
 * survives the lookup, which is `resistsForStep`'s shape in catalog-details.ts.
 */
export function etchRecipeForStep<
  T extends { readonly id: number; readonly details: CatalogDetails },
>(
  stepType: StepType,
  chemistries: readonly T[],
  chosenChemistryId: number | undefined,
): T | null {
  if (stepType !== "etch" || chosenChemistryId === undefined) return null;
  return chemistries.find((option) => option.id === chosenChemistryId) ?? null;
}

/**
 * This recipe's selectivity against one mask material, or null when it names
 * none.
 *
 * AGAINST A MASK AND NO LONGER AGAINST A RESIST, which is what the hard mask
 * made of it. A ratio is a fact about the pair of a chemistry and whatever is
 * over the chip, and whether that is a spun resist or a deposited oxide does not
 * enter the arithmetic. The list it reads is one list for the same reason, which
 * catalog-details.ts's own entry states.
 *
 * A ROW PRESENT WITH NO RATIO ANSWERS THE SAME NULL as no row at all, and that
 * is deliberate rather than lazy. The manager adds a resist when they know the
 * pair matters and types the figure when the lab has measured it, so a named
 * resist with no number is the ordinary half-filled entry; what a designer needs
 * told in both cases is the same thing, which is that this page cannot work out
 * whether their mask survives.
 *
 * Compared with sameChoice, so a listed resist matches by id and a typed one by
 * its exact text. A typed name spelled with different capitalisation on the two
 * steps therefore reads as no information rather than as a match. That is the
 * safe direction and the only one available: it leads to the sentence telling
 * the designer to watch their mask, where a looser match could tell them a
 * figure belongs to a resist it was not measured against.
 */
export function selectivityFor(details: CatalogDetails, mask: Choice): number | null {
  const entry = resistSelectivitiesOf(details.selectivities).find((held) =>
    sameChoice(held.resist, mask),
  );
  const ratio = entry?.ratio;
  return typeof ratio === "number" && Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/**
 * What is masking one etch: what it is made of, and how thick it is.
 *
 * ONE SHAPE, AND IT WAS A UNION UNTIL THE OWNER GAVE THE HARD MASK A THICKNESS.
 * The two arms used to carry different facts, because a resist mask was a coat
 * with a target somebody typed and a hard mask was a film whose remaining
 * thickness nothing on this surface recorded, so a `consumesHardMask` reading
 * reported the consumed figure and called no verdict. 하드마스크를 골랐을 경우,
 * "하드마스크 물질" 콤보박스와 "하드마스크 두께 (nm)" 입력란이 나옴 removes the
 * asymmetry at its source, and the union, the extra outlook arm and the sentence
 * apologising for it all go with it. A thinner model, not a wider one.
 *
 * `kind` stays, because the two are still different objects to a reader: the
 * card says 레지스트 마스크 or 하드마스크 and sends a designer who is missing a
 * figure to a different box. What it no longer decides is the arithmetic.
 *
 * `material` reads the same either way, because the selectivity lookup is the
 * same lookup: a ratio is a fact about the pair of a chemistry and whatever is
 * over the chip, and which vocabulary the answer came out of does not enter it.
 */
export interface EtchMask {
  readonly kind: MaskType;
  readonly material: Choice;
  readonly thicknessNm: number;
}

/**
 * What the etch's own two boxes open at, read off the coat above it.
 *
 * A SEED AND NO LONGER THE MASK ITSELF, which is the whole of what moved. This
 * walk used to BE the resist mask, so three of its own honest limitations were
 * unfixable from the form: an intervening strip it cannot detect, a bilayer
 * whose thicknesses it deliberately does not add, and a hard mask it cannot
 * find. 이전 단계에서 도포한 레지스트가 있고(보호제는 아님), 목표 두께가 적혀
 * 있으면 해당 값을 기본으로 입력받지만, 아닌 경우엔 빈칸으로 생성 makes it a
 * default the designer can correct, which is what each of those three needed.
 *
 * No `kind`, because a coat spins resist and nothing else. The mask it seeds
 * carries one; this does not.
 */
export interface MaskSeed {
  readonly material: Choice;
  readonly thicknessNm: number;
}

/**
 * One step of a flow, as much of it as the walk below reads.
 *
 * Its own interface rather than the editor's StepView, so this module never
 * learns the shape of a page's view model and the caller is the one place that
 * knows a resolved material has to be brought back to a Choice first. That is
 * resistInForce's discipline in developer-pairing.ts.
 */
export interface MaskingStep {
  readonly position: number;
  readonly stepType: StepType;
  /**
   * This step's own parameters, which is where a coat's stages live and so where
   * both halves of the seed are.
   *
   * IT CARRIES NO `resist` BESIDE THIS, which is what the stage list cost the
   * caller. A coating step named one resist and one thickness while both were
   * the step's; a coat is a sequence of coats now, each naming its own material
   * and its own target, so the pair has to be read out of one stage or the
   * answer would pair a resist with a thickness from a different film.
   */
  readonly params: Readonly<Record<string, unknown>>;
  /** What this step measured. A coat's thicknesses are read before its targets. */
  readonly actual?: Readonly<Record<string, unknown>> | null;
}

/**
 * What the etch's resist boxes open at: the resist the coat above it spins, and
 * the thickness that coat measured for it, or the target it was given.
 *
 * A DEFAULT AND NOT THE VERDICT'S INPUT, which is the one thing to hold onto
 * about every limitation below. Each of them used to be a figure a designer
 * could read a survives or fails off and not correct; now each is what a box
 * opens at, and `MASK_THICKNESS_KEYS` on the step is what the arithmetic reads.
 * That is why the paragraphs are kept rather than deleted: the seed is still
 * wrong in these ways, and a designer who knows their flow is the one who can
 * tell.
 *
 * IT SEEDS THE RESIST ARM ALONE AND CANNOT SEED THE OTHER. A hard mask is a film
 * already on the chip, and this walk would read the nearest coat above as its
 * mask: a flow that deposits SiO2, patterns it through a resist, strips the
 * resist and etches the substrate through the oxide has a coating step above
 * that second etch whose resist is gone. The hard mask's two boxes therefore
 * open empty, which the card says out loud.
 *
 * The nearest coating step above the etch, which is the same walk resistInForce
 * makes and the honest reading of a flow: coat, expose, etch, and the next
 * patterning cycle coats again. A chip's second etch is seeded from its second
 * coat.
 *
 * THE LAST STAGE THAT NAMES BOTH A MATERIAL AND A THICKNESS IS THE SEED, AND
 * THE THICKNESSES ARE NOT ADDED. The thickness is the stage's 실측 when the coat
 * measured one for that resist at that speed, and its target otherwise: what the
 * coat actually put down is the better default for the mask it became.
 *
 * The last such stage, because a coat is spun bottom to top and the plasma meets
 * the top film first. That keeps the pair a pair: `selectivityFor` matches a
 * ratio to the resist it was measured against, and seeding a thickness off one
 * film beside a material off another would be exactly the attribution that
 * function refuses to make.
 *
 * Not added, because adding would be unsafe in the one direction that matters.
 * A bilayer of two resists has two ratios, and summing 200 nm of a softer film
 * under 300 nm of a tougher one against the TOUGHER one's ratio reports a
 * 500 nm mask the plasma may in fact eat through at 350: the page would
 * reassure. Taking the top film alone understates the mask, which errs toward
 * the warning, and a designer coating a bilayer can now type the figure they
 * mean.
 *
 * A PROTECTANT STAGE FALLS OUT RATHER THAN BEING FILTERED, and the reason is a
 * fact about the form rather than a shortcut. 기타 보호제 … 별도로 목표 두께가
 * 없고: a protectant's stage draws no target-thickness box at all, so an
 * adhesion prime or a conductive top coat has no thickness to find and this
 * walk steps past it without having to read a catalog row, which keeps the
 * module pure. 보호제는 아님 is the owner's own exclusion and this is the second
 * place it holds; `inheritedResist` in lib/beta/flows.ts is the first, and it
 * reads the catalog row because it seeds the material box rather than the
 * figure. A hand-edited row carrying a thickness on a protectant stage would be
 * read, which is the same history every stored reader on this surface tolerates.
 *
 * AN INTERVENING STRIP IS NOT DETECTED, and cannot be. A resist strip is a
 * cleaning step in this registry rather than a type of its own, and a cleaning
 * step records nothing that says whether it stripped anything, so a flow that
 * coated, etched, cleaned and etched again seeds both etches from the one coat.
 * The box is where that gets corrected.
 *
 * Null when there is no coating step above this etch at all, and when no stage
 * of the nearest one names both a material and a thickness. One answer
 * for both, because the consequence is the same: 아닌 경우엔 빈칸으로 생성.
 */
export function maskSeedForEtch(
  steps: readonly MaskingStep[],
  etchPosition: number,
): MaskSeed | null {
  const coat = steps
    .filter((step) => step.stepType === "resist_coating" && step.position < etchPosition)
    .sort((left, right) => right.position - left.position)[0];
  if (coat === undefined) return null;
  const rows = coatRowsOf(coat.params);
  const measured = rowThicknesses(rows, resistThicknessesIn(coat.actual ?? null));
  const films = rows.flatMap((row, index) => {
    const thicknessNm = measured[index] ?? row.targetNm;
    if (thicknessNm === undefined || !Number.isFinite(thicknessNm) || thicknessNm <= 0) {
      return [];
    }
    return [{ material: row.resist, thicknessNm }];
  });
  return films.at(-1) ?? null;
}

/**
 * What is masking this etch, out of the step's own boxes.
 *
 * ONE PAIR OF BOXES PER ANSWER AND ONE READING OVER BOTH, which is what the
 * thickness made of this function. It used to choose between a film the step
 * named and a coat somebody upstream had walked to, so it was where the
 * asymmetry between the two masks lived. 여기에서 레지스트와 레지스트 두께를
 * 입력함 ends that: both arms are two boxes on this step, the mask type says
 * which pair to read, and the walk up the flow is a default those boxes opened
 * at rather than an input to the verdict.
 *
 * IT TAKES THE BAGS AND NOT THE RESOLVED ANSWERS, because the pane holds the
 * bags and this is the one place that knows which keys an answer reaches. A
 * caller spelling out `params[MASK_THICKNESS_KEYS[maskType]]` for itself would
 * be that fact written twice, and the two spellings' first disagreement is a
 * card reporting a resist mask off a hard mask's thickness.
 *
 * THERE IS NO UNANSWERED ARM, which `maskTypeOf` is now total for: 마스크 타입은
 * "선택 안 함" 옵션이 없음. 기본은 레지스트.
 *
 * Null when either box of the chosen pair is empty, and that is one answer for
 * two states on purpose. A material with no thickness and a thickness with no
 * material are both a mask this page cannot check, and the card names both boxes
 * rather than guessing which one the designer meant to fill.
 */
export function etchMaskFor(
  params: Readonly<Record<string, unknown>>,
  materials: Readonly<Record<string, Choice | undefined>>,
): EtchMask | null {
  const kind = maskTypeOf(params);
  const material = materials[MASK_MATERIAL_CATALOGS[kind]];
  const thicknessNm = params[MASK_THICKNESS_KEYS[kind]];
  if (material === undefined) return null;
  if (
    typeof thicknessNm !== "number" ||
    !Number.isFinite(thicknessNm) ||
    thicknessNm <= 0
  ) {
    return null;
  }
  return { kind, material, thicknessNm };
}

/**
 * The standard hard bake the resist masking this etch publishes, or null.
 *
 * HERE RATHER THAN IN catalog-details.ts BECAUSE THE QUESTION CROSSES THE TWO
 * LAYERS THIS MODULE'S HEADER IS ABOUT. The figures are a resist entry's, which
 * `hardBakeStandardOf` reads, and which resist is masking this etch is a fact
 * about the flow, which this module owns. A resolved id is what the caller
 * holds, so the listed answer is looked up and a typed one answers null: nothing
 * published a standard for a name somebody typed into the free box.
 *
 * The step type is asked for `fixedThicknessForStep`'s reason: no other type
 * carries these two parameters, and a rule that did not ask would copy an oven
 * bake onto whatever step named a resist.
 *
 * A HARD MASK ANSWERS NULL because its answer reaches no resist box at all,
 * which `MASK_MATERIAL_CATALOGS` is. Nothing bakes a deposited oxide, and the
 * gate does not draw the bake boxes on that answer anyway.
 *
 * IT TAKES THE STEP'S OWN BAGS AND NOT A RESOLVED MASK, which the thickness
 * forced and which is also more correct than what it replaced. `etchMaskFor`
 * answers null until BOTH of the chosen answer's boxes are filled, and a bake
 * standard is a fact about the resist alone: reading it off the mask would have
 * left the two bake boxes empty on every step whose resist was named and whose
 * thickness was not, which is the state every freshly added etch step is in.
 */
export function hardBakeStandardForEtch(
  stepType: StepType,
  resists: readonly { readonly id: number; readonly details: CatalogDetails }[],
  params: Readonly<Record<string, unknown>>,
  materials: Readonly<Record<string, Choice | undefined>>,
): Readonly<Record<string, unknown>> | null {
  if (stepType !== "etch" || maskTypeOf(params) !== "resist") return null;
  const named = materials[MASK_MATERIAL_CATALOGS.resist];
  if (named === undefined || named.kind !== "listed") return null;
  const entry = resists.find((option) => option.id === named.optionId);
  return entry === undefined ? null : hardBakeStandardOf(entry.details);
}

/**
 * The step's parameters with the standard bake filled into whichever of the
 * three boxes is still empty.
 *
 * FILLED AND NEVER OVERWRITTEN, which is the difference between a default and
 * the forced boxes in StepDetail's `wireOf`. 이게 디폴트로 뜨게 하면 좋겠는데:
 * the manager's figure is what the box opens with and the designer may type over
 * it, so a figure already on the step is theirs and stays. That is also what
 * makes the question safe to change your mind about: switching to 하드마스크 and
 * back leaves the draft holding what they typed, so nothing reseeds over it.
 *
 * EMPTY IS `undefined` AND NOT "NOT A NUMBER", which the answer joining the bag
 * forced: 하드 베이크 여부 is one of two strings, so a test for a number would
 * have reseeded it on every answer and taken 아니오 back off a step the designer
 * had just set it on.
 *
 * A bag in and a bag out, with no step type and no catalog, so the one caller
 * can hand it a draft and tests can hand it two keys and a number.
 */
export function seededHardBake(
  params: Readonly<Record<string, unknown>>,
  standard: Readonly<Record<string, unknown>> | null,
): Readonly<Record<string, unknown>> {
  if (standard === null) return params;
  const missing = Object.entries(standard).filter(([key]) => params[key] === undefined);
  return missing.length === 0 ? params : { ...params, ...Object.fromEntries(missing) };
}

/**
 * The step's parameters after the designer answers the mask type, with the
 * standard bake in whichever of the two boxes is still empty.
 *
 * THE ANSWER IS READ OUT OF THE BAG BEING SEEDED, which is the whole reason this
 * is a function and not the expression it replaced. The caller used to test the
 * value it had just written and then hand over a mask resolved elsewhere, and
 * those two were one render apart: coming back from 하드마스크 the mask still
 * said hardmask with no film, which is null, so the boxes stayed empty and the
 * next answer filled them. One bag in, one answer, no second reading to
 * disagree with it. The resist is read the same way now, out of the step's own
 * box, so there is no resolved value left for a render to lag behind.
 *
 * ONLY ON 레지스트, which is now one answer out of two rather than one out of
 * three. This used to read an unanswered mask type as neither, against the rest
 * of the module, because seeding a figure into a box nobody was looking at would
 * have written an oven bake onto a step whose form had no room to show it.
 * 기본은 레지스트 closed that from the other end: the form draws those boxes on a
 * step that answers nothing, so there is somewhere to show the figure and
 * `maskTypeOf` answers for both cases at once.
 */
export function seededHardBakeForEtch(
  params: Readonly<Record<string, unknown>>,
  stepType: StepType,
  resists: readonly { readonly id: number; readonly details: CatalogDetails }[],
  materials: Readonly<Record<string, Choice | undefined>>,
): Readonly<Record<string, unknown>> {
  if (maskTypeOf(params) !== "resist") return params;
  return seededHardBake(
    params,
    hardBakeStandardForEtch(stepType, resists, params, materials),
  );
}

/**
 * The step's parameters with the mask thickness box opened at what the coat
 * above already says.
 *
 * 이전 단계에서 도포한 레지스트가 있고(보호제는 아님), 목표 두께가 적혀 있으면
 * 해당 값을 기본으로 입력받지만, 아닌 경우엔 빈칸으로 생성.
 *
 * APPLIED WHERE A DRAFT IS BORN AND NOT ON EVERY EDIT, which is the one thing
 * that decides whether this is a default or a value the designer cannot clear.
 * `seededHardBake` above fires on an answer, so a cleared bake box stays
 * cleared; the mask type has a default rather than an answer, so there is no
 * keystroke for this to ride on, and firing on each edit instead would refill a
 * box the moment they emptied it. The editor calls it once per step per load, so
 * clearing the box clears it and the figure is the designer's from then on.
 *
 * WHAT IT COSTS, SAID PLAINLY: the row does not carry the figure until the step
 * is next saved, so the box shows 300 while `planned_params` says nothing. That
 * is the honest state. The seed is a different step's figure, and writing it
 * onto this row unasked would record it as something somebody said about this
 * etch.
 *
 * ONLY WHEN THE STEP'S OWN RESIST IS THE COAT'S, which is `selectivityFor`'s
 * attribution rule applied one box earlier. A designer who has changed the
 * resist on this step is masking it with something else, and 300 nm of ZEP is
 * not a default for a film nobody coated. An empty box is the right answer
 * there, and 아닌 경우엔 빈칸으로 생성 covers it.
 *
 * ONLY ON 레지스트, because the hard mask's box has nothing to open at: the walk
 * cannot find a film already on the chip, which `maskSeedForEtch` says in full.
 */
export function seededMaskThickness(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  materials: Readonly<Record<string, Choice | undefined>>,
  seed: MaskSeed | null,
): Readonly<Record<string, unknown>> {
  const key = MASK_THICKNESS_KEYS.resist;
  if (stepType !== "etch" || seed === null || maskTypeOf(params) !== "resist")
    return params;
  if (typeof params[key] === "number") return params;
  if (!sameChoice(materials[MASK_MATERIAL_CATALOGS.resist], seed.material))
    return params;
  return { ...params, [key]: seed.thicknessNm };
}

/**
 * What this etch will do to the mask over it.
 *
 * Five answers and not a nullable warning, because the four that are not a
 * verdict call for four different sentences and collapsing any two of them
 * would be the page telling a designer something it does not know. A boolean
 * here would have exactly one way to say "no" and the owner asked for a named
 * one: 만약 정보가 없으면 … 라는 안내 문구 보여주기.
 */
export type MaskOutlook =
  /**
   * Nothing to consume anything with, because the recipe states no rate or the
   * step states no time. The depth reading directly above says which, so the
   * pane shows nothing further rather than inventing a second sentence for a
   * cause already on screen one line up.
   */
  | { readonly kind: "noDepth" }
  /**
   * One of the chosen answer's two boxes is empty, so there is no mask to check.
   *
   * ONE KIND FOR BOTH BOXES AND BOTH ANSWERS, because what a designer has to do
   * about it is one thing: fill in the pair the step is asking for. The card
   * holds the mask type already, so it says which pair; naming WHICH of the two
   * boxes is empty would be four sentences for one state, and the empty box is
   * on screen directly above the sentence either way.
   */
  | { readonly kind: "unknownMask" }
  /** The mask is known and this recipe has no measured selectivity against that material. */
  | { readonly kind: "unknownSelectivity"; readonly material: Choice }
  /**
   * The two verdicts, each carrying the pair it was decided on.
   *
   * ONE PAIR OF ARMS FOR BOTH MASKS, which is what the hard mask's own thickness
   * box made possible. There was a `consumesHardMask` arm reporting the consumed
   * figure and calling no verdict, because nothing on this surface recorded how
   * thick a hard mask was; 하드마스크 두께 (nm) 입력란이 나옴 records it, so the
   * comparison this page exists to make is now available on both answers and the
   * arm that apologised for its absence is gone.
   */
  | {
      readonly kind: "survives";
      readonly consumedNm: number;
      readonly targetNm: number;
    }
  | {
      readonly kind: "fails";
      readonly consumedNm: number;
      readonly targetNm: number;
    };

/**
 * The verdict, from the depth this etch is predicted to reach and the mask over
 * it.
 *
 * CONSUMED RESIST IS THE DEPTH DIVIDED BY THE SELECTIVITY, and the direction is
 * the whole of what this function has to get right. Selectivity is the film's
 * rate over the mask's, so a selectivity below 1 is a resist going faster than
 * the film under it and the consumed resist is LARGER than the depth etched.
 * This lab's one measured recipe is below 1. Multiplying instead would report a
 * mask comfortably surviving an etch that in fact ate through it, which is the
 * one outcome worth more than the rest of this module put together, and
 * etch-prediction.test.ts holds a case that fails if the two are swapped.
 *
 * Reaching the thickness is failing, not surviving. A mask consumed to exactly
 * its own thickness is a mask with nothing left, and that thickness is what
 * somebody intends to put on the chip rather than what the lab measured
 * afterwards, so the margin at that point is already inside the error of the
 * figures feeding it.
 *
 * THE SELECTIVITY ARRIVES AS A FIGURE, because etch-fit.ts decides whether it is
 * the lab's fitted ratio for this mask or the recipe's stated one, and the
 * caller names which beside the verdict. Null is neither having one.
 *
 * The order of the unknowns is the order of the arithmetic. Without a depth
 * nothing downstream can be computed, so that is answered first whatever else is
 * also missing; then the mask, because a selectivity is looked up against the
 * material it is over; then the selectivity itself.
 */
export function maskOutlookFor(
  depthNm: number | null,
  selectivity: number | null,
  mask: EtchMask | null,
): MaskOutlook {
  if (depthNm === null) return { kind: "noDepth" };
  if (mask === null) return { kind: "unknownMask" };
  if (selectivity === null) return { kind: "unknownSelectivity", material: mask.material };
  const consumedNm = depthNm / selectivity;
  /* The same comparison on both answers, because both now record a thickness.
     `mask.kind` decides which words the card uses and nothing about the
     arithmetic, which is `EtchMask`'s own entry. */
  const targetNm = mask.thicknessNm;
  return consumedNm >= targetNm
    ? { kind: "fails", consumedNm, targetNm }
    : { kind: "survives", consumedNm, targetNm };
}

/**
 * One condition the recipe fixes, as the pane reads it back.
 *
 * `said` is null for a condition this recipe names no value for, which is a
 * state the pane must print rather than skip: 레시피 선택에 따라서 그냥 고정되는
 * 수정불가능한 란으로 사용자가 확인만 할 수 있도록. A reading that quietly left
 * out the conditions the recipe is silent about would tell a designer their
 * recipe fixes three things when it fixes two, and an empty box in its place
 * would tell them it was theirs to fill in.
 */
export interface FixedCondition {
  readonly key: string;
  readonly label: DictKey;
  readonly said: string | null;
}

/**
 * Every condition this recipe fixes, in the order the catalog form asks for
 * them, each with its value or the absence of one.
 *
 * Driven off the catalog's own field table rather than a list of labels here, so
 * a label changed in one place changes on both screens and a field added to the
 * recipe cannot be a condition this reading forgets. ETCH_FIXED_CONDITION_KEYS
 * says which of that table's fields are conditions and why the other three are
 * not.
 */
export function fixedEtchConditions(
  details: CatalogDetails,
  t: (key: DictKey) => string,
): readonly FixedCondition[] {
  return detailFieldsOf("etch_chemistry")
    .filter((field) => ETCH_FIXED_CONDITION_KEYS.includes(field.key))
    .map((field) => {
      const value = details[field.key];
      if (field.kind === "gasFlows") {
        const said = gasFlowsLine(value, t);
        return { key: field.key, label: field.label, said: said === "" ? null : said };
      }
      const said =
        typeof value === "number" && Number.isFinite(value) ? String(value) : null;
      return { key: field.key, label: field.label, said };
    });
}
