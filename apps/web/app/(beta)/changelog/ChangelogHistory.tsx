import { CHANGE_KINDS, type ChangeKind, type ChangeLine, type Release } from "@/lib/beta/changelog";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { translate, type DictKey, type Lang } from "@/lib/i18n";

const KIND_LABEL: Readonly<Record<ChangeKind, DictKey>> = {
  added: "betaChangelogKindAdded",
  changed: "betaChangelogKindChanged",
  fixed: "betaChangelogKindFixed",
};

interface Day {
  readonly day: string;
  readonly lines: readonly ChangeLine[];
}

/**
 * A release's lines by the day they shipped, newest day first, and within a day
 * new before changed before fixed.
 *
 * By day rather than by kind, because the page is where a reader catches up on
 * what happened while they were away, and a month of lines sorted into three
 * piles loses the one thing that question asks for, which is when.
 */
export function daysOf(release: Release): Day[] {
  const byDay = new Map<string, ChangeLine[]>();
  for (const line of release.lines) {
    const day = line.date ?? release.date;
    byDay.set(day, [...(byDay.get(day) ?? []), line]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([day, lines]) => ({
      day,
      lines: [...lines].sort((a, b) => CHANGE_KINDS.indexOf(a.kind) - CHANGE_KINDS.indexOf(b.kind)),
    }));
}

export default function ChangelogHistory({ releases, lang }: { readonly releases: readonly Release[]; readonly lang: Lang }) {
  return (
    <div className="changelog">
      {releases.map((release) => (
        <section key={release.version} className="changelog-release">
          <h2>{`v${release.version}${FACT_SEPARATOR}${release.date}`}</h2>
          {daysOf(release).map(({ day, lines }) => (
            <section key={day} className="changelog-day">
              <h3>{day}</h3>
              <ul className="changelog-lines">
                {lines.map((line) => (
                  <li key={line.ko}>
                    <span className="changelog-kind" data-kind={line.kind}>
                      {translate(KIND_LABEL[line.kind], lang)}
                    </span>
                    <span>{line[lang]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
    </div>
  );
}
