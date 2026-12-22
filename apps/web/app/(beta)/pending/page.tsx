import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { resolveSession } from "@/lib/beta/session";
import type { AccountStatus } from "@/lib/beta/account-state";
import { frameClass } from "@/lib/beta/page-frame";

const HEADING_FOR: Readonly<Record<Extract<AccountStatus, "pending" | "suspended" | "deleted">, DictKey>> = {
  pending: "betaStatusPending",
  suspended: "betaStatusSuspended",
  deleted: "betaStatusDeleted",
};

export default async function BetaPendingPage() {
  const outcome = await resolveSession();
  if (outcome.kind === "active") redirect("/account");
  if (outcome.kind === "password_change_only") redirect("/password");
  if (outcome.kind !== "blocked") redirect("/signin");

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const headingKey = outcome.status in HEADING_FOR ? HEADING_FOR[outcome.status as keyof typeof HEADING_FOR] : "betaStatusPending";

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{t("betaPendingHeading")}</h1>
      <p className="body">{t(headingKey)}</p>
      {outcome.statusNote ? (
        <p className="notice">
          {t("betaPendingReasonLabel")} {outcome.statusNote}
        </p>
      ) : null}
      <p className="body">{t("betaPendingNoChannel")}</p>
      <Link className="text-link" href="/signin">
        {t("betaPendingBackToLogin")}
      </Link>
    </section>
  );
}
