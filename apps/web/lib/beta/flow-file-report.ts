import { translate, type Lang } from "@/lib/i18n";
import { NBSP } from "./fact-run";
import type { FlowFileLayout } from "./flow-file-names";
import type { PlacedLayer } from "./flow-file-preview";
import { say, type Remark } from "./flow-file-says";

/** One problem on a line of its own, with the value the file wrote there. */
export function remarkSaid({ says, value }: Remark, lang: Lang): string {
  return value === null ? says : `${says}. ${say("betaFlowFileValueNow", lang, { value })}`;
}

export interface NoticeGroup {
  readonly says: string;
  /** Each place it is true of, with the value written there. */
  readonly places: readonly string[];
}

/** The notices by what they say, because a file full of unlisted names says one thing about every one of them. */
export function noticeGroups(notices: readonly Remark[]): readonly NoticeGroup[] {
  return [...new Set(notices.map((notice) => notice.says))].map((says) => ({
    says,
    places: notices
      .filter((notice) => notice.says === says)
      .map(({ where, value }) => (value === null ? where : `${where}: ${value}`)),
  }));
}

/** What 오류 복사 copies: the request and every problem with its path, so an assistant needs nothing else to act on it. In plain spaces, since it is read as text and has no line to break. */
export function problemReport(problems: readonly Remark[], more: number, lang: Lang): string {
  return [
    translate("betaFlowFileReportAsk", lang),
    "",
    ...problems.map(
      (problem, index) =>
        `${index + 1}. ${problem.where}${problem.path === null ? "" : ` (${problem.path})`}: ${remarkSaid(problem, lang)}`,
    ),
    ...(more === 0 ? [] : [say("betaFlowFileMore", lang, { count: more })]),
  ]
    .join("\n")
    .replaceAll(NBSP, " ");
}

/** The layers the flow names and the chosen layout does not draw. With no layout chosen there is nothing to hold them against. */
export function layersNotDrawn(layers: readonly PlacedLayer[], layout: FlowFileLayout | undefined): readonly string[] {
  return layout === undefined
    ? []
    : layers.filter(({ key }) => !layout.layers.includes(key)).map(({ where, key }) => `${where}: ${key}`);
}
