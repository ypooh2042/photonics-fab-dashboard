"use client";

import { createContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLanguage } from "@/components/LanguageContext";
import {
  claimGuide,
  markGuideRead,
  onGuideReadElsewhere,
  pageIsTaken,
  takeSuggestedBatch,
} from "@/lib/beta/guide-seen";
import { GUIDE_DECKS, GUIDE_NAMES, type GuideFeature } from "@/lib/beta/guides";
import GuideDialog from "./GuideDialog";

/** What the ? beside a page's heading needs, wherever in the page that heading is drawn. */
export interface GuideControl {
  readonly name: string;
  readonly show: () => void;
  readonly button: RefObject<HTMLButtonElement | null>;
}

export const GuideContext = createContext<GuideControl | null>(null);

/**
 * One feature's guide, around the page it explains.
 *
 * AROUND THE PAGE AND NOT IN ITS HEADING, because 모의 JobMaker's heading is
 * inside LoadingBuilder, which is remounted for every Batch, and is somewhere
 * else again when there is no Batch. The state is here and the ? reaches it
 * through the context.
 *
 * IT DECIDES ONCE, A FRAME AFTER THE PAGE ARRIVES, and never again on that page.
 * The frame lets a popup the page opens on arrival be up before this looks. A
 * page that is taken then keeps its guide for the next visit, because a guide
 * that waited its turn would come down on somebody who had started working.
 */
export default function FeatureGuide({
  feature,
  readerId,
  batchId = null,
  children,
}: {
  readonly feature: GuideFeature;
  /** The signed-in account, which is whose reading this browser records. */
  readonly readerId: number;
  /** The Batch on screen, which 모의 JobMaker alone has. */
  readonly batchId?: number | null;
  readonly children: ReactNode;
}) {
  const { t } = useLanguage();
  // Who opened it, because only one that came by itself goes by itself.
  const [open, setOpen] = useState<"arrival" | "asked" | null>(null);
  const [suggested, setSuggested] = useState<number | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The result card belongs to the screen the press opened, so another Batch
  // ends it for good and coming back to this one does not bring it back.
  if (suggested !== null && suggested !== batchId) setSuggested(null);

  useEffect(() => {
    const arrival = requestAnimationFrame(() => {
      if (feature === "loadings") setSuggested(takeSuggestedBatch());
      if (!pageIsTaken(document) && claimGuide(readerId, feature)) setOpen("arrival");
    });
    return () => cancelAnimationFrame(arrival);
  }, [feature, readerId]);

  // Read in another tab, it is read: this one would only be standing over the page.
  useEffect(() => {
    if (open !== "arrival") return;
    return onGuideReadElsewhere(readerId, feature, () => setOpen(null));
  }, [open, feature, readerId]);

  // A page the browser kept whole comes back with its state, and a way back is
  // not a Batch just made.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSuggested(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const name = t(GUIDE_NAMES[feature]);

  return (
    <GuideContext value={{ name, show: () => setOpen("asked"), button }}>
      {children}
      <GuideDialog
        open={open !== null}
        name={name}
        cards={GUIDE_DECKS[suggested === null ? feature : "suggestedJob"]}
        onClose={() => {
          // Already shut from another tab, which has the record. Nobody here pressed anything.
          if (open === null) return;
          markGuideRead(readerId, feature);
          setOpen(null);
          // The dialog hands the focus back to whatever had it, and a guide that
          // opened by itself took it from nothing. The ? is where it is found again.
          button.current?.focus({ preventScroll: true });
        }}
      />
    </GuideContext>
  );
}
