import type { DictKey } from "@/lib/i18n";

/**
 * What each feature's first-use guide says, card by card.
 *
 * 기능 신규 이용자에 대한 팝업 형태의 사용법 안내서 제공. The words are in
 * lib/i18n.ts, the pictures are in app/(beta)/guide/GuideFigure.tsx under the
 * name given here, and nothing else has to change for a deck to gain a card,
 * lose one or say something different.
 */

/** The four pages that have a guide, each on its first screen alone. */
export type GuideFeature = "chips" | "layouts" | "slots" | "loadings";

/**
 * A set of cards. 모의 JobMaker has two: `loadings` is about making a Job by
 * hand, and `suggestedJob` is about reading the one 추천 Job 생성 has just made,
 * because telling that reader to make a Job would be telling them to do it twice.
 */
export type GuideDeck = GuideFeature | "suggestedJob";

export type GuideFigureName =
  | "chipWithoutLayout"
  | "standardFlow"
  | "stepProgress"
  | "layoutRules"
  | "layoutTools"
  | "layoutMarks"
  | "slotCalendar"
  | "slotBooking"
  | "jobMarkers"
  | "jobPattern"
  | "suggestedJob";

export interface GuideCard {
  readonly figure: GuideFigureName;
  readonly heading: DictKey;
  /** One sentence or two to a line, each its own paragraph. */
  readonly lines: readonly DictKey[];
}

/** One to three cards, held by the type so a fourth does not compile. */
type Cards =
  | readonly [GuideCard]
  | readonly [GuideCard, GuideCard]
  | readonly [GuideCard, GuideCard, GuideCard];

/** What a feature's ? and its popup are called. */
export const GUIDE_NAMES: Readonly<Record<GuideFeature, DictKey>> = {
  chips: "betaGuideChips",
  layouts: "betaGuideLayouts",
  slots: "betaGuideSlots",
  loadings: "betaGuideLoadings",
};

export const GUIDE_DECKS: Readonly<Record<GuideDeck, Cards>> = {
  chips: [
    {
      figure: "chipWithoutLayout",
      heading: "betaGuideChipsStart",
      lines: ["betaGuideChipsStartWho", "betaGuideChipsStartNoFile"],
    },
    {
      figure: "standardFlow",
      heading: "betaGuideChipsFlow",
      lines: ["betaGuideChipsFlowGenerate", "betaGuideChipsFlowSaves"],
    },
    {
      figure: "stepProgress",
      heading: "betaGuideChipsProgress",
      lines: ["betaGuideChipsMark", "betaGuideChipsMeasure", "betaGuideChipsFinish"],
    },
  ],
  // Read the rules before drawing. The marks tool makes a second layout to pick on the chip.
  layouts: [
    {
      figure: "layoutRules",
      heading: "betaGuideLayoutsRules",
      lines: ["betaGuideLayoutsRulesRead", "betaGuideLayoutsRulesRequired"],
    },
    {
      figure: "layoutTools",
      heading: "betaGuideLayoutsUpload",
      lines: ["betaGuideLayoutsUploadAnalysis", "betaGuideLayoutsUploadTools"],
    },
    {
      figure: "layoutMarks",
      heading: "betaGuideLayoutsMarks",
      lines: ["betaGuideLayoutsMarksAdd", "betaGuideLayoutsMarksChoose", "betaGuideLayoutsMarksStep"],
    },
  ],
  slots: [
    {
      figure: "slotCalendar",
      heading: "betaGuideSlotsCalendar",
      lines: ["betaGuideSlotsCalendarDay", "betaGuideSlotsCalendarStep"],
    },
    {
      figure: "slotBooking",
      heading: "betaGuideSlotsBook",
      lines: ["betaGuideSlotsBookPick", "betaGuideSlotsBookFinish"],
    },
  ],
  loadings: [
    {
      figure: "jobMarkers",
      heading: "betaGuideLoadingsJob",
      lines: ["betaGuideLoadingsPractice", "betaGuideLoadingsJobAdd", "betaGuideLoadingsJobMarkers"],
    },
    {
      figure: "jobPattern",
      heading: "betaGuideLoadingsPattern",
      lines: ["betaGuideLoadingsPatternImport", "betaGuideLoadingsPatternLayers"],
    },
  ],
  suggestedJob: [
    {
      figure: "suggestedJob",
      heading: "betaGuideSuggested",
      lines: ["betaGuideLoadingsPractice", "betaGuideSuggestedJob", "betaGuideSuggestedPatterns"],
    },
  ],
};
