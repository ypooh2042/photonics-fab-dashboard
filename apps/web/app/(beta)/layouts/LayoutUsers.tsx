"use client";

import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { LayoutUser } from "@/lib/beta/flows";
import { ChevronLeftIcon } from "../glyphs";

/**
 * Which of the designer's own flows are drawn from this layout, and the way into
 * each of them.
 *
 * 레이아웃 클릭하면 내 공정 중에 해당 레이아웃을 사용하고 있는 공정 리스트를
 * 밑으로 펼쳐서 이름을 보여주고, 이름을 클릭하면 그 공정으로 넘어갈 수 있도록.
 *
 * NOT THE WHOLE CARD AS THE CONTROL, which is the one place this does not follow
 * that sentence to the letter. A card already holds a pen, a download and a can,
 * and a button cannot contain three other buttons: the reader who meant to
 * rename would also open this, and a screen reader would be offered one control
 * whose name is the whole card. So the press is its own line, under the facts,
 * where what it opens appears.
 *
 * THE COUNT IS ON THE SHUT CONTROL. The question a designer asks of a layout
 * they are about to delete is usually 이게 어디 쓰이고 있나, and the answer to
 * that is a number. Spending a press on it would be spending a press to learn
 * there is nothing to see, so the press is only ever for which flows, never for
 * how many.
 *
 * A LAYOUT NOTHING USES IS A SENTENCE AND NOT A SHUT BUTTON, AND THE SENTENCE
 * IS NOT THIS FILE'S ANY MORE. A disclosure that opens on nothing is a control
 * that lies about having something behind it, and the reader has to press it
 * to find that out, so the empty case is still the one piece of state this
 * file branches on. What changed is where the sentence lands. It used to be
 * rendered here, under the class `layout-users-none`, so that it stood where
 * the control it replaces would have stood; in a lined record that is the
 * control column, and D180 measured what it looked like there: three identical
 * `사용 중인 공정 없음` hanging as a second line under three glyph buttons,
 * reading as their caption and costing every row in the list its height twice
 * over. It is a fact about the record rather than something that acts on it,
 * so it is in the record's run of facts now and
 * app/(beta)/layouts/LayoutRecord.tsx holds it. Nothing is rendered here
 * for an unused layout at all.
 *
 * THE CARET IS NEW AND IS WHY D70 COUNTED THIS AS A FOURTH NOTHING. The control
 * was a borderless text button with zero border, zero padding and zero
 * background, which is none of the three grammars action-weight.ts offered and
 * is also exactly what a link looks like. What it does is open something in
 * place, and the caret is the whole of the difference; the surface's other
 * disclosure had it and this one did not, under a second class name saying the
 * same thing. One cell now, `form: "disclosure"`, and the chevron comes with it.
 */
export default function LayoutUsers({
  subject,
  users,
}: {
  /** The layout's shown name, because the toggle's glyph-free label still has to say which card it is on. */
  readonly subject: string;
  readonly users: readonly LayoutUser[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  if (users.length === 0) return null;

  return (
    <>
      <button
        className={actionClass({ form: "disclosure" })}
        type="button"
        /* THE COUNT IS IN THE NAME BECAUSE IT IS IN THE TEXT. WCAG 2.5.3 wants
           the visible label inside the accessible name, and the visible label
           here is `사용 중인 공정 3`, not `사용 중인 공정`: the number is the
           answer this control exists to give at rest, which is the paragraph
           above's whole argument. Without it a reader speaking the label aloud
           to a voice control misses by one word. The layout's name stays in
           front, because one of these sits on every card and a name that
           answers twice is a page nothing can drive. */
        aria-label={`${subject} · ${t("betaLayoutsUsedBy")} ${users.length}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronLeftIcon />
        {t("betaLayoutsUsedBy")} {users.length}
      </button>
      {open ? (
        <ul className="layout-users">
          {users.map((user) => (
            <li key={user.id}>
              {/* The chip's own page, which is where its flow is. A Link and not
                  a button, because what this does is go somewhere, and the name
                  is the chip's name on its own: a reader hearing this list has
                  already heard which layout it hangs under. */}
              <Link className="text-link" href={`/chips/${user.id}`}>
                {user.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
