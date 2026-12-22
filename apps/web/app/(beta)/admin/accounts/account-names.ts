import type { AccountSummary } from "@/lib/beta/accounts";
import { FACT_SEPARATOR, NBSP } from "@/lib/beta/fact-run";
import { displayNameFor } from "@/lib/beta/person-name";
import { nameTail, uniqueNames } from "@/lib/beta/unique-names";
import type { Lang } from "@/lib/i18n";

/**
 * What the controls on each roster row call their person, which is the display
 * name until two accounts share one and then the login ID as well.
 *
 * D277. A row cannot answer this, because whether 김하나 is one person or two is
 * a fact about the list. The page answers it, and the ladder is
 * lib/beta/unique-names.ts' as it is on the flow list and the layout shelf.
 *
 * BOTH LANGUAGES AND NOT THE READER'S. The debt line asked for a client
 * boundary, because a row's name follows the client language toggle and a name
 * the server resolved would be the old language until the refresh behind that
 * press lands. Handing the row both closes that without one: the row picks with
 * the `lang` it already picks its visible name with, so the two cannot disagree
 * for a moment. Each language climbs on its own, because two people can share an
 * English name and not a Korean one.
 */
type AccountName = { readonly label: string; readonly login: string | null };
export type AccountNames = Readonly<Record<Lang, AccountName>>;

/**
 * The display name as it is heard. A run of spaces is one space to a browser
 * computing an accessible name, so two names differing only there are one name,
 * and the ladder has to be told so. Restore its separator after folding
 * spaces so its final sweep also catches a literal "김하나 · hana_one"
 * matching the name it built for another account (the dot follows a NBSP).
 */
function heardName(account: AccountSummary, lang: Lang): string {
  return displayNameFor(account, lang)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replaceAll(FACT_SEPARATOR.replace(NBSP, " "), FACT_SEPARATOR);
}

/**
 * A RETIRED ROW IS NOT IN THE LADDER, for the reason slot-naming.ts gives about
 * a card with no controls: it draws nothing to press, so there is nothing for a
 * living namesake to be told apart from. `username` is null on exactly those
 * rows, and UNIQUE on the rest, so one rung always settles a pair.
 */
function namesIn(accounts: readonly AccountSummary[], lang: Lang): ReadonlyMap<number, AccountName> {
  const named = uniqueNames(
    accounts.flatMap((account) =>
      account.username === null
        ? []
        : [
            {
              key: account.userId,
              facts: [heardName(account, lang)],
              tiebreakers: [account.username],
            },
          ],
    ),
  );
  return new Map(
    named.map(({ key, name, facts, tiebreakers }) => {
      // The final sweep can add a key to either row. Only a login ID belongs
      // beside the phrase or the holder's name, never that key.
      const first = nameTail(facts[0], name)?.split(FACT_SEPARATOR)[0];
      return [key, { label: name, login: first === tiebreakers[0] ? first : null }];
    }),
  );
}

export function nameAccounts(
  accounts: readonly AccountSummary[],
): readonly { readonly account: AccountSummary; readonly names: AccountNames }[] {
  const ko = namesIn(accounts, "ko");
  const en = namesIn(accounts, "en");
  return accounts.map((account) => ({
    account,
    names: {
      ko: ko.get(account.userId) ?? { label: heardName(account, "ko"), login: null },
      en: en.get(account.userId) ?? { label: heardName(account, "en"), login: null },
    },
  }));
}
