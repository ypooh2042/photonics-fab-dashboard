import Link from "next/link";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { factRun } from "@/lib/beta/fact-run";
import { displayNameFor } from "@/lib/beta/person-name";
import { requireActive } from "@/lib/beta/session";
import { formatBytes } from "@/lib/beta/bytes";
import { getStorageUsage } from "@/lib/beta/storage";
import { frameClass } from "@/lib/beta/page-frame";
import LogoutButton from "./LogoutButton";

export default async function BetaAccountPage() {
  const me = await requireActive("/account");
  const usage = getStorageUsage(me);
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{t("betaAccountHeading")}</h1>
      <p className="body">
        {displayNameFor(me, lang)} ({me.username})
      </p>
      <p className="meta">
        {factRun([
          `${t("betaAccountStatusLabel")} ${t("betaStatusActive")}`,
          ...(me.office === "admin" ? [t("betaAccountAdminBadge")] : []),
          t(me.isSlotOperator ? "betaAccountSlotOperatorYes" : "betaAccountSlotOperatorNo"),
        ])}
      </p>
      <p className="body">
        {/* Named, and the same name /layouts gives it. D143: this was the
            second bare bracket after that page's, and a figure nobody has
            named is a figure a reader assigns a meaning to.

            THE COUNT WAS LEAVING ITS NAME BEHIND, which is what made this a
            `factRun` rather than one `unbroken` on the name alone. Measured at
            360 in both themes on the admin's own page before this: `저장된
            레이아웃 수 0` came back `lines: 2`, so the line ended on 수 and the
            next began with the figure. `unbroken` was already protecting the
            name's two spaces and the one in front of the figure was the one
            that cost something. */}
        {factRun([
          `${t("betaAccountStorage")} ${formatBytes(usage.usedBytes)} / ${formatBytes(usage.quotaBytes)}`,
          `${t("betaLayoutsStorageLayouts")} ${usage.layoutCount}`,
        ])}
      </p>
      <div className="record-actions">
        {/* THE DESTINATION'S OWN HEADING AND NOT THE BAR'S WORD FOR IT, which
            is D212. This link said `betaLayoutsNav`, the string the bar above it
            already spends on the same route, so `내 레이아웃` answered two
            controls on this one page: a reader got no harm, both go to the same
            place, but every tool that presses a name presses the bar, and the
            harness states that rule about itself.

            The two links beside it already take the destination's heading, and
            they are why this is the one that was wrong rather than a new idea:
            `비밀번호 변경` is /password's h1 and `계정 관리` is the roster's.
            `betaLayoutsHeading` is /layouts' h1, so the row now names three
            headings in one grammar, and the name a reader hears differs from the
            bar's by one word in both languages. */}
        <Link className="text-link" href="/layouts">
          {t("betaLayoutsHeading")}
        </Link>
        <Link className="text-link" href="/password">
          {t("betaPasswordHeading")}
        </Link>
        {me.office === "admin" ? (
          <Link className="text-link" href="/admin/accounts">
            {t("betaAccountNavAdmin")}
          </Link>
        ) : null}
        <LogoutButton />
      </div>
    </section>
  );
}
