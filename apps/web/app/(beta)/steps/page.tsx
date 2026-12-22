import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { STEP_TYPES } from "@/lib/beta/step-registry";
import { requireActive } from "@/lib/beta/session";
import { frameClass } from "@/lib/beta/page-frame";
import StepTypeCard from "./StepTypeCard";

/**
 * The eleven step types, as eleven cards.
 *
 * It answered two questions before this and now answers one. The second half
 * listed the eight catalogs with their options and every resist's spin curve,
 * grouped by catalog, and its own comment gave the reason: a resist that three
 * step types name is listed "once with one spin curve, rather than three times
 * with three copies of the same chart". That reasoning does not carry over, and
 * it is worth saying why rather than quietly dropping it.
 *
 * It is right about one page. Meeting the same chart three times in one scroll
 * is a page repeating itself. It is wrong about three pages: each reader opens
 * the one step type they are about to run, meets the resist there once, and
 * never sees the other two pages in that session. And the question a page about
 * one step type is actually asked is "what can I put in this one", which a list
 * grouped by catalog answers only by making the reader filter it. So the
 * options moved under the step types that draw on them, where a resist appears
 * on the coating page and the e-beam page because both of them really do take
 * one.
 *
 * The page keeps a heading and a sentence. Eleven cards with nothing above them
 * start mid-thought, and the bar says where you are in 14px of chrome rather
 * than in a title. The sentence is the only place that says the eleven are
 * fixed and that a card opens a page.
 *
 * No database read of any kind now. Nothing on this page changes between two
 * loads, which is what the registry being code means.
 */
export default async function BetaStepsPage() {
  await requireActive("/steps");
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <h1 className="display-md">{t("betaStepsHeading")}</h1>

      <div className="type-grid">
        {STEP_TYPES.map((stepType) => (
          <StepTypeCard key={stepType} stepType={stepType} lang={lang} />
        ))}
      </div>
    </section>
  );
}
