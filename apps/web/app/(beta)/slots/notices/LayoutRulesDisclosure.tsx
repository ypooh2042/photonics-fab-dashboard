"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon } from "../../glyphs";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { LAYOUT_RULES_ANCHOR } from "./layout-rules-anchor";

/**
 * The layout design rules, under the e-beam notice that requires them.
 *
 * THE ONE SHUT THING ON A PAGE THAT IS OTHERWISE ALL OPEN. 유의사항들을
 * collapse 형태로 쓰지 말고 ... 레이아웃 작성 규칙도 ... collapse 형태로 전자빔
 * 의뢰 유의사항 섹션에 넣어주면 좋을듯. The nine notices are what every designer
 * reads before any commission; the six rules are a drawing spec read by the one
 * about to open KLayout, and they are six long sentences, a download and a
 * figure. Inline they would be most of the page and would push the oxide and
 * dicing notices off the first screen, which is the shape this round removed
 * from 공정 슬롯 in the first place.
 *
 * THE RULES ARE RENDERED BY THE PAGE AND ARRIVE AS `children`. The toggle needs
 * client state, while the rules themselves are a database read and the field
 * pitch is a server read of `kanc_ebeam_v1`, so the list is built where those
 * reads happen and passed in. LayoutShelf.tsx's `meter` prop is the same move on
 * this surface.
 *
 * The page renders no disclosure at all when the stored list is empty, so this
 * component never has to answer for a toggle that opens onto nothing.
 *
 * The grammar is LayoutUsers.tsx's, which is this surface's other disclosure: a
 * button carrying `aria-expanded` with the content conditional under it, and not
 * `<details>`/`<summary>`, of which the surface has none. It is now literally
 * that grammar rather than a second class saying so: `form: "disclosure"` from
 * action-weight.ts, which is the one cell both of these ask for. The type is the
 * container's, so `.layout-rules-disclosure` is what makes this one a heading
 * and the layout card's one a line of facts.
 *
 * NO `aria-label`. The `<subject> · <action>` spelling glyphs.tsx requires is
 * for icon-only controls, which have no text and would otherwise all answer to
 * one word. This one carries 레이아웃 디자인 규약 as its text. Every glyph is
 * `aria-hidden`, so the chevron does not reach the name, and a label differing
 * from the visible text would fail WCAG 2.5.3 label-in-name.
 *
 * ARRIVING AT `#layout-rules` OPENS IT AND BRINGS IT INTO VIEW, which is what
 * the 레이아웃 디자인 규약 link under 내 레이아웃 is for: a link to a shut
 * toggle would land a reader one more press short of what they asked for. The
 * hash is read after mount, because the server never sees it.
 */
export default function LayoutRulesDisclosure({ children }: { readonly children: React.ReactNode }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const self = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function arrive() {
      if (window.location.hash !== `#${LAYOUT_RULES_ANCHOR}`) return;
      setOpen(true);
      requestAnimationFrame(() => self.current?.scrollIntoView({ block: "start" }));
    }
    const first = requestAnimationFrame(arrive);
    window.addEventListener("hashchange", arrive);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("hashchange", arrive);
    };
  }, []);

  return (
    <div className="layout-rules-disclosure" id={LAYOUT_RULES_ANCHOR} ref={self}>
      <button
        className={actionClass({ form: "disclosure" })}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronLeftIcon />
        {t("betaLayoutRulesHeading")}
      </button>
      {open ? children : null}
    </div>
  );
}
