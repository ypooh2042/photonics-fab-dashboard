import type { Choice } from "./choice";

/**
 * Which developer goes with which resist, and what that narrows.
 *
 * The owner's rule is that 현상액은 레지스트와 짝으로 간다, and that the resist
 * chosen earlier in a flow decides which developers the exposure step offers.
 * 0017 holds the pairing as a table because it is a relation; this module holds
 * what the relation means to a form.
 *
 * Pure, with no database import, so the narrowing runs in the browser where the
 * designer is choosing and can be tested without an instance.
 */

/** A developer as the narrowing reads it. The ids are plain numbers because this runs against the view a page hands a client component. */
export interface PairedDeveloper {
  readonly id: number;
  readonly pairedResistIds: readonly number[];
}

/**
 * Which developers may be offered against the resist in force.
 *
 * TWO RULES, AND THE SECOND IS THE ONE WORTH ARGUING ABOUT. With no resist
 * chosen there is nothing to narrow by, so every developer stands. And a
 * developer the manager has not paired with anything stands against every
 * resist, rather than against none.
 *
 * That second rule is what makes this safe to turn on over a catalog that
 * already has developers in it. A pairing is something the manager adds; before
 * they have, the honest reading of an empty set is "nobody has said", and
 * reading it as "pairs with nothing" would empty every exposure step's
 * developer box the moment this shipped and give a manager adding a developer a
 * row no designer can pick.
 */
export function developersFor<T extends PairedDeveloper>(
  developers: readonly T[],
  resist: Choice | undefined,
): readonly T[] {
  // A THIRD CASE, AND IT IS THE ONE THAT MADE THIS A CHOICE RATHER THAN AN ID.
  // A resist the designer typed is not on any list, so no pairing can mention
  // it, and the second rule above read from that end says every developer
  // stands. Taking an id here and mapping a typed resist to undefined looked
  // the same and was not: resistInForce would then walk past it to an earlier
  // coating's resist and narrow the box by a resist the chip is no longer
  // coated with.
  if (resist === undefined || resist.kind === "typed") return developers;
  return developers.filter(
    (developer) =>
      developer.pairedResistIds.length === 0 || developer.pairedResistIds.includes(resist.optionId),
  );
}

/**
 * The resist in force at one step of a flow.
 *
 * The step's own resist when it names one, and otherwise the nearest one before
 * it. Both halves are the owner's sentence read honestly. An exposure step
 * names a resist of its own, because the dose that works is a property of the
 * resist being exposed, and that is the resist this step is actually about. An
 * exposure step that names none is still being run on whatever the coating step
 * above it put down, which is what 이전 단계에서 고른 레지스트 says.
 *
 * Takes the resist per step rather than the steps, so it never learns the shape
 * of a step view and the caller is the one place that knows the step being
 * edited reads its resist out of the draft rather than off the row.
 *
 * A CHOICE AND NOT AN ID, so a typed resist stops the walk. It is in force on
 * the chip exactly as a listed one is; what differs is that nothing can be
 * paired with it, which is developersFor's answer and not this walk's. With an
 * id, a typed resist was indistinguishable from no resist at all and the walk
 * ran past it to an earlier coating's.
 */
export function resistInForce(
  resistPerStep: readonly (Choice | undefined)[],
  index: number,
): Choice | undefined {
  for (let at = index; at >= 0; at -= 1) {
    const resist = resistPerStep[at];
    if (resist !== undefined) return resist;
  }
  return undefined;
}
