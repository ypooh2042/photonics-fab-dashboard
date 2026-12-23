import Link from "next/link";
import type { ReactNode } from "react";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { FACT_SEPARATOR, factRun, withUnit } from "@/lib/beta/fact-run";
import { actionClass } from "@/lib/beta/action-weight";
import { progressOf } from "@/lib/beta/flow-progress";
import type { ChipSummary } from "@/lib/beta/flows";
import { extentRatio, previewBox } from "@/lib/beta/layout-extent";
import type { RecentFlow } from "@/lib/beta/recent-flow";
import { STEP_REGISTRY } from "@/lib/beta/step-registry";
import { IntroPreview } from "./intro/Intro";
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
 * full one. Before the first flow, the optional introduction moves the way
 * into 내 공정 above the cards. A flow without a layout keeps
 * the flow, its chain and its sentence, and replaces the picture with the line
 * that says there is no layout. The editor beside it also chooses the layout.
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
  intro = false,
  children,
}: {
  readonly flow: RecentFlow;
  readonly lang: Lang;
  readonly intro?: boolean;
  readonly children: ReactNode;
}) {
  const t = (key: DictKey) => translate(key, lang);

  // Keep the controls in phone reading order. On wider screens the video
  // takes the left track where the layout will appear.
  if (flow.kind === "no-flow" && intro) {
    return (
      <div className="flow-hero" data-art="intro">
        <div className="flow-hero-aside">
          <p className="body">{t("betaHomeNoFlow")}</p>
          <Link className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })} href="/chips">
            {t("betaHomeNoFlowStart")}
          </Link>
          {children}
        </div>
        <div className="flow-hero-art"><IntroPreview /></div>
      </div>
    );
  }

  return (
    // On phones the editor and cards precede a tall picture. The picture
    // has no controls, so Tab still follows the visible order. The no-flow
    // link stays above the cards, in its original DOM order.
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
            <p className="meta">{stateOf(flow.chip, t)}</p>
            <Link
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              href={`/chips/${flow.chip.id}`}
              aria-label={`${flow.chip.name} · ${t("betaChipsOpen")}`}
            >
              {t("betaChipsOpen")}
            </Link>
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
    </div>
  );
}

/**
 * 현재 상황을 간략히 보여주는 문구, in one line.
 *
 * Finishing the last step leaves the final decision to the designer.
 * Only the chip's completion stamp means fabrication is complete.
 */
function stateOf(chip: ChipSummary, t: (key: DictKey) => string): string {
  const progress = progressOf(chip.steps);
  if (chip.completedAt !== null) return t("betaChipsChipMade");
  if (progress.stance.at === "unplanned") return t("betaHomeFlowUnplanned");

  const count = `${progress.doneThrough}/${progress.total}`;
  if (progress.stance.at === "finished") {
    return factRun([withUnit(count, t("betaHomeStepsDone")), t("betaHomeCompletionPending")]);
  }
  const counted = withUnit(count, t("betaChipsDone"));
  const at = progress.stance.step;
  return factRun([
    counted,
    t("betaHomeFlowNow")
      .replace("{position}", String(at.position))
      .replace("{step}", t(STEP_REGISTRY[at.stepType].label)),
  ]);
}
