import { describe, expect, it } from "vitest";
import {
  DEFAULT_FLOW_SORT,
  FLOW_SORT_KEYS,
  flowSortParam,
  nextSort,
  parseFlowSort,
  sortFlows,
  type SortableFlow,
} from "./flow-sort";

/** The flow list's three orders: which way each starts, what a second press does, and the URL spelling. */

const FLOWS: readonly SortableFlow[] = [
  { id: 1, name: "run 10", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-09 09:00:00" },
  { id: 2, name: "run 2", createdAt: "2026-03-02 09:00:00", updatedAt: "2026-03-03 09:00:00" },
  { id: 3, name: "링 공진기", createdAt: "2026-03-03 09:00:00", updatedAt: "2026-03-04 09:00:00" },
  { id: 4, name: "Alpha", createdAt: "2026-03-04 09:00:00", updatedAt: "2026-03-05 09:00:00" },
];

const ids = (rows: readonly SortableFlow[]) => rows.map((row) => row.id);

describe("sortFlows", () => {
  it("puts the newest made first by default, which is the list's order before any press", () => {
    expect(ids(sortFlows(FLOWS, DEFAULT_FLOW_SORT))).toEqual([4, 3, 2, 1]);
    expect(ids(sortFlows(FLOWS, { key: "created", order: "asc" }))).toEqual([1, 2, 3, 4]);
  });

  it("puts the most recently modified first, and last when ascending", () => {
    expect(ids(sortFlows(FLOWS, { key: "updated", order: "desc" }))).toEqual([1, 4, 3, 2]);
    expect(ids(sortFlows(FLOWS, { key: "updated", order: "asc" }))).toEqual([2, 3, 4, 1]);
  });

  it("orders names 가나다 then ABC, numbers as numbers, and reverses that descending", () => {
    expect(sortFlows(FLOWS, { key: "name", order: "asc" }).map((row) => row.name)).toEqual([
      "링 공진기",
      "Alpha",
      "run 2",
      "run 10",
    ]);
    expect(sortFlows(FLOWS, { key: "name", order: "desc" }).map((row) => row.name)).toEqual([
      "run 10",
      "run 2",
      "Alpha",
      "링 공진기",
    ]);
  });

  it("ignores case in names", () => {
    const rows = [
      { id: 1, name: "beta", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-01 09:00:00" },
      { id: 2, name: "Alpha", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-01 09:00:00" },
    ];
    expect(ids(sortFlows(rows, { key: "name", order: "asc" }))).toEqual([2, 1]);
  });

  it("breaks a tie on the newer id first, whichever way the key runs", () => {
    const tied = [
      { id: 5, name: "same", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-01 09:00:00" },
      { id: 9, name: "same", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-01 09:00:00" },
      { id: 7, name: "same", createdAt: "2026-03-01 09:00:00", updatedAt: "2026-03-01 09:00:00" },
    ];
    for (const key of FLOW_SORT_KEYS) {
      for (const order of ["asc", "desc"] as const) {
        expect(ids(sortFlows(tied, { key, order }))).toEqual([9, 7, 5]);
      }
    }
  });

  it("leaves the rows it was handed in their order", () => {
    const rows = [...FLOWS];
    sortFlows(rows, { key: "name", order: "asc" });
    expect(ids(rows)).toEqual([1, 2, 3, 4]);
  });
});

describe("nextSort", () => {
  it("starts an inactive key at its own default order", () => {
    expect(nextSort(DEFAULT_FLOW_SORT, "updated")).toEqual({ key: "updated", order: "desc" });
    expect(nextSort(DEFAULT_FLOW_SORT, "name")).toEqual({ key: "name", order: "asc" });
    expect(nextSort({ key: "name", order: "desc" }, "created")).toEqual({ key: "created", order: "desc" });
  });

  it("flips the active key, and flips it back", () => {
    const once = nextSort(DEFAULT_FLOW_SORT, "created");
    expect(once).toEqual({ key: "created", order: "asc" });
    expect(nextSort(once, "created")).toEqual({ key: "created", order: "desc" });
    expect(nextSort({ key: "name", order: "asc" }, "name")).toEqual({ key: "name", order: "desc" });
  });
});

describe("the ?sort= spelling", () => {
  it("is absent for the default and key-order otherwise", () => {
    expect(flowSortParam(DEFAULT_FLOW_SORT)).toBeNull();
    expect(flowSortParam({ key: "created", order: "asc" })).toBe("created-asc");
    expect(flowSortParam({ key: "updated", order: "desc" })).toBe("updated-desc");
    expect(flowSortParam({ key: "name", order: "asc" })).toBe("name-asc");
  });

  it("reads back what it writes", () => {
    for (const key of FLOW_SORT_KEYS) {
      for (const order of ["asc", "desc"] as const) {
        expect(parseFlowSort(flowSortParam({ key, order }))).toEqual({ key, order });
      }
    }
  });

  it("falls back to the default on anything it does not know", () => {
    for (const raw of [null, "", "name", "name-up", "size-desc", "created-desc-x", "NAME-ASC"]) {
      expect(parseFlowSort(raw)).toEqual(DEFAULT_FLOW_SORT);
    }
  });
});
