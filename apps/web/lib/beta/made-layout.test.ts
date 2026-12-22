import { describe, expect, it } from "vitest";

import type { UserId } from "./ids";
import { MADE_LAYOUT_CLOSE_MS, closesAfterMs, madeLayoutPhase, type MadeLayout } from "./made-layout";
import type { LayoutEntry, LayoutId } from "./layouts";

/**
 * What 정렬 마크 추가 and 레지스트 타입 변환 say beside their title once 확인
 * has made a layout, and when they close themselves.
 *
 * `그래야 끝났는지 제대로 확인할 수 있으니깐.` The dialog watches the shelf's
 * own record of the id its route returned.
 */

const MADE: MadeLayout = { id: 31 as LayoutId, name: "ring_marks.gds" };

const BASE = {
  id: 31 as LayoutId,
  ownerUserId: 1 as UserId,
  originalFilename: "ring_marks.gds",
  gdsByteSize: 1024,
  tone: null,
  createdAt: "2026-01-02 03:04:05",
  gdsFileId: 12,
  alignMarks: null,
} as const;

const WAITING: LayoutEntry = { ...BASE, analysis: "waiting" };
const ANALYZING: LayoutEntry = { ...BASE, analysis: "analyzing" };
const FAILED: LayoutEntry = { ...BASE, analysis: "failed", failure: "layout_unreadable" };
const READY: LayoutEntry = {
  ...BASE,
  analysis: "ready",
  layers: [],
  bbox: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 },
  previewFileId: null,
  patternSvgFileId: null,
};

describe("the line beside the title", () => {
  it("is idle before 확인 has made anything", () => {
    expect(madeLayoutPhase(null, undefined)).toEqual({ kind: "idle" });
  });

  it("is running while the shelf has not seen the new row yet, and while it waits or is analysed", () => {
    for (const entry of [undefined, WAITING, ANALYZING]) {
      expect(madeLayoutPhase(MADE, entry)).toEqual({ kind: "running", name: "ring_marks.gds" });
    }
  });

  it("is done once the new layout's analysis is ready", () => {
    expect(madeLayoutPhase(MADE, READY)).toEqual({ kind: "done", name: "ring_marks.gds" });
  });

  it("is failed, with the card's own reason, when the analysis fails", () => {
    expect(madeLayoutPhase(MADE, FAILED)).toEqual({
      kind: "failed",
      name: "ring_marks.gds",
      failure: "layout_unreadable",
    });
  });

  it("is idle again for a dialog closed before the job ended, whatever the shelf says later", () => {
    // Closing forgets what was made, so a ready row later moves nothing.
    expect(madeLayoutPhase(null, READY)).toEqual({ kind: "idle" });
  });
});

describe("the dialog closing itself", () => {
  it("only once the layout is done, after a pause long enough to read 완료!", () => {
    expect(closesAfterMs({ kind: "done", name: "x" })).toBe(MADE_LAYOUT_CLOSE_MS);
    expect(MADE_LAYOUT_CLOSE_MS).toBeGreaterThanOrEqual(1000);
    expect(MADE_LAYOUT_CLOSE_MS).toBeLessThanOrEqual(2000);
  });

  it("never while running, after a failure, or for a dialog closed early", () => {
    expect(closesAfterMs({ kind: "idle" })).toBeNull();
    expect(closesAfterMs({ kind: "running", name: "x" })).toBeNull();
    expect(closesAfterMs({ kind: "failed", name: "x", failure: "internal" })).toBeNull();
  });
});
