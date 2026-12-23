import { cookies } from "next/headers";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { factRun } from "@/lib/beta/fact-run";
import { listLayouts } from "@/lib/beta/layouts";
import { requireActive } from "@/lib/beta/session";
import { formatBytes } from "@/lib/beta/bytes";
import { getStorageUsage, storageFillLevel } from "@/lib/beta/storage";
import { frameClass } from "@/lib/beta/page-frame";
import { chipsByLayout } from "@/lib/beta/flows";
import { LAYOUT_VIEW_COOKIE, layoutViewChoice } from "@/lib/beta/layout-shelf";
import { displayLayoutName } from "@/lib/beta/layout-name";
import { nameTail, uniqueNames } from "@/lib/beta/unique-names";
import FeatureGuide from "../guide/FeatureGuide";
import LayoutShelf from "./LayoutShelf";

export default async function BetaLayoutsPage() {
  const me = await requireActive("/layouts");
  const layouts = listLayouts(me);
  // The join happens here, where both reads already are, and the shelf is handed
  // one record per layout rather than a list and a map to look it up in.
  // lib/beta/flows.ts says why the names travel with the page instead of waiting
  // for the press that opens them.
  const usedBy = chipsByLayout(me);
  /**
   * D49. The ladder's rung is the file size, because that is what this record
   * shows beside its name and it separates two different files a designer has
   * given one name. Two uploads of the SAME file collide on it by construction
   * (byte identical, so same size and same extent) and fall through to the id,
   * which is then the only thing that tells them apart and so the honest
   * answer rather than a compromise. lib/beta/unique-names.ts holds the rule.
   *
   * D182 IS WHY THE TAIL COMES BACK OUT, and it is a read of this ladder
   * rather than a second one. Whatever the ladder reached, the record shows
   * it, so the reader who can see is told what the reader who listens was
   * already told. An upload time was tried here first and was the wrong fact:
   * `formatLabTime` is minute resolution, so three uploads made in one minute
   * print one string, and two readers independently measured it separating
   * nothing on the scene that motivated it while costing sixteen characters on
   * every row of eleven. app/(beta)/layouts/LayoutRecord.tsx draws it.
   */
  const records = uniqueNames(
    layouts.map((layout) => ({
      key: layout.id,
      facts: [displayLayoutName(layout.originalFilename)],
      tiebreakers: [formatBytes(layout.gdsByteSize)],
      layout,
      usedBy: usedBy.get(layout.id) ?? [],
    })),
  ).map(({ layout, usedBy: users, name }) => ({
    layout,
    usedBy: users,
    rowName: name,
    rowTail: nameTail(displayLayoutName(layout.originalFilename), name),
  }));
  const usage = getStorageUsage(me);
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  // The shape is read here, on the server, so the first bytes the browser gets
  // are already cards or already rows. app/(beta)/layouts/LayoutShelf.tsx
  // says why that is worth a cookie and why the press itself is not a round trip.
  const view = layoutViewChoice((await cookies()).get(LAYOUT_VIEW_COOKIE)?.value);
  // Not rounded to a whole percent. 7.80 MiB of the 3.00 GiB allowance is 0.254%,
  // and Math.round made that 0, so the fill was declared at `width: 0%` and
  // every pixel the reader saw came from the stylesheet's minimum.
  const filledPercent = Math.min(100, (usage.usedBytes / Math.max(1, usage.quotaBytes)) * 100).toFixed(3);

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      <FeatureGuide feature="layouts" readerId={me.userId}>
        <LayoutShelf
          records={records}
          initialView={view}
          meter={
            <div>
              {/* The layout count as a named fact rather than a bracket, joined
                  with the separator this page's other facts lines use.
                  lib/i18n.ts's own entry holds what it used to count.

                  THE RUN IS THE DECLARATION'S NOW AND NOT HAND-SPELLED, which
                  also took the break out from in front of the count. Measured at
                  360 in both themes before this: `저장된 레이아웃 수 2` came back
                  `lines: 2`, the same reading /account's own copy of this
                  line gives. */}
              <p className="meta">
                {factRun([
                  `${t("betaLayoutsStorageHeading")} ${formatBytes(usage.usedBytes)} / ${formatBytes(usage.quotaBytes)}`,
                  `${t("betaLayoutsStorageLayouts")} ${usage.layoutCount}`,
                ])}
              </p>
              {/* The width is the only data-driven value on the page, so it is the
                  one inline style; the colour comes from the level rather than from a
                  threshold spelled out here. An allowance with nothing in it renders
                  no fill at all rather than one of zero width, which is what lets the
                  stylesheet give every fill that does render a visible minimum. */}
              <div className="quota-bar" data-fill={storageFillLevel(usage)}>
                {usage.usedBytes > 0 ? (
                  <div className="quota-bar-fill" style={{ width: `${filledPercent}%` }} />
                ) : null}
              </div>
            </div>
          }
        />
      </FeatureGuide>
    </section>
  );
}
