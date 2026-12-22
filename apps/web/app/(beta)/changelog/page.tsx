import { RELEASES } from "@/lib/beta/changelog";
import { frameClass } from "@/lib/beta/page-frame";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";
import ChangelogHistory from "./ChangelogHistory";
import MarkChangelogSeen from "./MarkChangelogSeen";

/**
 * The update log. No account check, on purpose: the badge that leads here sits
 * in the bar a signed-out reader sees too, the shared site password still
 * stands in front of it, and every line on it is already public in
 * lib/beta/changelog.ts.
 */
export default async function BetaChangelogPage() {
  const lang = await getServerLang();
  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{translate("betaChangelogHeading", lang)}</h1>
      <ChangelogHistory releases={RELEASES} lang={lang} />
      <MarkChangelogSeen />
    </section>
  );
}
