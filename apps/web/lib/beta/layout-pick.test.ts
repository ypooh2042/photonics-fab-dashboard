import { describe, expect, it } from "vitest";
import {
  layoutPickOf,
  layoutPickRows,
  type ChipLayoutView,
  type LayoutChoiceView,
} from "./layout-pick";
import { dictionary, type DictKey } from "@/lib/i18n";
import { FACT_SEPARATOR } from "./fact-run";

const t = (key: DictKey): string => dictionary[key].ko;

const uploaded: readonly LayoutChoiceView[] = [
  { id: 7, name: "ring resonator A.gds", analysis: "ready" },
  { id: 9, name: "SiN300 rib.gds", analysis: "ready" },
];

const none: ChipLayoutView = { kind: "none" };
const linked: ChipLayoutView = { kind: "linked", id: 9, name: "SiN300 rib.gds" };
const deleted: ChipLayoutView = { kind: "deleted", id: 4 };

describe("the rows a chip is offered", () => {
  it("offers clearing the layout first, whatever the chip names", () => {
    for (const layout of [none, linked, deleted]) {
      const [first] = layoutPickRows(layout, uploaded, t);
      expect(first).toEqual({ pick: null, label: t("betaChipsLayoutNone"), blocked: false });
    }
  });

  it("offers every uploaded layout in the order the page handed them over", () => {
    expect(layoutPickRows(linked, uploaded, t).map((row) => row.pick)).toEqual([null, 7, 9]);
  });

  it("blocks nothing when the chip names a live layout", () => {
    expect(layoutPickRows(linked, uploaded, t).some((row) => row.blocked)).toBe(false);
  });

  /** deleteLayout soft-deletes and never clears chips.layout_id, so the row a
      chip points at can be gone while the chip still points at it. */
  it("shows the tombstone the chip names, and offers it as nothing to pick", () => {
    const rows = layoutPickRows(deleted, uploaded, t);
    expect(rows[1]).toEqual({ pick: 4, label: t("betaFlowLayoutDeleted"), blocked: true });
    expect(rows.filter((row) => row.blocked)).toHaveLength(1);
  });

  it("leaves the tombstone out when the chip names no layout", () => {
    expect(layoutPickRows(none, uploaded, t).map((row) => row.pick)).toEqual([null, 7, 9]);
  });

  it("offers clearing the layout to a designer who has uploaded nothing", () => {
    expect(layoutPickRows(none, [], t).map((row) => row.pick)).toEqual([null]);
  });

  it("lists a layout still being analyzed or failed, blocked and saying which", () => {
    const rows = layoutPickRows(
      none,
      [
        { id: 11, name: "new.gds", analysis: "waiting" },
        { id: 12, name: "running.gds", analysis: "analyzing" },
        { id: 13, name: "broken.gds", analysis: "failed" },
        ...uploaded,
      ],
      t,
    );
    expect(rows.map(({ pick, label, blocked }) => [pick, label, blocked])).toEqual([
      [null, t("betaChipsLayoutNone"), false],
      [11, `new.gds${FACT_SEPARATOR}분석 중`, true],
      [12, `running.gds${FACT_SEPARATOR}분석 중`, true],
      [13, `broken.gds${FACT_SEPARATOR}분석 실패`, true],
      [7, "ring resonator A.gds", false],
      [9, "SiN300 rib.gds", false],
    ]);
  });
});

describe("the row the picker opens on", () => {
  it("is the live layout the chip names", () => {
    expect(layoutPickOf(linked)).toBe(9);
  });

  it("is the tombstone, and not 레이아웃 없음, when the chip names a deleted layout", () => {
    expect(layoutPickOf(deleted)).toBe(4);
  });

  it("is a row the list holds, in all three cases", () => {
    for (const layout of [none, linked, deleted]) {
      const picks = layoutPickRows(layout, uploaded, t).map((row) => row.pick);
      expect(picks).toContain(layoutPickOf(layout));
    }
  });
});
