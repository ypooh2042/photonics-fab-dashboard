import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cardIsWhole, layoutViewChoice, stripLeadingCard, stripReach, WHOLE_CARD_RATIO } from "./layout-shelf";

describe("which shape the layouts page is in", () => {
  it("takes either of the two a reader can pick", () => {
    expect(layoutViewChoice("cards")).toBe("cards");
    expect(layoutViewChoice("list")).toBe("list");
  });

  it("falls back to cards, which is the shape the owner asked for by default", () => {
    expect(layoutViewChoice(undefined)).toBe("cards");
    expect(layoutViewChoice("")).toBe("cards");
    expect(layoutViewChoice("grid")).toBe("cards");
    expect(layoutViewChoice("<script>")).toBe("cards");
  });
});

describe("which card the shelf's leading edge is against", () => {
  // One card and the gap beside it, which is what `stripStep` reads back off
  // two laid-out cards and what one press moves. 356 is the card alone, and
  // passing that as the step is what let an example elsewhere claim a figure
  // that proved nothing.
  const STEP = 380;

  it("names the first card on a shelf nobody has moved", () => {
    expect(stripLeadingCard(0, STEP, 10)).toBe(0);
  });

  it("names the card one press along", () => {
    expect(stripLeadingCard(STEP, STEP, 10)).toBe(1);
    expect(stripLeadingCard(2 * STEP, STEP, 10)).toBe(2);
  });

  // The step is the browser's own figure, read back off two laid-out cards, and
  // a settled snap lands a fraction either side of it. Floored rather than
  // rounded, a shelf resting at 711.6 would report card 2 while the reader is
  // looking at card 3.
  it("rounds to the nearest card rather than down, because a snap lands either side", () => {
    expect(stripLeadingCard(759.4, STEP, 10)).toBe(2);
    expect(stripLeadingCard(760.6, STEP, 10)).toBe(2);
    expect(stripLeadingCard(570, STEP, 10)).toBe(2);
  });

  it("never names a card the list does not hold", () => {
    expect(stripLeadingCard(99999, STEP, 10)).toBe(9);
    expect(stripLeadingCard(-50, STEP, 10)).toBe(0);
  });

  // Both are the first paint, before a layout exists to measure: the step is
  // read off two card elements and there may be fewer than two.
  it("answers for a shelf that has not been laid out yet", () => {
    expect(stripLeadingCard(0, 0, 10)).toBe(0);
    expect(stripLeadingCard(120, -1, 10)).toBe(0);
    expect(stripLeadingCard(0, STEP, 0)).toBe(0);
  });
});

describe("which way the shelf can still travel", () => {
  /**
   * The owner's second refinement, and the reason it needs no field of its own.
   * 드라이브 버튼은 레이아웃 수가 화면 범위를 벗어나야 생겨야 하고. A shelf no
   * wider than its column rests at zero with its whole width showing, so both
   * answers are false and LayoutShelf.tsx draws neither arrow.
   */
  it("offers no travel at all while the whole shelf fits its column", () => {
    expect(stripReach(0, 1392, 1392)).toEqual({ canBack: false, canForward: false });
    expect(stripReach(0, 1392, 760)).toEqual({ canBack: false, canForward: false });
  });

  it("offers forward only at the front of a shelf wider than its column", () => {
    expect(stripReach(0, 1392, 3800)).toEqual({ canBack: false, canForward: true });
  });

  it("offers both from anywhere in the middle", () => {
    expect(stripReach(356, 1392, 3800)).toEqual({ canBack: true, canForward: true });
  });

  /**
   * The other half of his refinement. 왼쪽 끝이나 오른쪽 끝에 왔을 때엔 드라이브
   * 버튼 둘 중 하나가 안보이게 되어야 좋을듯. At the far end the surviving answer
   * is the one pointing back, so that is the one arrow in the document.
   */
  it("offers back only at the end", () => {
    expect(stripReach(2408, 1392, 3800)).toEqual({ canBack: true, canForward: false });
  });

  /**
   * The subpixel the layout leaves at the far end. A shelf scrolled fully right
   * reports `scrollLeft + clientWidth` a fraction under `scrollWidth`, and
   * without the slack the forward arrow survives at the end of a list it cannot
   * move, which is the one state the refinement exists to remove.
   */
  it("calls the far end reached when it is a fraction short of it", () => {
    expect(stripReach(2407.6, 1392, 3800).canForward).toBe(false);
    expect(stripReach(0.4, 1392, 3800).canBack).toBe(false);
  });

  /**
   * The pair is what decides whether an arrow is in the document, so a shelf
   * that overflows must never answer false both ways: that would be a reader
   * stranded with no control on a row they can see continues.
   */
  it("always offers one way out of a shelf wider than its column", () => {
    for (let scrollLeft = 0; scrollLeft <= 2408; scrollLeft += 8) {
      const reach = stripReach(scrollLeft, 1392, 3800);
      expect(reach.canBack || reach.canForward, `at ${scrollLeft}`).toBe(true);
    }
  });
});

/**
 * Whether the column is showing enough of a card for the card to offer its three
 * controls.
 *
 * THE TWO LENGTHS COME OUT OF THE STYLESHEET AND NOT OUT OF THIS FILE, which is
 * the mechanism this suite used to carry for the window's breakpoint and which
 * went out with it. The first version of this test wrote the card's padding down
 * as 16 and `--space-md` is 17, so the bound it checked was a pixel off and
 * nothing in the repository would have said so. A threshold derived from a token
 * has to be checked against that token or it is a literal with a story.
 */
describe("how much of a card the column has to show", () => {
  const STYLESHEET = readFileSync(path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"), "utf8");

  const px = (property: string): number => {
    const found = new RegExp(`${property}\\s*:\\s*(\\d+)px`).exec(STYLESHEET);
    expect(found, `${property} in the stylesheet`).not.toBeNull();
    return Number(found![1]);
  };

  // The card is the picture plus its own padding and border on both sides, which
  // is how design-system.css derives `--size-layout-card`.
  const EDGE = px("--space-md") + 1;
  const CARD = px("--size-layout-art") + 2 * EDGE;
  const ratioAtCut = (cut: number) => (CARD - cut) / CARD;

  it("is derived from the card's own dead space rather than picked", () => {
    expect(CARD).toBe(356);
    expect(EDGE).toBe(18);
    expect(WHOLE_CARD_RATIO).toBeCloseTo(ratioAtCut(EDGE), 10);
  });

  /**
   * A cut is harmless exactly while it stays inside that dead space. The name's
   * first glyph starts there and the three glyph cells end there, so the same
   * figure bounds both edges, and the card at the boundary has to keep its
   * controls rather than lose them.
   */
  it("shows the controls on a card whose cut reaches nothing", () => {
    expect(cardIsWhole(1)).toBe(true);
    expect(cardIsWhole(ratioAtCut(0))).toBe(true);
    // Measured at a 768px viewport: the cut card is cut by 16.0px, shows its
    // name's whole ink and all three controls at 20 of 20.
    expect(cardIsWhole(ratioAtCut(16))).toBe(true);
    expect(cardIsWhole(ratioAtCut(EDGE))).toBe(true);
  });

  it("takes the controls off a card whose cut reaches one of them", () => {
    // Measured at 1920: a 56px cut leaves the three controls at 20, 10 and 0 of
    // 20px, and at 1024 a 140px cut leaves all three at 0.
    expect(cardIsWhole(ratioAtCut(EDGE + 1))).toBe(false);
    expect(cardIsWhole(ratioAtCut(56))).toBe(false);
    expect(cardIsWhole(ratioAtCut(140))).toBe(false);
    expect(cardIsWhole(0)).toBe(false);
  });

  /**
   * The share is continuous in the reader's width rather than clustered, which
   * is the reason a figure near 1 is wrong. A column of 380k + 356 cuts the
   * trailing card by almost nothing: measured, 0.994 at viewports 782 and 1162,
   * 0.989 at 780 and 1160, and 0.983 at 1158. A threshold up near 1 strips the
   * pen, the download and the can off every one of those while they hide
   * nothing.
   */
  it("is low enough that a card cut by a few pixels keeps its controls", () => {
    for (const cut of [2, 4, 6, 10, 14]) {
      expect(cardIsWhole(ratioAtCut(cut)), `cut by ${cut}px`).toBe(true);
    }
  });
});
