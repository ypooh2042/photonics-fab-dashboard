import { hasIntro } from "@/lib/beta/intro-files";
import Intro, { IntroPreview } from "../intro/Intro";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { frameClass } from "@/lib/beta/page-frame";
import SignupForm from "./SignupForm";

export default async function BetaSignupPage() {
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{t("betaSignupHeading")}</h1>
      <p className="body">{t("betaSignupIntro")}</p>
      <SignupForm>
        {hasIntro() && <Intro><IntroPreview /></Intro>}
      </SignupForm>
    </section>
  );
}
