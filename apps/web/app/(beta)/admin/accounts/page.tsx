import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { listAccounts } from "@/lib/beta/accounts";
import { designationsFor, soleHolders } from "@/lib/beta/equipment-designation";
import { displayNameFor } from "@/lib/beta/person-name";
import { requireAdmin } from "@/lib/beta/session";
import { ACCOUNTS_HREF } from "@/lib/beta/admin-menu";
import { frameClass } from "@/lib/beta/page-frame";
import { RECORD_LIST } from "@/lib/beta/record-shape";
import AdminMenu from "../../AdminMenu";
import AccountRow from "./AccountRow";
import { nameAccounts } from "./account-names";

export default async function BetaAdminAccountsPage() {
  // listAccounts takes an AdminCaller, and the only way to get one is this
  // call, so there is no version of this page that reads the list without the
  // office check and still compiles.
  const admin = await requireAdmin("/admin/accounts");
  const accounts = listAccounts(admin);
  // D277. Named over the whole list before it is split, because whether a
  // display name is one person's is a fact about everybody.
  const rows = nameAccounts(accounts);
  // A retired row is history rather than a queue to work through, so it leaves
  // the list the admin acts on entirely.
  const current = rows.filter(({ account }) => account.status !== "deleted");
  const past = rows.filter(({ account }) => account.status === "deleted");
  // D126. Worked out once over the whole roster, because whether CVD is free is
  // a fact about everybody and a row holds only its own slice of that.
  // Over `rows` and not `current`, so a machine a retired row still names
  // is not reported free; retiring clears those rows in the same transaction as
  // the grant, so the two agree and this is the honest read of the list in hand
  // rather than a guess about which rows the filter dropped.
  // Give held machines the same names as the roster, including the login
  // only where needed. Pass just the fields a designation actually uses.
  const holders = soleHolders(
    rows.map(({ account, names }) => {
      const holder = (lang: Lang) => {
        const name = displayNameFor(account, lang);
        return names[lang].login ? `${name} (${names[lang].login})` : name;
      };
      return {
        userId: account.userId,
        equipment: account.equipment,
        displayName: holder("ko"),
        displayNameEn: holder("en"),
      };
    }),
  );
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <h1 className="display-md">{t("betaAdminHeading")}</h1>
      {/* The same strip the catalog page draws, which is what the owner asked
          for: 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. Before this
          the roster was reachable only from the bar, so an admin who had opened
          the catalog had to go back up to it. `ACCOUNTS_HREF` rather than the
          literal, so this page and the menu cannot come to spell one route two
          ways. */}
      <AdminMenu current={ACCOUNTS_HREF} isAdmin lang={lang} />
      {accounts.length === 0 ? <p className="notice">{t("betaAdminEmpty")}</p> : null}
      <div className={RECORD_LIST}>
        {current.map(({ account, names }) => (
          <AccountRow
            key={account.userId}
            account={account}
            names={names}
            isSelf={account.userId === admin.userId}
            designations={designationsFor(account, holders)}
          />
        ))}
      </div>
      {past.length > 0 ? (
        <div className="record-group-past">
          <h2 className="tagline">{t("betaAdminPastMembers")}</h2>
          <p className="meta">{t("betaAdminPastMembersIntro")}</p>
          <div className={RECORD_LIST}>
            {past.map(({ account, names }) => (
              <AccountRow
                key={account.userId}
                account={account}
                names={names}
                isSelf={false}
                designations={designationsFor(account, holders)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
