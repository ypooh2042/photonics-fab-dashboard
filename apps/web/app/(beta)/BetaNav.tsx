"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { currentEntry, type NavEntry } from "@/lib/beta/page-frame";
import BetaLanguageToggle from "./BetaLanguageToggle";
import BetaThemeToggle from "./BetaThemeToggle";
import VersionBadge from "./VersionBadge";

/** One nav exists per document, so the tray it opens can hold a fixed id. */
const TRAY_ID = "beta-nav-tray";

/**
 * The guard is not defensive. `hidePopover` throws on a popover that is not
 * showing, and both callers below run in states where it is already closed.
 */
function hideTray(panel: HTMLElement | null): void {
  if (panel !== null && panel.matches(":popover-open")) panel.hidePopover();
}

/**
 * The one bar, and everything in it.
 *
 * 지금 최상단에 까만색 줄, 그 아래 밝은 회색 탭 이렇게 되어있는데, 이거 어차피
 * 아예 이쪽으로 사이트를 나중에 넘어올거니까, 통합을 하자고. 아예 까만 줄에다가
 * 다 통합. There were two, a black bar naming the old product and a frosted
 * strip naming where you were, and between them they said this was two sites.
 * One site gets one bar: the name on the left, the destinations beside it, and
 * on the right the three things that are about the reader rather than the page.
 *
 * Right to left on that side, which is the order he gave it in: the language,
 * the theme, and the account. It reads 계정명 · 테마 · EN left to right, which
 * does put the account where a reader might not look for it first.
 *
 * Where you are is 흰바탕 모서리둥근사각형 under the destination's name rather
 * than the bold word it used to be, so the row reads as tabs and the one you
 * are on does not change width as it changes weight. In dark that ground is the
 * page's own near-black rather than white, which design-system.css explains.
 *
 * A width that cannot hold the row moves the destinations into a tray the
 * chevron beside the site's name opens. There are two such widths, because a
 * designer's four destinations and the admin's seven are not the same row, and
 * design-system.css holds both and says why the tray is a popover.
 *
 * A client component for one reason, that the current page is a fact about the
 * URL and the layout above it is a server component. `act` arrives as rendered
 * markup from that server component, so the signed-in reader's own name does
 * not need a second read of the session here.
 */
export default function BetaNav({
  entries,
  act,
}: {
  entries: readonly NavEntry[];
  act: React.ReactNode;
}) {
  const { t } = useLanguage();
  const pathname = usePathname();
  const here = currentEntry(pathname);
  const tray = useRef<HTMLElement>(null);

  // Closing is the one thing the browser's own popover does not do for us.
  // Arriving somewhere covers the back button and any navigation this component
  // did not start.
  useEffect(() => hideTray(tray.current), [pathname]);

  // Built once and rendered into both containers, so the row and the tray
  // cannot come to hold different destinations. Exactly one of the two is
  // display:none at any width, which is what keeps the list out of the tab
  // order and out of the accessibility tree twice.
  //
  // The press closes it as well as the arrival, for the one destination that is
  // not an arrival. Measured: pressing the entry the reader is already on does
  // not move the pathname, so the effect above never runs and the tray stayed
  // open over the page it had just been asked to show.
  const links = entries.map((entry) => (
    <Link
      key={entry.href}
      className="text-link-nav"
      href={entry.href}
      aria-current={entry.href === here?.href ? "page" : undefined}
      onClick={() => hideTray(tray.current)}
    >
      {t(entry.label)}
    </Link>
  ));

  return (
    <>
      <header className="global-nav">
        {/* The name is on the link as well as in it, because under 480px the
            words come off the bar and the mark carries it alone. A link whose
            only child is a background image has no name at all, and this is the
            one control here whose name cannot change with the theme or the
            width. */}
        <Link className="global-nav-brand" href="/" aria-label="KIMGROUP PDK">
          {/* A CSS background rather than an <img>, so the icon the owner is
              going to replace is one url in one rule. */}
          <span className="global-nav-mark" />
          <span className="global-nav-name">KIMGROUP PDK</span>
        </Link>

        <VersionBadge />

        {/* Beside the name rather than at the far end, where it would land to
            the right of the language chip and break the right-hand order. */}
        <button
          className="global-nav-tray-toggle"
          type="button"
          aria-label={t("betaNavTrayOpen")}
          popoverTarget={TRAY_ID}
        >
          {/* A chevron rather than the doc's word for this control. The doc
              spends the hamburger on the global nav at its line 533, and two
              hamburgers on one screen meaning two different menus is worse than
              diverging from the word. A chevron under a strip says that strip
              opens, which is what this does. */}
          <svg
            viewBox="0 0 12 8"
            width="12"
            height="8"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M1 1.5 6 6.5 11 1.5" />
          </svg>
        </button>

        {/* The landmark is the row itself, so that under 735px hiding the row
            hides the landmark with it and the tray below is the only one left.
            Both carry the same name because they are the same thing at two
            widths, and never both at one width. */}
        <nav className="global-nav-links" aria-label={t("betaNavLabel")}>
          {links}
        </nav>

        <span className="global-nav-utility">
          {act}
          <BetaThemeToggle />
          <BetaLanguageToggle />
        </span>
      </header>

      {/* A sibling of the bar rather than a child of it, so a reader does not
          have to know that the top layer is exempt from a containing block to
          see where this panel hangs from. */}
      <nav
        className="global-nav-tray"
        id={TRAY_ID}
        popover="auto"
        ref={tray}
        aria-label={t("betaNavLabel")}
      >
        {links}
      </nav>
    </>
  );
}
