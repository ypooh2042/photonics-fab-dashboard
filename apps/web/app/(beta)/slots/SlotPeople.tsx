import type { ReactNode } from "react";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { unbroken } from "@/lib/beta/fact-run";
import { displayNameFor } from "@/lib/beta/person-name";
import {
  SLOT_ROLE_LABEL,
  type Reach,
  type RoleAnswer,
  type SlotRoleEntry,
} from "@/lib/beta/slot-people";

/**
 * EVERY PERSON A 공정 슬롯 CARD STATES, EACH ONE LABELLED WITH ITS ROLE.
 *
 * slot-people.ts holds the model and the five debt rows that asked for it. This
 * file is the only place it is drawn, and what it has to get right is that a
 * reader can tell three kinds of thing apart at 14px: a person's name, a role,
 * and a value that is not a name at all.
 *
 * A COLUMN OF LABELS, WHICH IS D184 AND WHICH THIS COMMENT USED TO ARGUE
 * AGAINST. It said this must not be another `dl.slot-facts`, because that list
 * is a two-column grid of the slot's own measurements, the card already draws
 * one, and a third element of that shape under it is what D109 counts. So the
 * people were a stack of flex lines: the role in fine print, then the name in
 * the one strong weight on the card, each name starting wherever its own role
 * word ended.
 *
 * Drawn, that put three value x positions in one vertical block under a facts
 * list whose values all share one, which is what D184 measured: a block built
 * to make a name easy to find staggered the names. The D109 reading was half
 * right. That row is about WHOSE fact a pair is, and who runs a window is the
 * slot's own fact by its test, so the column is where these belong. What D109
 * does cost is that the two grids size their label tracks separately, so the
 * people's column lands a few pixels off the facts'. Three x positions became
 * two. design-system.css carries the measurement and says what one grid would
 * take.
 *
 * `<div>` AROUND EACH PAIR, which is what HTML allows a `dl` to group with and
 * is what keeps a role with its name. It is a subgrid row now rather than a
 * flex line, so a long name wraps inside its own track instead of under the
 * role word. The alternative was a run of bare `dt`/`dd` siblings the
 * stylesheet tells apart by position, which is the thing record-shape.ts spent
 * a wave removing.
 *
 * THE STRONG WEIGHT LEADS AND THE INK AGREES WITH IT. An earlier draft said
 * the ink was unusable, on D125's figure of about 3 L* between muted and body.
 * A second reader recomputed the pair and I checked it: 10.41 in light, 17.95
 * in dark. Ink would have worked. Weight leads because these values are
 * scanned rather than read and a weight step lands at a glance. A name is
 * `--type-caption-strong`, everything around it in this block is lighter or
 * smaller or both, and the ink only ever agrees with that ranking rather than
 * carrying it.
 *
 * IN THIS BLOCK, AND NOT ON THE CARD. An earlier draft of this paragraph said
 * a name is the one strong weight on the card, and a second reader measured
 * that it is not: `.facts-inline dd` is `--type-caption-strong` too, so the
 * seat figures are as heavy as the names. That is deliberate rather than a
 * clash. Both are the answer a reader came for, and what recedes in both
 * blocks is the labels around them. What would have been wrong is the claim,
 * which is why it is corrected here rather than designed around.
 */
export default function SlotPeople({
  people,
  lang,
}: {
  readonly people: readonly SlotRoleEntry[];
  readonly lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  return (
    <dl className="slot-people">
      {people.map((entry) => (
        /* Keyed on the roles the entry answers, which is unique by
           construction: `slotPeopleOf` returns one entry per distinct answer
           and never names a role twice. */
        <div className="slot-person" key={entry.roles.join("+")}>
          {/* THE FOLDED PAIR IS TWO WORDS IN ONE LABEL, which is D122's own
              third way out. `담당자 · 연 사람` on one line says the two facts
              and says they have one answer, where the card used to print the
              name twice and leave the reader to notice. The dot is this
              surface's separator for facts sharing a line. */}
          <dt>{entry.roles.map((role) => unbroken(t(SLOT_ROLE_LABEL[role]))).join(" · ")}</dt>
          <dd>
            <Answer answer={entry.answer} lang={lang} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Answer({ answer, lang }: { readonly answer: RoleAnswer; readonly lang: Lang }) {
  const t = (key: DictKey) => translate(key, lang);
  /* An absence, which is a different kind of thing from every other value on
     the card and is now the only muted one among them. It keeps its sentence:
     every slot opened before 0024 has nobody named, and a blank would read as
     a card that lost its data. */
  if (answer.kind === "undecided") {
    return <span className="slot-owner-none">{t("betaSlotsOwnerNone")}</span>;
  }
  return (
    <>
      <span className="slot-person-name">{displayNameFor(answer.who, lang)}</span>
      <ReachSays reach={answer.reach} lang={lang} />
    </>
  );
}

/**
 * The address, or the reason there is not one.
 *
 * D125. `이름 verify_eb1 · 퇴직한 구성원` read as a name and a job title,
 * because the two were one size apart in nothing and one weight apart in
 * nothing on a single line, joined by a dot that made them equals. Here the
 * name is 600/14 and this is 400/12 muted, so the reason ranks under the name
 * it explains in weight, in size and in ink at once, and the dot is gone with
 * the inline run.
 *
 * NO DOT AND NO SEPARATOR AT ALL, which also retires D121's no-break space. The
 * line is a flex row with its own gap, so there is no character between the name
 * and the address to be left stranded at the end of a wrapped line, which is
 * what that `{" · "}` existed to prevent.
 */
function ReachSays({ reach, lang }: { readonly reach: Reach; readonly lang: Lang }) {
  const t = (key: DictKey) => translate(key, lang);
  if (reach.kind === "unlisted") return null;
  if (reach.kind === "retired") {
    return <span className="slot-person-aside">{t("betaSlotsOwnerRetired")}</span>;
  }
  return (
    <a className="text-link slot-person-reach" href={`mailto:${reach.email}`}>
      {breakable(reach.email)}
    </a>
  );
}

/**
 * An address with the one place it may wrap marked, which is D152.
 *
 * `.slot-person-reach` inherits `overflow-wrap: anywhere` from `.beta-root`, and
 * it has to: an address is the first value on this card with no space in it,
 * and without that declaration one long one widens the 352px panel and the page
 * with it. What `anywhere` then does is break at whatever character lands on
 * the edge, and the row's own measurement of that is
 * `process.manager.ebeam@photonics.` / `lab.example`, split inside the domain.
 *
 * `<wbr>` IS A SOFT WRAP OPPORTUNITY AND `anywhere` IS A LAST RESORT, which is
 * the whole mechanism. A browser takes an opportunity it is offered before it
 * falls back to breaking a word, so one mark is enough to move the break, and
 * nothing is added to the rendered text: `<wbr>` paints no glyph, contributes
 * nothing to `textContent` and copies as nothing.
 *
 * THE `@` AND NOT THE DOTS, WHICH A SECOND READER MEASURED AND I HAD WRONG.
 * Marking every dot as well sounds strictly better and is not: a browser fills
 * a line greedily, so it takes the LAST opportunity that fits, which is a dot
 * inside the domain. Measured against this stylesheet and these fonts at the
 * three `dd` widths this block takes, the dotted form rendered
 * `…@photonics.` / `lab.example` at 215px, which is the defect the row is
 * about, character for character. Marking only the `@` kept the domain whole
 * at every width from 153 to 265px.
 *
 * AFTER THE MARK AND NOT BEFORE IT, which is fact-run.ts's own choice for the
 * same reason. A line ending in `@` says another part follows; a line beginning
 * with `@` reads as a handle.
 *
 * `split` AND NOT A LOOKBEHIND. The first draft was `/(?<=[@.])/`, the only
 * lookbehind anywhere under `apps/web`, and `tsconfig.json` targets ES2017 while
 * nothing in the toolchain rewrites regex syntax: the literal was measured in
 * the built client chunk. This component reaches the browser through
 * SlotDayPanel, which is `"use client"`, and a regex literal an engine cannot
 * parse takes the whole chunk with it rather than this one function.
 *
 * An address with no `@` is left whole, which is every address this never sees
 * and is the honest answer for one that reaches it anyway.
 */
function breakable(email: string): ReactNode {
  const at = email.indexOf("@");
  if (at === -1) return email;
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  );
}
