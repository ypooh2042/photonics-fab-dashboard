import Link from "next/link";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { adminMenuFor } from "@/lib/beta/admin-menu";

/**
 * The one strip that reaches everything an admin manages.
 *
 * 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. It was the catalog page's
 * own tab strip, written inline there, and the roster was reachable only from the
 * bar. Both pages render this now, so an admin who has opened either can walk to
 * the rest without going back up to the bar.
 *
 * A COMPONENT RATHER THAN THE SAME JSX ON TWO PAGES, which is the whole reason it
 * is a file: the moment the strip appears twice, one copy is where it comes to
 * list a different set of destinations from the other. lib/beta/admin-menu.ts
 * holds what is in it and in which order.
 *
 * NOT A CLIENT COMPONENT. Both callers are server components that have already
 * resolved the reader's language for their own headings, so the language comes in
 * as a prop and nothing here needs the context. `translate` is the same function
 * `getServerLang`'s callers use.
 *
 * `aria-current` IS THE WHOLE OF WHAT MARKS THE PAGE, matched on the href the
 * caller names rather than on a pathname read here. The catalog's three entries
 * share one pathname and differ by a search parameter, which `usePathname` could
 * not tell apart, and the caller is the one place that has already resolved which
 * tab it is drawing.
 */

export default function AdminMenu({
  current,
  isAdmin,
  lang,
}: {
  /** The entry to mark, as the href exactly as `ADMIN_MENU` spells it. */
  readonly current: string;
  /** Whether the reader is the site admin. An operator's strip leaves the roster out and is not called the admin menu. */
  readonly isAdmin: boolean;
  readonly lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  const strip = adminMenuFor(isAdmin);
  return (
    // `.catalog-tabs` and `.text-link-nav` are the classes the catalog page's own
    // strip already wore, which is the point: this is that strip, widened, and a
    // second set of rules for it would be a second look for one control.
    <nav className="catalog-tabs" aria-label={t(strip.label)}>
      {strip.entries.map((entry) => (
        <Link
          key={entry.href}
          className="text-link-nav"
          href={entry.href}
          /* Named for the strip, not for the destination, because the global bar
             above already answers to the destination's own word. Driven and
             measured at 1440 on both admin pages: `계정 관리` and `공정 항목
             관리` each answered two controls, the bar's link and this one, and
             the harness takes the first match, so every recipe that pressed
             either name pressed the bar and this strip could not be driven at
             all. The harness states that rule about itself, in
             references/finding-and-pressing.md of verify-fab-dashboard.

             THE BAR SAID `계정 관리` WHEN THAT WAS MEASURED. Unit 145 renamed it
             to `관리자 메뉴`, so that one collision is gone by the rename rather
             than by this attribute. The attribute stays, because the other half
             of the measurement did not move and because a name that is unique
             by luck is a name the next page can take. */
          aria-label={`${t(strip.label)} · ${t(entry.label)}`}
          aria-current={entry.href === current ? "page" : undefined}
        >
          {t(entry.label)}
        </Link>
      ))}
    </nav>
  );
}
