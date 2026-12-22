"use client";

import { useState } from "react";
import { ChevronLeftIcon } from "./glyphs";
import { actionClass } from "@/lib/beta/action-weight";

/**
 * A section of a process description that a reader opens rather than scrolls
 * past.
 *
 * WHY ANYTHING FOLDS HERE. The owner read the deployed 칩 준비 page and asked
 * for the NNFC wafer dicing procedure to collapse. It is eight numbered steps
 * and six screenshots between the substrate list and the 22 mm rationale, so a
 * reader who came to pick a substrate scrolls through a procedure they are not
 * running. Which sections fold is FOLDED_SECTIONS in
 * step-description-markup.ts, and the argument for a table rather than a
 * pattern is written there.
 *
 * THE GRAMMAR IS LayoutRulesDisclosure'S, WHICH IS THIS SURFACE'S OTHER PROSE
 * DISCLOSURE. A button carrying `aria-expanded` with the content conditional
 * under it, and not `<details>`/`<summary>`, of which the surface has none.
 * `form: "disclosure"` from action-weight.ts is the one cell both ask for, and
 * the container class is what makes this one a document section where that one
 * is a page section.
 *
 * NO `aria-label`. The button carries the section's own heading text, so a
 * label differing from the visible words would fail WCAG 2.5.3 label-in-name.
 * The chevron is `aria-hidden` and does not reach the name.
 *
 * THE HEADING LEVEL IS THE ONE THE SECTION WOULD HAVE HAD. A `##` draws `h3` in
 * BlockView, so the button sits inside an `h3` here rather than replacing it.
 * Folding is a way to read a section, not a reason for it to leave the
 * document's outline.
 */
export default function StepDescriptionFold({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="step-desc-fold">
      <h3 className="tagline">
        <button
          className={actionClass({ form: "disclosure" })}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronLeftIcon />
          {title}
        </button>
      </h3>
      {open ? <div className="step-desc-fold-body">{children}</div> : null}
    </div>
  );
}
