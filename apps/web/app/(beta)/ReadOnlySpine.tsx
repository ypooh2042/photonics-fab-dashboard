import { progressOf, type ProgressStep } from "@/lib/beta/flow-progress";

/**
 * The same chain the chips listing draws, lying along the row and with nothing
 * to press: 척추 그래프 다시 가로로 원상복귀.
 *
 * IT STOOD ON END FOR ONE ROUND AND THAT WAS THE OWNER'S OWN 세로 척추 그래프
 * (수정불가), asked for when the chain was the narrow thing beside a picture.
 * The column beside the picture now carries the two ways in as well, so it is
 * as wide as two cards, and a chain drawn down one edge of it was a measure
 * read in the one direction the column has room to spare.
 *
 * IT IS THE LISTING'S SPINE AND NOT A SECOND ONE. Every class here is
 * `ChipSpine.tsx`'s, so the dot, the hairline, the done fill and the frontier
 * ring are the same rules and cannot drift from the listing's; the only
 * addition is `data-figure="true"`, which says this chain is a drawing rather
 * than a strip of controls. In the same block of the stylesheet that attribute
 * takes back the two things that belong to a control, the hover swell and the
 * pointer cursor, and draws the current vertebra at the size a drawing of one
 * number needs: 현재 step의 원 크기를 좀 키우고 현재 step 주변의 선분 길이를
 * 늘려서, 확실하게 현재 step을 강조하는게 좋을듯.
 *
 * THE ATTRIBUTE IS WHY THE LISTING IS UNTOUCHED. `data-current` is already on
 * the frontier vertebra of every chain on this surface, so the emphasis could
 * have been written on that attribute alone and would then have landed on each
 * row of the chips listing too. There the chain is forty-four aimable cells
 * sharing a subgrid column with every sibling row, and a cell three times the
 * pitch would move the controls on every other row with it.
 *
 * SPANS AND NOT BUTTONS, which is the whole of 수정불가. A disabled button
 * would still be a button, would still be announced as one, and would still be
 * the kind of thing a reader expects to answer a press. There is nothing here
 * to focus and nothing to click, so there is no state, no handler and no
 * `postBeta`, which is also why this is a server component where the listing's
 * spine has to be a client one.
 *
 * `aria-hidden`, BECAUSE THE SENTENCE BESIDE IT SAYS THIS IN WORDS. The
 * listing's spine carries the step on every vertebra's accessible name because
 * each one is a control a reader has to be able to aim at. This chain is a
 * picture of one number, and the hero prints that number and the step the flow
 * is at as text next to it, so announcing the chain as well would say the same
 * fact twice.
 *
 * It also carries no commission ground, where the listing's does. A band saying
 * which steps the facility runs is a second question, and this is the one place
 * on the surface where the measure gets a single reading and the words beside it
 * carry the rest.
 */
export default function ReadOnlySpine({ steps }: { readonly steps: readonly ProgressStep[] }) {
  const progress = progressOf(steps);

  return (
    <div className="step-spine" data-figure="true" aria-hidden="true">
      <div className="spine-track">
        {steps.map((step) => {
          // Read off the frontier rather than off this step's own mark, which
          // is what the listing's spine does and is why a gapped row drawn
          // here and there reads the same.
          const done = step.position <= progress.doneThrough;
          const here = progress.stance.at === "step" && progress.stance.step.position === step.position;
          // The end of the measure on a finished flow, which is D37: with no
          // ring at all, a column of identical green dots reads as a rule and
          // not as a chain.
          const ended = progress.stance.at === "finished" && step.position === progress.total;
          return (
            <span
              key={step.position}
              className="spine-step"
              data-done={done ? "true" : undefined}
              data-current={here || ended ? "true" : undefined}
            >
              <span className="spine-dot" />
            </span>
          );
        })}
      </div>
    </div>
  );
}
