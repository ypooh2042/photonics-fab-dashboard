"use client";

import { use } from "react";
import { actionClass } from "@/lib/beta/action-weight";
import { GuideContext } from "./FeatureGuide";

/**
 * The ? beside a page's heading, which opens its guide again at the first card.
 *
 * It takes no props: three of the four headings are inside a client component
 * that knows nothing about guides, and FeatureGuide around the page does. A
 * heading drawn outside one has no guide to open and gets no ?.
 */
export default function GuideButton() {
  const guide = use(GuideContext);
  if (guide === null) return null;
  // Taken apart, because `ref={guide.button}` has react-hooks/refs read the whole value as a ref.
  const { button, name, show } = guide;
  return (
    <button
      ref={button}
      type="button"
      className={`${actionClass({ form: "glyph", tone: "neutral" })} guide-help`}
      aria-label={name}
      aria-haspopup="dialog"
      onClick={show}
      // The Enter that closed the guide may still be down when the focus lands here.
      onKeyDown={(event) => {
        if (event.repeat && event.key === "Enter") event.preventDefault();
      }}
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}
