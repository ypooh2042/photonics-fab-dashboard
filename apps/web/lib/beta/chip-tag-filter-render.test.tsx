import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChipTagFilter, { type FlowRow } from "@/app/(beta)/chips/ChipTagFilter";
import ChipTagLink from "@/app/(beta)/chips/ChipTagLink";

/** The flow list narrowing as the tag search is typed into and reordering by its sort buttons, read off a live render. */

const search = vi.hoisted(() => ({ query: "" }));

// Before react-dom loads, because its change plugin decides once, at import,
// whether a text box's `input` event exists, and without a DOM it never listens.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.query),
}));

function row(id: number, name: string, tags: readonly string[], updatedAt = `2026-03-0${id} 09:00:00`): FlowRow {
  return {
    id,
    name,
    createdAt: `2026-03-0${id} 09:00:00`,
    updatedAt,
    tags,
    body: <p className="record-name">{name}</p>,
  };
}

const ROWS: readonly FlowRow[] = [
  row(3, "run C", ["Ring Bus", "grating"]),
  row(2, "run B", ["taper"]),
  row(1, "run A", []),
];

function filterOf(rows: readonly FlowRow[] = ROWS) {
  return <ChipTagFilter rows={rows} tags={["grating", "Ring Bus", "taper"]} lang="ko" />;
}

let dom: JSDOM;
let root: Root;

beforeEach(() => {
  search.query = "";
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>", {
    url: "http://localhost/chips",
  });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    self: dom.window,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  root = createRoot(dom.window.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const key of ["window", "document", "HTMLElement", "self", "IS_REACT_ACT_ENVIRONMENT"])
    Reflect.deleteProperty(globalThis, key);
});

function mount(element = filterOf()): Document {
  act(() => root.render(element));
  return dom.window.document;
}

function boxOf(document: Document): HTMLInputElement {
  const box = document.querySelector<HTMLInputElement>('input[name="tag"]');
  if (box === null) throw new Error("no tag search box");
  return box;
}

function type(box: HTMLInputElement, text: string) {
  const setValue = Object.getOwnPropertyDescriptor(
    dom.window.HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setValue.call(box, text);
    box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}

function shown(document: Document): readonly string[] {
  return [...document.querySelectorAll(".record-list > .record > .record-name")].map(
    (name) => name.textContent ?? "",
  );
}

function noMatch(document: Document): boolean {
  return [...document.querySelectorAll(".notice")].some(
    (notice) => notice.textContent === "검색 결과 없음",
  );
}

describe("the flow list's tag search", () => {
  it("heads the list with a small 태그 검색 box offering the owner's tags, first and with no search button", () => {
    const document = mount();
    expect(document.querySelector(".chip-list-head > :first-child input")).toBe(boxOf(document));
    const box = boxOf(document);
    expect(box.getAttribute("aria-label")).toBe("태그 검색");
    expect(box.getAttribute("placeholder")).toBe("태그 검색");
    expect(box.className).toBe("tag-search-box");
    const list = document.getElementById(box.getAttribute("list") ?? "");
    expect(
      [...(list?.querySelectorAll("option") ?? [])].map((option) => option.getAttribute("value")),
    ).toEqual(["grating", "Ring Bus", "taper"]);
    expect(document.querySelectorAll("form button")).toHaveLength(0);
  });

  it("shows every row, newest first, while the box is empty", () => {
    const document = mount();
    expect(shown(document)).toEqual(["run C", "run B", "run A"]);
    expect(noMatch(document)).toBe(false);
  });

  it("narrows on every keystroke to the rows carrying a tag that contains the text, ignoring case", () => {
    const document = mount();
    const box = boxOf(document);
    type(box, "r");
    expect(shown(document)).toEqual(["run C", "run B"]);
    type(box, "RI");
    expect(shown(document)).toEqual(["run C"]);
    expect(dom.window.location.search).toBe("?tag=RI");
  });

  it("says 검색 결과 없음 when nothing matches, and shows every row again once the box is cleared", () => {
    const document = mount();
    const box = boxOf(document);
    type(box, "waveguide");
    expect(shown(document)).toEqual([]);
    expect(noMatch(document)).toBe(true);
    type(box, "");
    expect(shown(document)).toEqual(["run C", "run B", "run A"]);
    expect(noMatch(document)).toBe(false);
    expect(dom.window.location.search).toBe("");
  });

  it("narrows on Korean text as it is typed", () => {
    const document = mount(
      filterOf([
        row(2, "run B", ["링 공진기"]),
        row(1, "run A", ["격자"]),
      ]),
    );
    type(boxOf(document), "링");
    expect(shown(document)).toEqual(["run B"]);
    expect(boxOf(document).value).toBe("링");
  });

  it("filters on its first paint when the address already holds ?tag=", () => {
    search.query = "tag=taper";
    const html = renderToStaticMarkup(filterOf());
    const document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
    expect(boxOf(document).value).toBe("taper");
    expect(shown(document)).toEqual(["run B"]);
  });

  it("searches for a pill's tag in place when the pill is pressed", () => {
    const document = mount(
      filterOf([
        { ...row(3, "run C", ["Ring Bus"]), body: <ChipTagLink tag="Ring Bus" /> },
        { ...row(2, "run B", ["taper"]), body: <ChipTagLink tag="taper" /> },
      ]),
    );
    const pill = document.querySelector<HTMLAnchorElement>(
      'a.layer-chip[href="/chips?tag=taper"]',
    );
    if (pill === null) throw new Error("no taper pill");
    act(() => pill.click());
    expect(boxOf(document).value).toBe("taper");
    expect(
      [...document.querySelectorAll(".record-list a.layer-chip")].map((link) =>
        link.getAttribute("href"),
      ),
    ).toEqual(["/chips?tag=taper"]);
    expect(dom.window.location.search).toBe("?tag=taper");
  });
});

function sortButtons(document: Document): readonly HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>(".chip-list-head > button")];
}

function sortButton(document: Document, label: string): HTMLButtonElement {
  const found = sortButtons(document).find((button) => button.textContent?.startsWith(label));
  if (found === undefined) throw new Error(`no ${label} button`);
  return found;
}

const SORTABLE: readonly FlowRow[] = [
  row(4, "링 공진기", ["ring"], "2026-03-05 09:00:00"),
  row(3, "run 10", ["ring"], "2026-03-04 09:00:00"),
  row(2, "run 2", [], "2026-03-09 09:00:00"),
  row(1, "Alpha", ["ring"], "2026-03-01 09:00:00"),
];

describe("the flow list's sort buttons", () => {
  it("sit after the search box as 만든 날짜순 ▼, 수정 날짜순 ▼ and 이름순 ▲, the first pressed", () => {
    const document = mount();
    expect(sortButtons(document).map((button) => button.textContent)).toEqual([
      "만든 날짜순 ▼",
      "수정 날짜순 ▼",
      "이름순 ▲",
    ]);
    expect(sortButtons(document).map((button) => button.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(sortButtons(document).map((button) => button.getAttribute("aria-label"))).toEqual([
      "만든 날짜순 · 내림차순",
      "수정 날짜순 · 내림차순",
      "이름순 · 오름차순",
    ]);
    expect(sortButtons(document).every((button) => button.type === "button")).toBe(true);
  });

  it("orders by name on the first press of 이름순 and reverses on the second", () => {
    const document = mount(filterOf(SORTABLE));
    expect(shown(document)).toEqual(["링 공진기", "run 10", "run 2", "Alpha"]);

    act(() => sortButton(document, "이름순").click());
    expect(shown(document)).toEqual(["링 공진기", "Alpha", "run 2", "run 10"]);
    expect(sortButton(document, "이름순").getAttribute("aria-pressed")).toBe("true");
    expect(sortButton(document, "만든 날짜순").getAttribute("aria-pressed")).toBe("false");
    expect(dom.window.location.search).toBe("?sort=name-asc");

    act(() => sortButton(document, "이름순").click());
    expect(shown(document)).toEqual(["run 10", "run 2", "Alpha", "링 공진기"]);
    expect(sortButton(document, "이름순").textContent).toBe("이름순 ▼");
    expect(sortButton(document, "이름순").getAttribute("aria-label")).toBe("이름순 · 내림차순");
    expect(dom.window.location.search).toBe("?sort=name-desc");
  });

  it("puts the most recently modified first under 수정 날짜순", () => {
    const document = mount(filterOf(SORTABLE));
    act(() => sortButton(document, "수정 날짜순").click());
    expect(shown(document)).toEqual(["run 2", "링 공진기", "run 10", "Alpha"]);
  });

  it("drops ?sort= once the order is back to the default", () => {
    const document = mount(filterOf(SORTABLE));
    act(() => sortButton(document, "만든 날짜순").click());
    expect(shown(document)).toEqual(["Alpha", "run 2", "run 10", "링 공진기"]);
    expect(dom.window.location.search).toBe("?sort=created-asc");
    act(() => sortButton(document, "만든 날짜순").click());
    expect(dom.window.location.search).toBe("");
  });

  it("sorts what the tag search left, and keeps both in the address", () => {
    const document = mount(filterOf(SORTABLE));
    type(boxOf(document), "ring");
    act(() => sortButton(document, "이름순").click());
    expect(shown(document)).toEqual(["링 공진기", "Alpha", "run 10"]);
    expect(new URLSearchParams(dom.window.location.search).get("tag")).toBe("ring");
    expect(new URLSearchParams(dom.window.location.search).get("sort")).toBe("name-asc");
  });

  it("paints sorted and filtered on its first paint when the address holds ?sort= and ?tag=", () => {
    search.query = "sort=name-desc&tag=ring";
    const html = renderToStaticMarkup(filterOf(SORTABLE));
    const document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
    expect(shown(document)).toEqual(["run 10", "Alpha", "링 공진기"]);
    expect(sortButton(document, "이름순").getAttribute("aria-pressed")).toBe("true");
  });

  it("falls back to the newest first on a ?sort= it does not know", () => {
    search.query = "sort=size-up";
    const html = renderToStaticMarkup(filterOf(SORTABLE));
    const document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
    expect(shown(document)).toEqual(["링 공진기", "run 10", "run 2", "Alpha"]);
    expect(sortButton(document, "만든 날짜순").getAttribute("aria-pressed")).toBe("true");
  });

  it("labels the buttons in English", () => {
    const document = mount(<ChipTagFilter rows={ROWS} tags={[]} lang="en" />);
    expect(sortButtons(document).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Created · descending",
      "Modified · descending",
      "Name · ascending",
    ]);
  });
});
