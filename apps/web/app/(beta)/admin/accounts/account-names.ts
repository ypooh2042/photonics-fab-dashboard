import type { AccountSummary } from "@/lib/beta/accounts";
import { displayNameFor } from "@/lib/beta/person-name";
import { uniqueNames } from "@/lib/beta/unique-names";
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
export type AccountNames = Readonly<Record<Lang, string>>;

/**
 * The display name as it is heard. A run of spaces is one space to a browser
 * computing an accessible name, so two names differing only there are one name,
 * and the ladder has to be told so.
 */
function heardName(account: AccountSummary, lang: Lang): string {
  return displayNameFor(account, lang).normalize("NFC").replace(/\s+/g, " ");
}

/**
 * A RETIRED ROW IS NOT IN THE LADDER, for the reason slot-naming.ts gives about
 * a card with no controls: it draws nothing to press, so there is nothing for a
 * living namesake to be told apart from. `username` is null on exactly those
 * rows, and UNIQUE on the rest, so one rung always settles a pair.
 */
function namesIn(accounts: readonly AccountSummary[], lang: Lang): ReadonlyMap<number, string> {
  return new Map(
    uniqueNames(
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
    ).map(({ key, name }) => [key, name]),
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
      ko: ko.get(account.userId) ?? heardName(account, "ko"),
      en: en.get(account.userId) ?? heardName(account, "en"),
    },
  }));
}
