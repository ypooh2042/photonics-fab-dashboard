"use client";

import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { HIT_RADIUS, pointsNear, type PlotPlace } from "@/lib/beta/etch-fit-chart";
import { factRun } from "@/lib/beta/fact-run";

/** One measured etch as the graph drew it, with no more of the record than a press needs. */
export interface PickPoint extends PlotPlace {
  readonly stepId: number;
  /** `<flow> · <day> · <t> s · <depth> nm`. */
  readonly caption: string;
  readonly inFit: boolean;
}

/**
 * An equipment editor's press on the graph, over the svg the server drew: it
 * lists the records under the point, each with a box that puts it in the fit or
 * takes it out.
 *
 * A PRESS MEANS EVERY MARK WITHIN REACH OF THE PRESSED ONE, because repeated
 * etches of one time land within a few pixels of each other and the pointer
 * cannot say which was meant.
 *
 * The buttons lie over the svg and not in it: `role="img"` hides whatever is
 * inside it from a reader. They stay in time order, because the marks' own order
 * moves when a record enters or leaves the fit and focus would move with it.
 */
export default function EtchFitPicker({
  points,
  children,
}: {
  readonly points: readonly PickPoint[];
  /** The graph's svg. */
  readonly children: ReactNode;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const listId = useId();
  const overlay = useRef<HTMLDivElement>(null);
  const [, startRefresh] = useTransition();
  const [opened, setOpened] = useState<{ readonly by: number; readonly stepIds: readonly number[] } | null>(null);
  /** What each box being saved was set to, until the refreshed page says the same. */
  const [saving, setSaving] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [failure, setFailure] = useState<PostFailure | null>(null);

  const listed = (opened?.stepIds ?? []).flatMap((stepId) => points.find((point) => point.stepId === stepId) ?? []);

  function press(point: PickPoint) {
    setFailure(null);
    if (opened?.by === point.stepId || overlay.current === null) {
      setOpened(null);
      return;
    }
    const near = pointsNear(points, point, overlay.current.getBoundingClientRect());
    setOpened({ by: point.stepId, stepIds: near.map(({ stepId }) => stepId) });
  }

  function close() {
    overlay.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
    setOpened(null);
    setFailure(null);
  }

  async function choose(stepId: number, included: boolean) {
    if (saving.has(stepId)) return;
    setFailure(null);
    setSaving((held) => new Map(held).set(stepId, included));
    const settle = () => setSaving((held) => new Map([...held].filter(([id]) => id !== stepId)));
    const result = await postBeta(`/api/beta/flow-steps/${stepId}/etch-fit`, { included });
    if (!result.ok) {
      setFailure(result.failure);
      settle();
      return;
    }
    startRefresh(() => {
      router.refresh();
      settle();
    });
  }

  return (
    <>
      <div className="etch-fit-plot">
        <div className="etch-fit-rings" aria-hidden="true">
          {listed.map((point) => (
            <span key={point.stepId} style={{ insetInlineStart: `${point.x * 100}%`, insetBlockStart: point.y }} />
          ))}
        </div>
        {children}
        <div className="etch-fit-press" ref={overlay}>
          {points.map((point) => (
            <button
              key={point.stepId}
              type="button"
              title={point.caption}
              aria-label={factRun([
                point.caption,
                t(point.inFit ? "betaEquipmentEtchInFit" : "betaEquipmentEtchLeftOut"),
              ])}
              aria-expanded={opened?.by === point.stepId}
              aria-controls={opened?.by === point.stepId ? listId : undefined}
              style={{
                insetInlineStart: `calc(${point.x * 100}% - ${HIT_RADIUS}px)`,
                insetBlockStart: point.y - HIT_RADIUS,
                inlineSize: HIT_RADIUS * 2,
                blockSize: HIT_RADIUS * 2,
              }}
              onClick={() => press(point)}
            >
              <span />
            </button>
          ))}
        </div>
      </div>
      <p className="meta">{t("betaEquipmentEtchPressNote")}</p>
      {listed.length === 0 ? null : (
        <div className="etch-fit-picked" id={listId}>
          <ul className="etch-fit-records" aria-label={t("betaEquipmentEtchPressed")}>
            {listed.map((point) => (
              <li key={point.stepId}>
                <span>{point.caption}</span>
                <label className="recipe-check">
                  <input
                    name={`etchFit${point.stepId}`}
                    type="checkbox"
                    aria-label={factRun([point.caption, t("betaEquipmentEtchUseInFit")])}
                    checked={saving.get(point.stepId) ?? point.inFit}
                    onChange={(event) => void choose(point.stepId, event.target.checked)}
                  />
                  {t("betaEquipmentEtchUseInFit")}
                </label>
              </li>
            ))}
          </ul>
          {failure === null ? null : (
            <p className="notice notice-error" role="alert">
              {t(failure.key)}
            </p>
          )}
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
            onClick={close}
          >
            {t("close")}
          </button>
        </div>
      )}
    </>
  );
}
