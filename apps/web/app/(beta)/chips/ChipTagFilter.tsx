"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { MAX_TAG_LENGTH, carriesTag, tagQueryOf } from "@/lib/beta/chip-tags";
import {
  FLOW_SORTS,
  FLOW_SORT_KEYS,
  flowSortParam,
  nextSort,
  parseFlowSort,
  shownOrder,
  sortFlows,
  type FlowSort,
  type SortableFlow,
} from "@/lib/beta/flow-sort";
import { RECORD, RECORD_LIST } from "@/lib/beta/record-shape";

/** One server-rendered row of the flow list, with the tags the search matches and the facts the orders read. */
export interface FlowRow extends SortableFlow {
  readonly tags: readonly string[];
  readonly body: ReactNode;
}

const BOX_ID = "chip-tag-search";

const TagSearchContext = createContext<((tag: string) => void) | null>(null);

/** What a pill on the list calls to search for its tag, or null outside the list. */
export function useTagSearch(): ((tag: string) => void) | null {
  return useContext(TagSearchContext);
}

const ARROW = { desc: "▼", asc: "▲" } as const;
const ORDER_WORD = { desc: "betaChipsSortDesc", asc: "betaChipsSortAsc" } as const;

/** Writes one search parameter into the address in place, dropping it when null. */
function mirror(name: string, value: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (value === null) params.delete(name);
  else params.set(name, value);
  const rest = params.toString();
  window.history.replaceState(null, "", rest === "" ? window.location.pathname : `?${rest}`);
}

/**
 * The flow list under its head: the tag search box first, then 만든 날짜순,
 * 수정 날짜순 and 이름순 (unit 326, `태그 검색란 ... 맨 왼쪽에 배치하고, 그 옆에`).
 *
 * The list narrows as the box is typed into, `검색을 눌러야만 검색되는게 아니라,
 * 텍스트 입력 자동 반영해서 실시간으로`, and is then put in the pressed order
 * (lib/beta/flow-sort.ts). Every row is rendered on the server and filtered and
 * sorted here, so neither costs a request, and the match is `carriesTag`, the
 * same rule `?tag=` always meant. The text and the order are mirrored into
 * `?tag=` and `?sort=` so a reload or a shared link opens on the same list, and
 * the first paint reads both so that list never flashes in another order. Still
 * a GET form, so Enter before hydration lands on the same narrowed list.
 */
export default function ChipTagFilter({
  rows,
  tags,
  lang,
}: {
  readonly rows: readonly FlowRow[];
  readonly tags: readonly string[];
  readonly lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  const address = useSearchParams();
  const [text, setText] = useState(() => tagQueryOf(address.get("tag") ?? undefined));
  const [sort, setSort] = useState<FlowSort>(() => parseFlowSort(address.get("sort")));
  const query = text.trim();
  const shown = sortFlows(
    rows.filter((row) => carriesTag(row.tags, query)),
    sort,
  );
  const listId = `${BOX_ID}-tags`;

  function search(next: string) {
    setText(next);
    mirror("tag", next.trim() === "" ? null : next.trim());
  }

  function reorder(next: FlowSort) {
    setSort(next);
    mirror("sort", flowSortParam(next));
  }

  return (
    <TagSearchContext.Provider value={search}>
      <div className="chip-list-head">
        <form
          method="get"
          action="/chips"
          role="search"
          onSubmit={(event) => event.preventDefault()}
        >
          <input
            id={BOX_ID}
            className="tag-search-box"
            name="tag"
            type="text"
            list={listId}
            maxLength={MAX_TAG_LENGTH}
            value={text}
            placeholder={t("betaChipTagSearchLabel")}
            aria-label={t("betaChipTagSearchLabel")}
            onChange={(event) => search(event.target.value)}
          />
          <datalist id={listId}>
            {tags.map((known) => (
              <option key={known} value={known} />
            ))}
          </datalist>
        </form>
        {FLOW_SORT_KEYS.map((key) => {
          const order = shownOrder(sort, key);
          return (
            <button
              key={key}
              type="button"
              className="button-pearl-capsule"
              aria-pressed={sort.key === key}
              aria-label={`${t(FLOW_SORTS[key].label)} · ${t(ORDER_WORD[order])}`}
              onClick={() => reorder(nextSort(sort, key))}
            >
              {`${t(FLOW_SORTS[key].label)} ${ARROW[order]}`}
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? <p className="notice">{t("betaChipTagSearchEmpty")}</p> : null}
      <div className={RECORD_LIST}>
        {shown.map((row) => (
          <div className={RECORD} key={row.id}>
            {row.body}
          </div>
        ))}
      </div>
    </TagSearchContext.Provider>
  );
}
