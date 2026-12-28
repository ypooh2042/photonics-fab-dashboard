import { describe, expect, it } from "vitest";
import {
  allPicked,
  firstTarget,
  pickedInOrder,
  standingTarget,
  toggledAll,
  toggledPick,
} from "./defer-pick";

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
    expect(pickedInOrder(ROWS, once)).toEqual([7]);
    expect(pickedInOrder(ROWS, toggledPick(once, 7))).toEqual([]);
  });

  it("sends the ticked rows in the slot's order, whatever order they were ticked in", () => {
    const ticked = toggledPick(toggledPick(new Set(), 30), 11);
    expect(pickedInOrder(ROWS, ticked)).toEqual([11, 30]);
  });

  it("ticks every row from 전체 선택, and unticks every row once all are ticked", () => {
    const some = toggledPick(new Set(), 7);
    const all = toggledAll(ROWS, some);
    expect(pickedInOrder(ROWS, all)).toEqual([11, 7, 30]);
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
