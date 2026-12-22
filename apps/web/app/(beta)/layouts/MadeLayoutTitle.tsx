"use client";

import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { closesAfterMs, madeLayoutPhase, type MadeLayout, type MadeLayoutPhase } from "@/lib/beta/made-layout";
import type { LayoutEntry } from "@/lib/beta/layouts";
import type { DictKey } from "@/lib/i18n";

/**
 * Every layout on the shelf as the page last read it, keyed by id, for a dialog
 * watching the layout its press made.
 *
 * THE SHELF'S OWN READ AND NOT A STATUS ROUTE, which LayoutShelf.tsx's
 * `useRefreshWhileAnalyzing` argues: the shelf already reads the page again
 * every 2 s while any row is unfinished, and the made row is unfinished when it
 * arrives, so the dialog learns the answer on the read that redraws the card.
 */
export const ShelfLayoutsContext = createContext<ReadonlyMap<number, LayoutEntry>>(new Map());

/**
 * The layout a making dialog's press made, where it stands, and the dialog
 * closing itself once it is done.
 *
 * `forget` is for the dialog's close and its reopening: a dialog closed before
 * the job ends stops watching, so a later 완료 cannot close it the next time it
 * is opened.
 */
export function useMadeLayout(dialog: RefObject<HTMLDialogElement | null>) {
  const shelf = useContext(ShelfLayoutsContext);
  const [made, setMade] = useState<MadeLayout | null>(null);
  const phase = madeLayoutPhase(made, made === null ? undefined : shelf.get(made.id));
  const closeIn = closesAfterMs(phase);

  // `close()` and not the parent's flag, so the dialog's own close event runs
  // and the browser hands focus back to the ⁝ that opened it.
  useEffect(() => {
    if (closeIn === null) return;
    const timer = setTimeout(() => dialog.current?.close(), closeIn);
    return () => clearTimeout(timer);
  }, [closeIn, dialog]);

  return { phase, made: setMade, forget: () => setMade(null) };
}

/**
 * A making dialog's heading and, beside it, where its new layout stands:
 * `<name> 추가 중...`, then `<name> 완료!`.
 *
 * THE LINE IS OUTSIDE THE HEADING, which names the dialog through
 * `aria-labelledby` and should not change under a reader. It is a polite
 * status, in the document and empty before anything is made, because a live
 * region added already holding its text is often not announced.
 *
 * BROUGHT INTO VIEW WHEN THE JOB STARTS, for the dialog that scrolls. At 400
 * the dialog is taller than the screen and 확인 is its last row, so the title
 * is scrolled away at the moment of the press; measured on the harness, the
 * line was off screen there until this. `nearest` moves nothing on a dialog
 * that already shows its title, which is every one at 1440.
 */
export default function MadeLayoutTitle({
  headingId,
  title,
  phase,
  running,
}: {
  readonly headingId: string;
  readonly title: string;
  readonly phase: MadeLayoutPhase;
  /** The verb while it runs, `추가 중...` or `변환 중...`. */
  readonly running: DictKey;
}) {
  const { t } = useLanguage();
  const run = useRef<HTMLDivElement>(null);
  const started = phase.kind === "running";
  useEffect(() => {
    if (started) run.current?.scrollIntoView({ block: "nearest" });
  }, [started]);
  return (
    <div className="dialog-title-run" ref={run}>
      <h2 className="tagline" id={headingId}>
        {title}
      </h2>
      <p className="meta" role="status">
        {phase.kind === "idle" ? null : `${phase.name} `}
        {phase.kind === "running" ? t(running) : null}
        {phase.kind === "done" ? <span className="notice-done">{t("betaLayoutsMadeDone")}</span> : null}
        {phase.kind === "failed" ? (
          <span className="notice-error">
            {[t("betaLayoutsAnalysisFailed"), t(ACCOUNT_ERROR_KEYS[phase.failure])].join(FACT_SEPARATOR)}
          </span>
        ) : null}
      </p>
    </div>
  );
}
