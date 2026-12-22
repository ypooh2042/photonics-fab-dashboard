import Link from "next/link";
import type { ReactNode } from "react";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { FACT_SEPARATOR, factRun, withUnit } from "@/lib/beta/fact-run";
import { progressOf } from "@/lib/beta/flow-progress";
import type { ChipProgressStep } from "@/lib/beta/flows";
import { extentRatio, previewBox } from "@/lib/beta/layout-extent";
import type { RecentFlow } from "@/lib/beta/recent-flow";
import { STEP_REGISTRY } from "@/lib/beta/step-registry";
import LayoutPreview from "./LayoutPreview";
import ReadOnlySpine from "./ReadOnlySpine";

/**
 * What the workbench puts under the designer's name.
 *
 * It used to be their newest upload. 가장 최근에 작업한 공정에 해당하는 레이아웃
 * 이미지가 나와야 하고, 그 아래에는 우선 공정명을 적고 그 아래에 레이아웃명을
 * 적기, so the picture is now the layout a flow was drawn from and the caption
 * names the flow first. lib/beta/recent-flow.ts holds which flow that is and
 * what "worked last" can honestly mean against the three stamps that exist.
 *
 * THE CAPTION ORDER IS THE OWNER'S AND IS NOT A DEFAULT. The flow's name leads
 * at the caption's own rank and the file's name follows at the meta rank,
 * because the designer is looking for which of their chips this is and the
 * filename is how they recognise it once they have.
 *
 * NEITHER EMPTY CASE DRAWS AN EMPTY FRAME. A designer with no flow yet and a
 * flow with no layout chosen are both normal, and this surface's rule is that
 * an empty case is a different element rather than a disabled version of the
 * full one. The first says so and offers the way into 내 공정; the second keeps
 * the flow, its chain and its sentence, and replaces the picture with the line
 * that says there is no layout and a link to go and choose one.
 *
 * THE BAND IS NOW DRAWN IN EVERY CASE, WHICH THE NO-FLOW BRANCH USED TO SKIP:
 * 내 레이아웃/내 공정 카드는 내 작업 레이아웃 그림 오른쪽, 척추 그래프 아래쪽
 * 섹션에 넣기. The two ways in live in the column beside the picture, and a
 * designer with no chip at all is the one reader who most needs them, so a
 * branch that returned a bare sentence would have taken the cards off the page
 * for exactly that reader. `children` is the tray, and the aside renders it
 * under whatever progress there is to show.
 */
export default function RecentFlowHero({
  flow,
  lang,
  children,
}: {
  readonly flow: RecentFlow;
  readonly lang: Lang;
  readonly children: ReactNode;
}) {
  const t = (key: DictKey) => translate(key, lang);

  return (
    // `data-art` IS WHAT THE NARROW REORDER TURNS ON, and it is here rather
    // than in a `:has()` because the stylesheet would then be asking which
    // branch rendered. Only the picture is tall enough to need the column above
    // it on a phone, and only the picture is the branch whose column holds
    // nothing to press: the other two offer a link, and reordering around a
    // link puts it first in the tab order and last on the screen.
    <div className="flow-hero" data-art={flow.kind === "flow" && flow.hero.kind === "rendered" ? "render" : "lines"}>
      {flow.kind === "no-flow" ? (
        <div className="flow-hero-art">
          <p className="body">{t("betaHomeNoFlow")}</p>
          <Link className="text-link" href="/chips">
            {t("betaHomeNoFlowStart")}
          </Link>
        </div>
      ) : (
        <FlowArt flow={flow} t={t} />
      )}

      <div className="flow-hero-aside">
        {flow.kind === "no-flow" ? null : (
          <>
            {flow.chip.steps.length === 0 ? null : <ReadOnlySpine steps={flow.chip.steps} />}
            <p className="meta">{stateOf(flow.chip.steps, t)}</p>
          </>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * The picture, or the line that stands in for it.
 *
 * Its own component so the band above reads as the two columns it is. The three
 * cases differ in what can be drawn of one layout and not in what the flow is,
 * which is lib/beta/layout-hero.ts's whole argument.
 */
function FlowArt({
  flow,
  t,
}: {
  readonly flow: Extract<RecentFlow, { kind: "flow" }>;
  readonly t: (key: DictKey) => string;
}) {
  const { chip, hero } = flow;
  /**
   * The flow's name, then what it was drawn from. A layout with no preview
   * still names its file, because the flow really was drawn from it and the
   * missing picture is a separate fact the same line can carry.
   */
  const lines = (
    <>
      <span className="tagline">{chip.name}</span>
      <span className="meta">
        {hero.kind === "none"
          ? t("betaHomeFlowNoLayout")
          : hero.kind === "unrendered"
            ? /* `FACT_SEPARATOR` and not `factRun`: the first fact is a filename
                 the designer uploaded, so its length is theirs and not this
                 surface's, and `unbroken` is for a fact short enough to stay
                 whole on one line. */
              `${hero.layout.originalFilename}${FACT_SEPARATOR}${t("betaLayoutsNoPreview")}`
            : hero.layout.originalFilename}
      </span>
    </>
  );

  if (hero.kind === "rendered") {
    return (
      <figure className="flow-hero-art">
        <LayoutPreview
          fileId={hero.previewFileId}
          className="layout-hero-render"
          alt={t("betaLayoutsPreviewAlt")}
          ratio={extentRatio(previewBox(hero.layout))}
        />
        <figcaption className="layout-hero-lines">{lines}</figcaption>
      </figure>
    );
  }

  return (
    // A div and not a figure, because a figure whose only child is its own
    // caption is a caption. The lines sit at the same rank and in the same
    // order either way.
    <div className="flow-hero-art">
      <div className="layout-hero-lines">{lines}</div>
      {hero.kind === "none" ? (
        <Link className="text-link" href={`/chips/${chip.id}`}>
          {t("betaHomeFlowPickLayout")}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * 현재 상황을 간략히 보여주는 문구, in one line.
 *
 * Two facts at most, which is what keeps it a line rather than a panel: how
 * much of the flow is done, and which step it is at. A finished flow is at no
 * step, so it says the first alone, and `11/11 완료` is already the whole of
 * what there is to say about it. A flow with no steps has neither fact, and
 * says that instead of printing `0/0`.
 *
 * `betaChipsDone` RATHER THAN A SENTENCE OF ITS OWN, so the figure here and the
 * figure on the chips listing are the same words about the same chip. The step
 * half is a key of its own because this line is the only place that names where
 * a flow is in prose; the listing's spine says it through a ring.
 */
function stateOf(steps: readonly ChipProgressStep[], t: (key: DictKey) => string): string {
  const progress = progressOf(steps);
  if (progress.stance.at === "unplanned") return t("betaHomeFlowUnplanned");

  const counted = withUnit(`${progress.doneThrough}/${progress.total}`, t("betaChipsDone"));
  if (progress.stance.at === "finished") return counted;

  const at = progress.stance.step;
  return factRun([
    counted,
    t("betaHomeFlowNow")
      .replace("{position}", String(at.position))
      .replace("{step}", t(STEP_REGISTRY[at.stepType].label)),
  ]);
}
