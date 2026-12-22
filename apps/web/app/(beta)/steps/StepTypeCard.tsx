import Link from "next/link";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { STEP_GLYPHS } from "@/lib/beta/step-glyph";
import { STEP_REGISTRY, type StepType } from "@/lib/beta/step-registry";
import StepGlyph from "./StepGlyph";

/**
 * One step type, as the thing a designer presses to read about it.
 *
 * An `<a>` and not a div that listens for a click, which is the whole of why
 * this is a Link. Middle-click, a modifier-click into a new tab, Enter from the
 * keyboard, the browser's own focus ring and the status bar showing where it
 * goes all arrive with the element and none of them would arrive with a
 * handler.
 *
 * THE SENTENCE IS IN THE DOM AT REST AND STAYS THERE. A pointer changes how it
 * looks and never whether it exists. A touch screen has no hover at all, text
 * that only appears under a pointer is text a screen reader never reaches and
 * Ctrl+F never finds, and the reduced-motion state is then the state the card
 * is already in. The border and the slight growth are in design-system.css for
 * the same reason, so this surface's one reduced-motion block catches them with
 * everything else rather than this file carrying a second copy of that rule.
 *
 * WHAT THE CARD IS MADE OF, in the order a reader meets it. The step's picture,
 * which is what tells one card from another before any word is read; the name
 * at tagline weight, 21px and much heavier than the 17px row it replaced; and
 * the step's own sentence, which runs from one clause to three and gives each
 * card its own shape. Three parts and no fourth.
 *
 * The footer under the sentence is gone at the owner's word. It carried what
 * the step was made of on the left and the word 열기 on the right, and he
 * wanted neither. The materials are on the page the card opens, where a reader
 * who wants them is already looking; the affordance is the pointer, the focus
 * ring and the status bar, which arrive with the `<a>` above. The footer was
 * the one part pinned to the card's bottom edge, by the `margin-block-start:
 * auto` that went with it; the grid still stretches every card in a row to one
 * height, so what changed is that the slack is now under the sentence instead
 * of between the sentence and a line of small print.
 */
export default function StepTypeCard({ stepType, lang }: { stepType: StepType; lang: Lang }) {
  const t = (key: DictKey) => translate(key, lang);
  const spec = STEP_REGISTRY[stepType];

  return (
    <Link className="type-card" data-glyph={STEP_GLYPHS[stepType]} href={`/steps/${stepType}`}>
      {/* THE PICTOGRAM, in the slot data-glyph above named for it. Above the
          name rather than beside it, because it is what tells eleven cards
          apart from across the screen and a reader scanning for 식각 finds the
          trench before they read a word.

          data-glyph stays on this element as well as on the drawing. It is the
          one handle on a card that a rename of the step type cannot move, which
          is how a probe presses a named card. */}
      <StepGlyph glyph={STEP_GLYPHS[stepType]} />
      {/* A heading, not a styled span. The index is eleven destinations and had
          exactly one heading on it, so a reader navigating by heading was told
          the page held nothing; eleven h2s under the h1 are the structure it
          actually has.

          IT WAS WRITTEN HERE THAT THE LINK'S NAME RUNS TOGETHER, AND THAT WAS
          A MEASUREMENT OF THE WRONG THING. What stood here quoted
          `칩 준비기판을 고르고 칩 크기를 정하는 단계입니다.기판` as the accessible
          name and concluded the heading ends with no separator. Re-measured
          11-27 on the running page, the two readings differ and only one of
          them is a name:

            textContent    칩 준비기판을 고르고 알맞은 크기의 칩을 준비합니다.
            accessible     칩 준비 기판을 고르고 알맞은 크기의 칩을 준비합니다.

          The accessible name computation puts a space between two block
          elements' text, so a reader hears the heading end. The run-together
          spelling is `textContent`, which nothing reads out. The old quote also
          predates the footer going, which is where its trailing 기판 came from.
          So there is nothing about this card's name to fix. */}
      <h2 className="tagline">{t(spec.label)}</h2>
      <span className="meta type-card-says">{t(spec.help)}</span>
    </Link>
  );
}
