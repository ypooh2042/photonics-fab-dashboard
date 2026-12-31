import Link from "next/link";
import { cookies } from "next/headers";
import "./design-system.css";
import BetaNav from "./BetaNav";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { displayNameFor } from "@/lib/beta/person-name";
import { visibleNav } from "@/lib/beta/page-frame";
import { canEditCatalog, resolveSession } from "@/lib/beta/session";
import { THEME_COOKIE, themeChoice } from "@/lib/beta/theme";

/**
 * The one bar every page sits under, and the theme it is drawn in.
 *
 * It was two. A black bar carried the old product's name and a way back to it,
 * and a frosted strip under it carried where you were. app/(beta)/BetaNav.tsx
 * holds what the one bar carries now and why it is in that order.
 *
 * THE THEME IS STAMPED HERE, on the server, from a cookie, and that is the whole
 * of why there is no flash of the wrong theme. The first bytes the browser gets
 * already say which theme they are, where a `localStorage` read in an effect
 * paints one theme and then replaces it. No attribute at all is the third
 * state, a reader who has never chosen, and that one keeps following
 * `prefers-color-scheme` the way this surface did for everybody before the
 * control existed.
 */
export default async function BetaLayout({ children }: { children: React.ReactNode }) {
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  // The non-throwing read, because this shell also wraps the login and signup
  // pages. Authorization is each page's own job. Under React.cache this shares
  // one database read with whichever page renders inside it.
  const outcome = await resolveSession();
  const signedIn = outcome.kind === "active" ? outcome.caller : null;
  const theme = themeChoice((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <div className="beta-root" data-theme={theme}>
      <BetaNav
        entries={visibleNav({
          isAdmin: signedIn?.office === "admin",
          editsCatalog: signedIn !== null && canEditCatalog(signedIn),
        })}
        act={
          signedIn ? (
            <Link className="text-link-nav" href="/account">
              {displayNameFor(signedIn, lang)}
            </Link>
          ) : (
            // The doc's persistent primary CTA, and on this surface it is
            // honestly primary: nothing under / answers to a reader who is
            // not signed in.
            <Link className="button-primary" href="/signin">
              {t("betaAccountNavLogin")}
            </Link>
          )
        }
      />

      <main>{children}</main>
    </div>
  );
}
