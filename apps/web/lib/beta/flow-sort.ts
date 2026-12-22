import type { DictKey } from "@/lib/i18n";

/**
 * The flow list's three orders: `만든 날짜순▼/▲, 수정 날짜순▼/▲, 이름순▼/▲ ...
 * 누르면 그 순으로 배치되고, 한번 더 누르면 내림차순/오름차순 토글`.
 *
 * One table entry per order, holding its label, the direction its first press
 * starts at and how it compares two flows. A fourth order is a fourth entry.
 */

export type FlowSortKey = "created" | "updated" | "name";
export type SortOrder = "asc" | "desc";

export interface FlowSort {
  readonly key: FlowSortKey;
  readonly order: SortOrder;
}

/** What an order reads off a row. Timestamps are 'YYYY-MM-DD HH:MM:SS', which compare as strings. */
export interface SortableFlow {
  readonly id: number;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface SortEntry {
  readonly label: DictKey;
  readonly startsAt: SortOrder;
  /** Ascending. */
  readonly compare: (a: SortableFlow, b: SortableFlow) => number;
}

/**
 * Korean collation whatever the page's language, so 가나다 comes before ABC as
 * the owner wrote them, and the order cannot differ between the server's paint
 * and the browser's. `numeric` puts `run 2` before `run 10`.
 */
const NAMES = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const FLOW_SORTS: Readonly<Record<FlowSortKey, SortEntry>> = {
  created: { label: "betaChipsSortCreated", startsAt: "desc", compare: (a, b) => byText(a.createdAt, b.createdAt) },
  updated: { label: "betaChipsSortUpdated", startsAt: "desc", compare: (a, b) => byText(a.updatedAt, b.updatedAt) },
  name: { label: "betaChipsSortName", startsAt: "asc", compare: (a, b) => NAMES.compare(a.name, b.name) },
};

export const FLOW_SORT_KEYS: readonly FlowSortKey[] = ["created", "updated", "name"];

/** Newest made first, which is the list's order before anybody presses anything. */
export const DEFAULT_FLOW_SORT: FlowSort = { key: "created", order: "desc" };

/** A copy in the given order. A tie goes to the newer id whichever way the key runs, so the order is stable. */
export function sortFlows<Row extends SortableFlow>(rows: readonly Row[], sort: FlowSort): Row[] {
  const { compare } = FLOW_SORTS[sort.key];
  const sign = sort.order === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * compare(a, b) || b.id - a.id);
}

/** Pressing an order that is not on starts it at its own direction; pressing the one that is on flips it. */
export function nextSort(current: FlowSort, pressed: FlowSortKey): FlowSort {
  if (current.key !== pressed) return { key: pressed, order: FLOW_SORTS[pressed].startsAt };
  return { key: pressed, order: current.order === "asc" ? "desc" : "asc" };
}

/** The direction a button shows: the order it is in when on, the one a press would start it at when off. */
export function shownOrder(current: FlowSort, key: FlowSortKey): SortOrder {
  return current.key === key ? current.order : FLOW_SORTS[key].startsAt;
}

/** `?sort=` as `<key>-<order>`, or null for the default so the plain address stays plain. */
export function flowSortParam(sort: FlowSort): string | null {
  if (sort.key === DEFAULT_FLOW_SORT.key && sort.order === DEFAULT_FLOW_SORT.order) return null;
  return `${sort.key}-${sort.order}`;
}

/** Reads `?sort=` back; anything it does not know is the default. */
export function parseFlowSort(raw: string | null | undefined): FlowSort {
  const match = /^(created|updated|name)-(asc|desc)$/.exec(raw ?? "");
  if (match === null) return DEFAULT_FLOW_SORT;
  return { key: match[1] as FlowSortKey, order: match[2] as SortOrder };
}
