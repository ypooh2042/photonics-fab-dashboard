import { redirect } from "next/navigation";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { resolveSession } from "@/lib/beta/session";
import { frameClass } from "@/lib/beta/page-frame";
import PasswordForm from "./PasswordForm";

export default async function BetaPasswordPage() {
  const outcome = await resolveSession();
  if (outcome.kind === "blocked") redirect("/pending");
  if (outcome.kind !== "active" && outcome.kind !== "password_change_only") {
    redirect("/signin?next=%2Fpassword");
  }

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const forced = outcome.kind === "password_change_only";

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{t("betaPasswordHeading")}</h1>
      {forced ? <p className="body">{t("betaPasswordResetIntro")}</p> : null}
      <PasswordForm />
    </section>
  );
}
