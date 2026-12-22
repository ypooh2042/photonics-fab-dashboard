import { describe, expect, it } from "vitest";
import { asksToClose, frontierAfterPress, progressOf } from "./flow-progress";

/**
 * The marks are built by hand here, gap included, because the gap is the state
 * this module exists to read safely and no writer produces one any more.
 */
function spine(...done: boolean[]) {
  return done.map((marked, index) => ({ position: index + 1, done: marked, id: index + 1 }));
}

describe("where a flow stands", () => {
  it("is unplanned when there are no steps, which is not the same as at step zero", () => {
    expect(progressOf([])).toEqual({ doneThrough: 0, total: 0, stance: { at: "unplanned" } });
  });

  it("is at the first unmarked step, and answers it with the caller's own step", () => {
    const steps = spine(true, true, false, false);

    const progress = progressOf(steps);

    expect(progress.doneThrough).toBe(2);
    expect(progress.total).toBe(4);
    expect(progress.stance).toEqual({ at: "step", step: steps[2] });
  });

  it("is at step zero with nothing marked", () => {
    const progress = progressOf(spine(false, false));

    expect(progress.doneThrough).toBe(0);
    expect(progress.stance).toEqual({ at: "step", step: { position: 1, done: false, id: 1 } });
  });

  it("is finished when every step is marked, so there is nothing to be at", () => {
    const progress = progressOf(spine(true, true));

    expect(progress.doneThrough).toBe(2);
    expect(progress.stance).toEqual({ at: "finished" });
  });

  /** A row the old one-step-at-a-time command could leave behind. */
  it("reads the done prefix and not the last mark, so a gap claims nothing", () => {
    const progress = progressOf(spine(true, false, true));

    expect(progress.doneThrough).toBe(1);
    expect(progress.stance).toEqual({ at: "step", step: { position: 2, done: false, id: 2 } });
  });
});

describe("pressing a dot", () => {
  it("sets the frontier where the press was, when the press is ahead of it", () => {
    expect(frontierAfterPress(7, 2)).toBe(7);
  });

  it("retreats the frontier by one when the press is on it", () => {
    expect(frontierAfterPress(3, 3)).toBe(2);
  });

  it("clears the flow when the press is on a frontier of one", () => {
    expect(frontierAfterPress(1, 1)).toBe(0);
  });

  it("rewinds to the press when it is behind the frontier", () => {
    expect(frontierAfterPress(2, 6)).toBe(2);
  });
});

describe("asking whether to close the flow", () => {
  it("asks on the press that put the frontier on the last step", () => {
    expect(asksToClose(11, 11, false)).toBe(true);
  });

  it("asks nothing on a press that left a step behind the frontier", () => {
    expect(asksToClose(10, 11, false)).toBe(false);
  });

  /** 이미 완료 처리된 공정에서는 다시 뜨면 안 된다. */
  it("asks nothing about a flow the designer has already closed", () => {
    expect(asksToClose(11, 11, true)).toBe(false);
  });

  /**
   * 되돌린 뒤에 또 떠서는 안 된다 is not this function's to answer, and this case
   * is what says so. A reopened flow's spine is still full and this reports
   * true for it, which is harmless precisely because nothing calls it outside a
   * press: a designer who took a closing back pressed no dot, so the question is
   * not reached until they fill the spine again themselves.
   */
  it("asks again once a reopened flow's last step has been pressed back on", () => {
    expect(asksToClose(11, 11, false)).toBe(true);
  });

  /** A chip with no steps has a frontier of nought and a length of nought, and nothing to have finished. */
  it("asks nothing about a flow with no steps", () => {
    expect(asksToClose(0, 0, false)).toBe(false);
  });
});
