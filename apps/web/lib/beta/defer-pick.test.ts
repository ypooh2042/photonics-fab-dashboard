import { describe, expect, it } from "vitest";
import {
  allPicked,
  firstTarget,
  minutesLine,
  minutesThere,
  pickedInOrder,
  standingTarget,
  toggledAll,
  toggledPick,
} from "./defer-pick";
import { translate } from "@/lib/i18n";

/**
 * Which rows of the deferral popup are ticked, and what 옮기기 sends from them.
 * The rows are the slot's commitments in the order the lab was asked.
 */
const ROWS = [{ bookingId: 11 }, { bookingId: 7 }, { bookingId: 30 }] as const;

describe("ticking the deferral popup's rows", () => {
  it("opens with nothing to send", () => {
    expect(pickedInOrder(ROWS, new Set())).toEqual([]);
    expect(allPicked(ROWS, new Set())).toBe(false);
  });

  it("ticks one row and unticks it again", () => {
    const once = toggledPick(new Set(), 7);
    expect(pickedInOrder(ROWS, once).map((row) => row.bookingId)).toEqual([7]);
    expect(pickedInOrder(ROWS, toggledPick(once, 7))).toEqual([]);
  });

  it("sends the ticked rows in the slot's order, whatever order they were ticked in", () => {
    const ticked = toggledPick(toggledPick(new Set(), 30), 11);
    expect(pickedInOrder(ROWS, ticked).map((row) => row.bookingId)).toEqual([11, 30]);
  });

  it("ticks every row from 전체 선택, and unticks every row once all are ticked", () => {
    const some = toggledPick(new Set(), 7);
    const all = toggledAll(ROWS, some);
    expect(pickedInOrder(ROWS, all).map((row) => row.bookingId)).toEqual([11, 7, 30]);
    expect(allPicked(ROWS, all)).toBe(true);
    expect(pickedInOrder(ROWS, toggledAll(ROWS, all))).toEqual([]);
  });

  it("does not count an empty list as all ticked", () => {
    expect(allPicked([], new Set())).toBe(false);
  });
});

describe("where the ticked rows go", () => {
  const inTurn = { inTurn: "machine", slots: [{ id: 5 }, { id: 8 }] } as const;
  const mustPick = { inTurn: null, slots: [{ id: 5 }] } as const;

  it("starts at the slots in turn, and at nothing where the operator has to pick", () => {
    expect(firstTarget(inTurn)).toBe("in-turn");
    expect(firstTarget(mustPick)).toBeNull();
  });

  it("keeps a picked slot while it is offered, and never turns it into the others", () => {
    expect(standingTarget(inTurn, 8)).toBe(8);
    expect(standingTarget(inTurn, 99)).toBeNull();
    expect(standingTarget(mustPick, "in-turn")).toBeNull();
  });
});

describe("what a row's minutes become in the picked slot", () => {
  const offered = {
    slots: [
      { id: 5, takes: [{ bookingId: 11, minutes: 17 }, { bookingId: 7, minutes: "unpriceable" }] },
      { id: 8, takes: [{ bookingId: 11, minutes: 7 }] },
    ],
  } as const;
  const read = (now: number | null, target: Parameters<typeof minutesThere>[1], bookingId = 11) =>
    minutesLine(now, minutesThere(offered, target, bookingId), (key) => translate(key, "ko"))?.replaceAll("\u00a0", " ") ?? null;

  it("shows both only where the slot changes the figure", () => {
    expect(read(7, 5)).toBe("7 분 → 17 분");
    expect(read(7, 8)).toBe("7 분");
  });

  it("leaves the figure alone while no one slot is picked", () => {
    expect(read(7, "in-turn")).toBe("7 분");
    expect(read(7, null)).toBe("7 분");
  });

  it("says a figure cannot be calculated, and nothing where there is none to say", () => {
    expect(read(7, 5, 7)).toBe("7 분 → 계산할 수 없음");
    expect(read(null, 5, 99)).toBeNull();
  });
});
