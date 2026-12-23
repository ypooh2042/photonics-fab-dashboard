import { hasIntro } from "@/lib/beta/intro-files";
import Intro, { IntroLink } from "../intro/Intro";
import { redirect } from "next/navigation";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { resolveSession } from "@/lib/beta/session";
import { frameClass } from "@/lib/beta/page-frame";
import { localPath } from "@/lib/local-path";
import LoginForm from "./LoginForm";

export default async function BetaLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const outcome = await resolveSession();
  if (outcome.kind === "active") redirect("/account");
  if (outcome.kind === "password_change_only") redirect("/password");

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const next = localPath((await searchParams).next) ?? "";

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{t("betaLoginHeading")}</h1>
      <LoginForm next={next} />
      {hasIntro() && <Intro><IntroLink /></Intro>}
    </section>
  );
}
