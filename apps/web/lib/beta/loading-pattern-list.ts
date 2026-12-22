import { z } from "zod";
import type { FlowStepId } from "./flows";
import type { LayoutId } from "./layouts";

/**
 * WHICH PATTERNS A LOADING MAY SHOOT, IN WHICH ORDER, WHICH LAYERS EACH OF THEM
 * WRITES AND WHICH REGION OF ITS LAYOUT IT LOADS. One stored document, in
 * `ebeam_batches.pattern_list`.
 *
 * THE COLUMN HELD FOUR DIFFERENT FACTS UNTIL 0052 AND NOW HOLDS ONE. The other
 * three were a curated flag, the chip order and the Job order, which arrived here
 * because 0051 wrote `CHECK (json_type(pattern_order) = 'array')` and an
 * object-shaped document therefore answered 500 on every write. The answer at the
 * time was a tagged union -- bare numbers, `{pattern}`, `{chips}`, `{jobs}`,
 * `{curated}` -- and the module carrying it recorded against itself that a sort
 * marker per row was the right home for an order and that 0052 was where they
 * should go. 0052 moved them: `loading_chips.sort_order`,
 * `ebeam_jobs.sort_order` and `ebeam_batches.pattern_list_curated`. The union
 * went with them, so this document is one homogeneous array of picks and the
 * column's CHECK is exactly the shape it has.
 *
 * A PICK IS TAGGED AGAIN NOW, AND IT IS A DIFFERENT UNION FROM THAT ONE. The old
 * one was five unrelated facts sharing a column; this one is one fact with two
 * sources, which is what the surface is actually about. `다른 플로우에서
 * 가져오기보다는 내 패턴에서 가져오기가 맞을듯. 업로드 공간이 따로 있잖아.` A
 * pattern is a GDS file loaded into the machine, and on the owner's own flow edit
 * page the file comes from their uploads rather than from somebody's process
 * step. lib/beta/ebeam-jobs.ts holds which source a given Batch offers.
 *
 * WHAT IS STILL A DOCUMENT AND WHY. A pick is a source and its settings, in an
 * order, and no row of any table is the thing being ordered: the list is a
 * selection out of a live set that nothing stores, computed per read from the
 * patterns this person may load. There is no row to hang a sort marker on, so
 * there is nothing for a table to add beyond a second copy of the ids.
 *
 * A STALE ID IS HARMLESS AND IS NOT SWEPT, which is 0051's own rule for the
 * column: the read intersects the picks with the live candidates, so a step or a
 * layout somebody deleted simply stops being in the list, and a reorder rewrites
 * the whole array.
 *
 * `curated` IS "SOMEBODY HAS TAKEN A PATTERN OUT", AND ONLY A REMOVAL SETS IT. It
 * is a column now rather than a member of this document, so it is read and
 * written in lib/beta/ebeam-jobs.ts beside the list; what it means has not
 * changed. `a, b, c .... 여기에 기본적으로 패턴을 불러와주는건 좋은데, 지우고 재선택
 * 할 수 있도록 해주면 좋겠어.` A reader who drops one has said the list is theirs
 * from then on. That flag is also the whole of what makes an EMPTY list storable:
 * without it, "I removed the last one" and "nobody has touched it" are one value,
 * and the list refills itself from the live set in front of the reader.
 */

/** One layer of a layout, as a pattern pick names it. The analyzer's own pair. */
export interface PickedLayer {
  readonly layer: number;
  readonly datatype: number;
}

interface StepRef {
  readonly kind: "step";
  readonly stepId: FlowStepId;
}

interface LayoutRef {
  readonly kind: "layout";
  readonly layoutId: LayoutId;
}

/**
 * WHICH DRAWING A PATTERN IS. Two sources and no third state.
 *
 * A TAG RATHER THAN TWO NULLABLE IDS, which is the whole reason this is a type
 * and not a pair of fields. `{stepId: 4, layoutId: 7}` is a pattern that is two
 * patterns, and nothing downstream could resolve it: the letter, the layer
 * narrowing and the exposure join all key on one identity. Tagged, that state
 * cannot be written, and 0053's CHECK is the same rule held on the placement
 * row so the database refuses it too.
 *
 * BRANDED THROUGH TYPE-ONLY IMPORTS, AND THE SCHEMAS BELOW REPEAT THE BRAND
 * TRANSFORM RATHER THAN TAKING flows.ts's. A value import of that module would
 * put `@/lib/db` one hop from `patternKey`, which the pattern list and the
 * picker both call in the browser, and `client-bundle-purity.test.ts` is what
 * holds that line.
 */
export type PatternSourceRef = StepRef | LayoutRef;

/**
 * WHICH LINE OF THE LIST A PLACEMENT OR A COMMAND MEANS, which is a pattern and,
 * from its second line on, that line's number.
 *
 * ONE DRAWING ON SEVERAL LINES IS HOW ITS LAYERS RUN AT DIFFERENT DOSES. A line
 * writes one set of layers and a Job has one dose, so 1/0 at 220 and 2/0 at 240
 * is two lines of one pattern placed by two Jobs. The previous generation's list
 * was one line per layer for the same reason.
 *
 * ABSENT IS THE FIRST LINE and 1 is never written, so the first line has one
 * spelling and every list and placement saved before 0075 already names it.
 */
export type PatternRef = PatternSourceRef & { readonly line?: number };

/**
 * The part of a layout a pick loads, as two corners in the layout's own
 * micrometres: lower-left and upper-right.
 *
 * `불러올 패턴 영역을 지정할 수 있도록 해줘. 레이아웃 상 좌표 기준으로 불러오는
 * 건데, 왼쪽 아래 꼭짓점 좌표랑 오른쪽 위 꼭짓점 좌표 지정해서 불러오는거야.`
 * lib/beta/pattern-frame.ts turns it into the pattern's footprint and centre.
 */
export interface PatternRegion {
  readonly xminUm: number;
  readonly yminUm: number;
  readonly xmaxUm: number;
  readonly ymaxUm: number;
}

/** What a pick says about its pattern beyond which one it is. */
export interface PickSettings {
  /**
   * Null is every layer the layout draws.
   *
   * NOT AN EMPTY LIST, for the reason `exposure-layer-pick.ts` gives for the
   * same distinction on a step's dose: a stored list of every layer goes stale
   * the moment the layout is re-uploaded with one more, so "all of them" is the
   * absence of a narrowing rather than a list that happens to name them all.
   * Unlike a dose, nothing downstream prices this, so an empty tick list is
   * stored as null and reads back as every layer.
   */
  readonly layers: readonly PickedLayer[] | null;
  /**
   * Null is the smallest box holding the layers this pick writes, for the
   * reason null is every layer above: a stored box goes stale when the layers
   * change. Every pick saved before a pick could name a region reads as null.
   */
  readonly region: PatternRegion | null;
}

/** A pick that narrows nothing: every layer, in its own box. */
export const UNSET_PICK: PickSettings = { layers: null, region: null };

/** One pattern in the list, which of its layout's layers it exposes and the region it loads. */
export type PatternPick = PatternRef & PickSettings;

export type PatternList = readonly PatternPick[];

/**
 * One line's identity as one string, for the maps, the React keys and the
 * permutation check that all have to compare picks rather than read them.
 *
 * `step:` AND `layout:` SPELLED OUT, because the two id spaces overlap: step 1
 * and layout 1 both exist on this database and a key of `1` would make them the
 * same pattern. The prefix is the tag, so a key cannot be built without saying
 * which source it came from.
 *
 * THE KEY IS NEVER PARSED BACK. Every caller that needs the ref holds the whole
 * pattern already -- a row holds its own, a candidate holds its own -- so a
 * reverse parse would be a second spelling of the tag with nothing to gain by
 * it. The wire carries the ref itself, as `patternRefSchema` below.
 */
export function patternKey(ref: PatternRef): string {
  return ref.line === undefined ? sourceKey(ref) : `${sourceKey(ref)}#${ref.line}`;
}

/** The drawing alone, whichever line of the list it is on. What a candidate and a layout's facts are looked up by. */
export function sourceKey(ref: PatternSourceRef): string {
  return ref.kind === "step" ? `step:${ref.stepId}` : `layout:${ref.layoutId}`;
}

/**
 * Just the identity out of something that carries more, which is what a command
 * sends.
 *
 * A pattern row on the surface carries its layout's measured layers and its
 * polygon document, and a reorder names every pattern in the list. Sending those
 * whole would put a layout's whole layer table on the wire once per row to say
 * nothing but which pattern is meant.
 */
export function patternRef(ref: PatternRef): PatternRef {
  const source = sourceRef(ref);
  return ref.line === undefined ? source : { ...source, line: ref.line };
}

/** `patternRef` without the line, which is what a candidate sends when it is put in the list. */
export function sourceRef(ref: PatternSourceRef): PatternSourceRef {
  return ref.kind === "step" ? { kind: "step", stepId: ref.stepId } : { kind: "layout", layoutId: ref.layoutId };
}

/**
 * The line a drawing goes on when it is put in a list that may already hold it:
 * the first one free, so a line taken out and put back is the line its
 * placements still name.
 */
export function nextLineOf(held: readonly PatternRef[], source: PatternSourceRef): PatternRef {
  const key = sourceKey(source);
  const taken = new Set(held.filter((ref) => sourceKey(ref) === key).map((ref) => ref.line ?? 1));
  const free = Array.from({ length: taken.size + 1 }, (_, at) => at + 1).find((line) => !taken.has(line));
  return free === undefined || free === 1 ? sourceRef(source) : { ...sourceRef(source), line: free };
}

/**
 * One pick out of an identity and its settings.
 *
 * THROUGH `patternRef` AND NOT `{ ...ref, layers }`. Everything on this surface
 * that identifies a pattern satisfies `PatternRef` while carrying far more -- a
 * list row carries its letter, a candidate carries its layout's whole layer
 * table -- so a spread here would write whichever of those the caller happened to
 * hold into the stored column.
 */
export function patternPick(ref: PatternRef, settings: PickSettings): PatternPick {
  return { ...patternRef(ref), layers: settings.layers, region: settings.region };
}

const stepIdSchema = z.number().int().positive().transform((v) => v as FlowStepId);
const layoutIdSchema = z.number().int().positive().transform((v) => v as LayoutId);

/** From the second line on. A 1 is refused, because the first line is spelled by leaving this out. */
const lineSchema = z.number().int().min(2).optional();

export const patternSourceSchema: z.ZodType<PatternSourceRef, unknown> = z.union([
  z.object({ kind: z.literal("step"), stepId: stepIdSchema }),
  z.object({ kind: z.literal("layout"), layoutId: layoutIdSchema }),
]);

export const patternRefSchema: z.ZodType<PatternRef, unknown> = z.union([
  z.object({ kind: z.literal("step"), stepId: stepIdSchema, line: lineSchema }),
  z.object({ kind: z.literal("layout"), layoutId: layoutIdSchema, line: lineSchema }),
]);

const layerSchema = z.object({ layer: z.number().int(), datatype: z.number().int() });

const layersSchema = z.array(layerSchema).nullable().default(null);

/** The two corners, finite and in order. The command and the stored column read the same rule. */
export const patternRegionSchema = z
  .object({
    xminUm: z.number().finite(),
    yminUm: z.number().finite(),
    xmaxUm: z.number().finite(),
    ymaxUm: z.number().finite(),
  })
  .refine((region) => region.xminUm < region.xmaxUm && region.yminUm < region.ymaxUm);

const regionSchema = patternRegionSchema.nullable().default(null);

const pickSchema = z.union([
  z.object({
    // AN UNTAGGED MEMBER IS A STEP PICK, and that is the one tolerance this
    // parse carries. Every member written before 0053 named a step, because a
    // step was the only source there was, and the whole list reads as empty if
    // one member fails to fit. Measured before this was written: the live
    // column holds `[]` on its only row, so the tolerance protects a database
    // nobody has measured rather than one that is known to need it. A write
    // always spells the tag.
    kind: z.literal("step").default("step"),
    stepId: stepIdSchema,
    line: lineSchema,
    layers: layersSchema,
    region: regionSchema,
  }),
  z.object({
    kind: z.literal("layout"),
    layoutId: layoutIdSchema,
    line: lineSchema,
    layers: layersSchema,
    region: regionSchema,
  }),
]);

/**
 * The stored column, read.
 *
 * Unparseable JSON and an array holding a member no pick fits both answer the
 * empty list, which is what this column's reader has always done and is the only
 * safe answer: this runs on every read of every loading, and a row somebody
 * hand-edited would otherwise take the screen down rather than show a list that
 * fills itself.
 *
 * A KEY NO PICK HAS IS DROPPED, NOT REFUSED, and one such key is known. Chip
 * marks lived on the pick as `chipMarks` until the owner moved them onto the
 * placement (`칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야`, 0057), so
 * a list written in between can still hold one. The parse strips it and the next
 * write leaves it out.
 *
 * THE PRE-0052 MEMBER SHAPES ARE GONE RATHER THAN TOLERATED. 0052 rewrote every
 * row into picks, so a bare number or a `{pattern}` member is no longer a
 * document this database contains, and keeping an arm for one would be keeping
 * the union that migration exists to delete.
 */
export function parsePatternList(stored: string): PatternList {
  let json: unknown;
  try {
    json = JSON.parse(stored);
  } catch {
    return [];
  }
  const parsed = z.array(pickSchema).safeParse(json);
  return parsed.success ? parsed.data : [];
}

/** The document, written. The array's order is the list's order, which is the whole of what it stores. */
export function serializePatternList(list: PatternList): string {
  return JSON.stringify(list.map((pick) => patternPick(pick, pick)));
}

/**
 * The list with one line added or its settings replaced.
 *
 * WHICH OF THE TWO IS THE REF'S ANSWER. A row's pen names a line the list holds,
 * and the `+` popup names the free line `nextLineOf` found for its drawing.
 *
 * An added line goes to the END of the list, which is where the letters run
 * out to. Putting it at its live-set position instead would renumber every
 * letter after it, so a reader who adds a pattern would find the one they were
 * about to place now called something else.
 *
 * `live` IS THE LIST THE READER IS LOOKING AT, which an uncurated Batch does not
 * store: its document is an order hint over the front and the live tail is the
 * rest. A tail pattern the row's pen edits has no pick yet, and appending one
 * would put it ahead of the tail members before it and give them new letters, so
 * the order is written out up to it, which is the order already on screen. A
 * pattern `live` does not hold, which is an import, goes after all of it.
 *
 * IT DOES NOT CURATE. Narrowing what one pattern writes says nothing about which
 * patterns are in the list, and on an uncurated list the live tail stays in it.
 */
export function withPattern(
  list: PatternList,
  live: readonly PatternRef[],
  ref: PatternRef,
  settings: PickSettings,
): PatternList {
  const key = patternKey(ref);
  if (list.some((pick) => patternKey(pick) === key)) {
    return list.map((pick) => (patternKey(pick) === key ? patternPick(ref, settings) : pick));
  }
  const named = new Set(list.map((pick) => patternKey(pick)));
  const at = live.findIndex((held) => patternKey(held) === key);
  const through = at === -1 ? [...live, ref] : live.slice(0, at + 1);
  const pick = { layers: settings.layers, region: settings.region };
  return [
    ...list,
    ...through
      .filter((held) => !named.has(patternKey(held)))
      .map((held) => patternPick(held, patternKey(held) === key ? pick : UNSET_PICK)),
  ];
}

function settingsByKey(list: PatternList): ReadonlyMap<string, PickSettings> {
  return new Map(list.map((pick) => [patternKey(pick), pick]));
}

/**
 * The list with one pattern out of it.
 *
 * `surviving` IS WHY THIS TAKES THE LIVE LIST. An uncurated batch holds an order
 * hint rather than a list, so filtering its picks would store a hint minus one
 * entry and the removed pattern would come straight back as part of the live
 * tail. What has to be written is what is left of the list the reader was
 * looking at.
 *
 * THE CURATED FLAG IS THE CALLER'S, and it is the one write that sets it.
 * `removePattern` in lib/beta/ebeam-jobs.ts sets the column in the same UPDATE
 * that stores this list, because the flag is now a column rather than a member of
 * the document.
 *
 * A pattern the list does not hold is already out, so this is idempotent.
 */
export function withoutPattern(
  list: PatternList,
  surviving: readonly PatternRef[],
  ref: PatternRef,
): PatternList {
  const gone = patternKey(ref);
  const settingsOf = settingsByKey(list);
  return surviving
    .filter((kept) => patternKey(kept) !== gone)
    .map((kept) => patternPick(kept, settingsOf.get(patternKey(kept)) ?? UNSET_PICK));
}

/**
 * The list in a new order, keeping each pattern's settings.
 *
 * The caller has already checked that `refs` is a permutation of the live list.
 * A pick this list does not hold -- which is every pick on an uncurated batch
 * whose live tail the reader has just dragged -- comes out narrowing nothing,
 * which is what every such pattern already means.
 *
 * IT DOES NOT CURATE, because an order over the live set is exactly what this
 * column meant before the picker existed and a reader dragging a handle has not
 * said anything about which patterns belong in the list.
 */
export function reordered(list: PatternList, refs: readonly PatternRef[]): PatternList {
  const settingsOf = settingsByKey(list);
  return refs.map((ref) => patternPick(ref, settingsOf.get(patternKey(ref)) ?? UNSET_PICK));
}
