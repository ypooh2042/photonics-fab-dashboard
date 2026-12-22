import { FACT_SEPARATOR } from "./fact-run";
import type { DictKey } from "@/lib/i18n";
import type { AccountErrorCode } from "./errors";

/**
 * A layout's analysis, as the small state machine it is.
 *
 * Upload stores the GDS and nothing else, and the analysis happens afterwards
 * in a queue that runs one at a time (lib/beta/layout-analysis-queue.ts). So a
 * layout is in one of four states, and 0054 holds the same four as CHECKs on the
 * row. Only `ready` carries what the analyzer measured, which is what
 * lib/beta/layouts.ts's `Layout` type encodes.
 *
 * No browser-only or server-only import, because the card and the pickers read
 * these as well as the queue.
 */
export const LAYOUT_ANALYSIS_STATES = ["waiting", "analyzing", "ready", "failed"] as const;
export type LayoutAnalysisState = (typeof LAYOUT_ANALYSIS_STATES)[number];

/**
 * Why an analysis failed, which is what the card prints. The first two are
 * `analyzeLayout`'s own codes and the designer acts on them differently: a file
 * the analyzer cannot read, or an analyzer that did not answer.
 * `conversion_refused` is a tone conversion the analyzer turned down because
 * the gap opens no moat on some layer, which the queue meets before it analyzes
 * a converted layout. 정렬 마크 추가 has no failure of its own: its marks have
 * passed the route's schema, so a sidecar that refuses the merge is refusing
 * the file, which is `layout_unreadable`. Each is an `AccountErrorCode` so the
 * sentence comes off the one table every refusal already reads.
 */
export const LAYOUT_ANALYSIS_FAILURES = [
  "layout_unreadable",
  "analyzer_unreachable",
  "internal",
  "conversion_refused",
] as const satisfies readonly AccountErrorCode[];
export type LayoutAnalysisFailure = (typeof LAYOUT_ANALYSIS_FAILURES)[number];

/**
 * Whether 다시 분석 is offered for a failure, which is whether running the same
 * work again could answer differently.
 *
 * A refused conversion would not: the gap is stored on the row and the geometry
 * is the file's, so a retry asks the same question and gets the same refusal
 * after holding the analyzer for the length of a conversion. The remedy is a new
 * conversion from the original with another gap, which the sentence says. An
 * unreadable file is offered the press as it always was.
 */
export const RETRY_OFFERED: Readonly<Record<LayoutAnalysisFailure, boolean>> = {
  layout_unreadable: true,
  analyzer_unreachable: true,
  internal: true,
  conversion_refused: false,
};

/**
 * Every move a layout's analysis can make. Each SQL statement that changes
 * `analysis_state` reads its pair from here and matches on `from`, so a move
 * from any other state changes nothing and the statement reports it.
 *
 * Nothing leaves `ready`. A chip or a placement that names a ready layout can
 * trust its layers for good.
 */
export const LAYOUT_ANALYSIS_MOVES = {
  claim: { from: "waiting", to: "analyzing" },
  finish: { from: "analyzing", to: "ready" },
  fail: { from: "analyzing", to: "failed" },
  /** At server start, for the analysis a restart cut off. */
  requeue: { from: "analyzing", to: "waiting" },
  /** 다시 분석. */
  retry: { from: "failed", to: "waiting" },
} as const satisfies Record<string, { from: LayoutAnalysisState; to: LayoutAnalysisState }>;

/** Still on its way to an answer, which is when a card spins and the shelf polls. */
export function analysisInProgress(state: LayoutAnalysisState): boolean {
  return state === "waiting" || state === "analyzing";
}

/**
 * What a picker prints beside a layout it shows and does not offer. Every
 * picker reads this one table, so a layout reads the same way in the flow
 * editor, the new-chip form and JobMaker's import.
 */
export const UNPICKABLE_KEYS: Readonly<Record<Exclude<LayoutAnalysisState, "ready">, DictKey>> = {
  waiting: "betaLayoutPickAnalyzing",
  analyzing: "betaLayoutPickAnalyzing",
  failed: "betaLayoutsAnalysisFailed",
};

/** A layout's name as a picker lists it: the name alone when it may be picked, the name and why not otherwise. */
export function pickableLabel(
  name: string,
  state: LayoutAnalysisState,
  t: (key: DictKey) => string,
): string {
  return state === "ready" ? name : [name, t(UNPICKABLE_KEYS[state])].join(FACT_SEPARATOR);
}
