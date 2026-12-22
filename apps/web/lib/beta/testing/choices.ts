import { listedChoice, type Choice } from "../choice";

/**
 * A map of option ids read as the answers a form sends, which is what every
 * materials fixture in these tests is.
 *
 * It exists because the wire shape changed and the fixtures did not have to
 * mean anything different. A test that names a resist is still naming that
 * resist; it is the spelling of "named out of the list" that grew a second
 * sibling, and writing `{ kind: "listed", optionId: resist }` seventy times
 * would bury what each test is about under the one fact they all share.
 *
 * Deliberately only the listed half. A typed answer is the new behaviour, so
 * the tests that exercise it write it out in full and are legible as the ones
 * that are about it.
 */
export function asChoices(ids: Readonly<Record<string, number>>): Record<string, Choice> {
  return Object.fromEntries(Object.entries(ids).map(([key, id]) => [key, listedChoice(id)]));
}
