"use client";

import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import { withUnit } from "@/lib/beta/fact-run";
import type { PatternRegion } from "@/lib/beta/loading-pattern-list";
import { regionShortfalls, type RegionEdge, type RegionShortfall } from "@/lib/beta/pattern-frame";
import { NumberBox } from "./DialogBox";

/**
 * THE REGION A PICK LOADS, AS FOUR BOXES. `왼쪽 아래 꼭짓점 좌표랑 오른쪽 위
 * 꼭짓점 좌표 지정해서 불러오는거야. 근데 반드시 내가 지정한 레이어의 패턴들을
 * 포함할 수 있는 영역이어야 하고.`
 *
 * THE DRAFT AND ITS VERDICT ARE HERE BESIDE THE BOXES, which is `MarkerFields`'
 * arrangement: the picker asks the verdict to decide whether 확인 is offered, and
 * the boxes ask it for the sentence under them, so one function answers both.
 */

/** The four boxes as typed, which is text until 확인. */
export interface RegionDraft {
  readonly x1: string;
  readonly y1: string;
  readonly x2: string;
  readonly y2: string;
}

/** What the boxes open holding. */
export function regionDraftOf(region: PatternRegion): RegionDraft {
  return {
    x1: String(region.xminUm),
    y1: String(region.yminUm),
    x2: String(region.xmaxUm),
    y2: String(region.ymaxUm),
  };
}

/**
 * Whether the draft can be sent, and what to store if it can.
 *
 * `region: null` IS THE CHOSEN LAYERS' OWN BOX, so a draft that is exactly that
 * box stores no region and keeps following the layers, which is what confirming
 * without typing means.
 */
export type RegionVerdict =
  | { readonly kind: "number" }
  | { readonly kind: "inverted" }
  | {
      readonly kind: "short";
      readonly shortfalls: readonly RegionShortfall[];
      /** The box the corners make, which the figure outlines in the refusal's ink. */
      readonly region: PatternRegion;
    }
  | { readonly kind: "holds"; readonly region: PatternRegion | null };

function finite(raw: string): number | null {
  const value = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(value) ? value : null;
}

export function regionVerdict(draft: RegionDraft, needed: PatternRegion): RegionVerdict {
  const [xminUm, yminUm, xmaxUm, ymaxUm] = [draft.x1, draft.y1, draft.x2, draft.y2].map(finite);
  if (xminUm === null || yminUm === null || xmaxUm === null || ymaxUm === null) {
    return { kind: "number" };
  }
  if (!(xminUm < xmaxUm && yminUm < ymaxUm)) return { kind: "inverted" };
  const region = { xminUm, yminUm, xmaxUm, ymaxUm };
  const shortfalls = regionShortfalls(region, needed);
  if (shortfalls.length > 0) return { kind: "short", shortfalls, region };
  const same =
    xminUm === needed.xminUm &&
    yminUm === needed.yminUm &&
    xmaxUm === needed.xmaxUm &&
    ymaxUm === needed.ymaxUm;
  return { kind: "holds", region: same ? null : region };
}

const EDGE_KEY: Readonly<Record<RegionEdge, DictKey>> = {
  left: "betaLoadingRegionEdgeLeft",
  right: "betaLoadingRegionEdgeRight",
  bottom: "betaLoadingRegionEdgeBottom",
  top: "betaLoadingRegionEdgeTop",
};

export default function RegionFields({
  draft,
  needed,
  onType,
}: {
  readonly draft: RegionDraft;
  /** The chosen layers' own box, which the region has to hold. */
  readonly needed: PatternRegion;
  readonly onType: (change: Partial<RegionDraft>) => void;
}) {
  const { t } = useLanguage();
  const verdict = regionVerdict(draft, needed);
  const lowerLeft = t("betaLoadingRegionLowerLeft");
  const upperRight = t("betaLoadingRegionUpperRight");

  return (
    <>
      <p className="caption-strong loading-dialog-section">{t("betaLoadingRegion")}</p>
      <div className="loading-dialog-fields">
        <NumberBox
          caption={`${lowerLeft} x(µm)`}
          width="digits"
          value={draft.x1}
          onType={(raw) => onType({ x1: raw })}
        />
        <NumberBox
          caption={`${lowerLeft} y(µm)`}
          width="digits"
          value={draft.y1}
          onType={(raw) => onType({ y1: raw })}
        />
        <NumberBox
          caption={`${upperRight} x(µm)`}
          width="digits"
          value={draft.x2}
          onType={(raw) => onType({ x2: raw })}
        />
        <NumberBox
          caption={`${upperRight} y(µm)`}
          width="digits"
          value={draft.y2}
          onType={(raw) => onType({ y2: raw })}
        />
      </div>
      {verdict.kind === "holds" ? null : (
        <p className="notice notice-error">
          {verdict.kind === "number"
            ? t("betaLoadingRegionNumber")
            : verdict.kind === "inverted"
              ? t("betaLoadingRegionInverted")
              : t("betaLoadingRegionShort").replace(
                  "{edges}",
                  verdict.shortfalls
                    .map((short) => `${t(EDGE_KEY[short.edge])} ${withUnit(String(short.shortUm), "µm")}`)
                    .join(", "),
                )}
        </p>
      )}
    </>
  );
}
