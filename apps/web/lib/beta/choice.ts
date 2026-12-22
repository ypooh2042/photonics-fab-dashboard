import { z } from "zod";

/**
 * What one select on this surface answers with, which is either something the
 * lab published or something the designer typed.
 *
 * TWO ARMS AND NO THIRD, which is worth saying because a third was considered
 * and rejected. A recipe box's 직접입력 is not a value: it is the absence of a
 * recipe over values the designer wrote, and lib/beta/recipe-ownership.ts reads
 * it off those values rather than storing a token for it. Storing one here would
 * let a step claim its designer wrote the parameters with no parameters written,
 * and it would offer a material box an answer a bottle cannot have.
 *
 * WHY THIS IS A MODULE AND NOT A PAIR OF FIELDS. The owner's rule is 모든 선택
 * 항목에 "기타(직접입력)" 옵션이 있어야 한다, since narrowed to the boxes that
 * pick a material, with 저장 모양은 선택지 id와 자유 입력 문자열 둘 중
 * 하나이고, 둘 다 들어가는 상태는 만들 수 없어야 한다. Two
 * optional fields, an id and a string, would make that rule a validation
 * somebody has to remember at every boundary and every form. A discriminated
 * union makes it a property of the type instead, and the two guards below make
 * it a property of the row.
 *
 * WHAT THE TYPE ACTUALLY BUYS, STATED HONESTLY. `const c: Choice = { kind:
 * "listed", optionId: 3, text: "Ti" }` is a tsc error, because excess-property
 * checking fires on a fresh literal. Assigning a wider object through a
 * variable or a spread is not, which `tsc --strict` confirms, so the type rules
 * out the mistake somebody writes and not every value that could reach a
 * boundary. The boundaries are what close it: choiceSchema refuses an object
 * carrying both with `unrecognized_keys`, readStoredChoice answers null for
 * one, and the form state holds a Choice and derives all three of its visual
 * states from it rather than from a second flag.
 *
 * Generic over the id so a branded id survives. step-registry.ts holds
 * Choice<CatalogOptionId> for a step's materials; nothing here knows what a
 * catalog is, which is what keeps this importable from both halves of the app.
 *
 * Pure, with no database import, so the control that draws the box and the
 * guard that accepts the write read the same module.
 */
export type Choice<Id extends number = number> =
  | { readonly kind: "listed"; readonly optionId: Id }
  | { readonly kind: "typed"; readonly text: string };

/**
 * 64, which is the cap on a catalog entry's own name.
 *
 * It was 80 for a while, which is the cap catalog-details.ts puts on a material
 * field, and that is a different column: `newCatalogOptionSchema.label` is 64.
 * A typed answer stands in for an entry nobody has published yet, so the lab
 * has to be able to publish it later under the same name, and 65 to 80
 * characters was exactly the range where it could not. It also made
 * listedLikeTyped structurally unable to match such a name, so the nudge that
 * offers the swap was dead there.
 */
export const MAX_TYPED_CHOICE = 64;

export function listedChoice<Id extends number>(optionId: Id): Choice<Id> {
  return { kind: "listed", optionId };
}

/** Assignable to Choice<Id> for every Id, because the typed arm names no id. */
export function typedChoice(text: string): { readonly kind: "typed"; readonly text: string } {
  return { kind: "typed", text };
}

/**
 * The write guard.
 *
 * `strictObject` per arm is the half that does the work. Without it
 * `{ kind: "listed", optionId: 3, text: "Ti" }` would be accepted and the
 * stored row would carry both, which is the one state the owner ruled out. The
 * discriminator is what makes the refusal a parse rather than a check.
 *
 * The id is only bounded as a positive integer here. Whether it names a row the
 * caller may pick is a question about the database, and step-catalog.ts asks it
 * in two places for the two places a choice can sit: readStepMaterials for a
 * box a step answers once, and readStackedChoices for one it answers per layer.
 * A new home for a choice needs a third call there, because this schema proves
 * the shape and nothing about the row.
 */
export const choiceSchema: z.ZodType<Choice> = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("listed"), optionId: z.number().int().positive() }),
  z.strictObject({
    kind: z.literal("typed"),
    text: z.string().trim().min(1).max(MAX_TYPED_CHOICE),
  }),
]);

/**
 * A stored value read back as a choice, or null for anything unusable.
 *
 * Three shapes rather than one, and the third is history. 0018 rewrote every
 * stored materials object into the union above, so the bare-number arm is
 * unreachable in this database; it stays because the rule this surface holds
 * everywhere is that a row on disk is history and a reader must not throw over
 * one. STORED_STEP_PARAMS and readStoredDetails draw the same line.
 *
 * Null rather than a throw, for the reason storedStepMaterialsSchema drops an
 * unusable value: the alternative is a chip page that throws for every reader
 * with no migration having run, and only the write path can create the fact.
 */
export function readStoredChoice(raw: unknown): Choice | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? listedChoice(raw) : null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const held = raw as { kind?: unknown; optionId?: unknown; text?: unknown };
  // An object carrying both is refused rather than resolved in either
  // direction. It is not a value this surface can write, so the honest reading
  // of one is that nobody answered this box.
  if (held.optionId !== undefined && held.text !== undefined) return null;
  if (held.kind === "listed") {
    return typeof held.optionId === "number" && Number.isInteger(held.optionId) && held.optionId > 0
      ? listedChoice(held.optionId)
      : null;
  }
  if (held.kind === "typed") {
    if (typeof held.text !== "string") return null;
    const text = held.text.trim();
    return text.length === 0 ? null : typedChoice(text);
  }
  return null;
}

/**
 * The same value read as what a form is holding rather than as what a row
 * holds, which differs on exactly one state.
 *
 * `readStoredChoice` answers null for a typed answer with nothing in it,
 * correctly, because that is not a value a row may carry. A form may carry it:
 * choosing 기타 and typing are two keystrokes apart, and the box renders its own
 * state on every one of them. So a pen that round-trips its draft through the
 * stored reader cannot be used at all. Measured on the admin catalog's recipe
 * form, where choosing 기타(직접입력) drew `선택 안 함` back with no free box,
 * while the same control on a step's own pane worked; that is D260.
 *
 * `resistSelectivitiesOf` is the same answer one list deeper and says the same
 * thing about which side of the boundary the reader is on. It can take a blank
 * typed answer unconditionally, because a row the + has just added always holds
 * one. A box may instead be unanswered, and that has to stay unanswered rather
 * than open a free box nobody asked for, so absence and blankness are told apart
 * here.
 *
 * Nothing stored can reach the blank arm: `choiceSchema` refuses it at the write
 * boundary and `hasBlankTypedChoice` is what stops a form sending one.
 */
export function readDraftChoice(raw: unknown): Choice | undefined {
  const stored = readStoredChoice(raw);
  if (stored !== null) return stored;
  if (typeof raw !== "object" || raw === null) return undefined;
  const held = raw as { kind?: unknown; optionId?: unknown; text?: unknown };
  const blank =
    held.kind === "typed" &&
    held.optionId === undefined &&
    typeof held.text === "string" &&
    held.text.trim() === "";
  return blank ? typedChoice("") : undefined;
}

/** The id a choice names, or undefined for one somebody typed. Every reader that resolves a choice to a row goes through this. */
export function listedIdOf<Id extends number>(choice: Choice<Id> | undefined): Id | undefined {
  return choice !== undefined && choice.kind === "listed" ? choice.optionId : undefined;
}

/**
 * Whether any box is sitting on 기타 with nothing typed in it.
 *
 * A form may hold that state and a row may not, which is the one asymmetry the
 * free box introduces: choosing 기타 and typing are two keystrokes apart, and a
 * control that refused the gap between them could not be used. So the form
 * carries it, this names it, and the save is blocked with a sentence rather
 * than sent for the server to answer `invalid_input`. stagesIncomplete does the
 * same job for a spin stage missing one of its two numbers.
 */
export function hasBlankTypedChoice(choices: Iterable<Choice | undefined>): boolean {
  for (const choice of choices) {
    if (choice !== undefined && choice.kind === "typed" && choice.text.trim() === "") return true;
  }
  return false;
}

/** Whether two answers are the same answer. Used wherever a save has to prove it changed nothing. */
export function sameChoice(left: Choice | undefined, right: Choice | undefined): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.kind === "listed" && right.kind === "listed") return left.optionId === right.optionId;
  if (left.kind === "typed" && right.kind === "typed") return left.text === right.text;
  return false;
}

/** What a reader sees for a typed answer, which is the text and a mark that nobody published it. */
export interface NamedChoice {
  readonly id: number;
  readonly label: string;
  readonly labelEn: string | null;
}

/**
 * The published entry whose name reads the same as what somebody typed, or
 * null.
 *
 * THIS IS A NOTICE AND NOT A PROMOTION. A typed answer stays a typed answer
 * forever, even once the manager publishes an entry under that exact name.
 * Three reasons, and the first is the one that decides it. A step is a record
 * of what was run, and this surface already holds that a step keeps naming what
 * it named: resolveOptions filters on nothing so a retired chemistry still
 * reads on the step that used it. Rewriting a designer's own words into
 * somebody else's row id would be the same loss from the other end. Second, the
 * match is on a label and this catalog carries two of them per entry, so "the
 * same name" is ambiguous and a promotion would have to pick. Third, a
 * promotion means a page load mutates a row, and every read on this surface is
 * a server component.
 *
 * So the page says it instead, and the designer switches if they want to. The
 * comparison is case-folded and trimmed across both names, because somebody who
 * typed `su-8 3005` and somebody who published `SU-8 3005` mean the same thing.
 */
export function listedLikeTyped<T extends NamedChoice>(text: string, options: readonly T[]): T | null {
  const wanted = text.trim().toLowerCase();
  if (wanted.length === 0) return null;
  return (
    options.find(
      (option) =>
        option.label.trim().toLowerCase() === wanted ||
        (option.labelEn ?? "").trim().toLowerCase() === wanted,
    ) ?? null
  );
}
