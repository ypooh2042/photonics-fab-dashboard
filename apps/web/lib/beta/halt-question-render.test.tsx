import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import TimetableCard from "@/app/(beta)/slots/timetables/TimetableCard";
import { addDaysToLabDate, labToday } from "./lab-time";
import { weekdayName } from "./slot-calendar";
import type { StandingSlot } from "./slot-timetable-commands";
import { DEFAULT_SLOT_TIMETABLE_SCHEDULES, resolvedTimetable } from "./slot-timetables";

/** The press that stops a run: what it asks first, what it sends, and whose figure it reports. */

// Before react-dom loads, for the reason booking-unsaved-render.test.tsx gives.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  Object.assign(globalThis, { window, self: window, document: window.document, HTMLElement: window.HTMLElement });
});
const { createRoot } = await import("react-dom/client");

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const RUN = "e-beam 노광";
const day = (ahead: number) => addDaysToLabDate(labToday(), ahead);
const EMPTY: StandingSlot = { slotId: 1, onDate: day(4), bookings: 0 };
const EMPTY_LATER: StandingSlot = { slotId: 3, onDate: day(32), bookings: 0 };
const RESERVED: StandingSlot = { slotId: 2, onDate: day(18), bookings: 2 };

let root: Root;
let host: HTMLElement;
let posts: unknown[];
let closed: number;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  posts = [];
  closed = 0;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    posts.push(body);
    return new Response(JSON.stringify({ ...body, closed }), { status: 200 });
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(open: readonly StandingSlot[], halted = false) {
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <TimetableCard
          timetable={resolvedTimetable("ebeam_window", DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window)}
          placed={[]}
          halted={halted}
          open={open}
          today={labToday()}
        />
      </LanguageProvider>,
    ),
  );
}
const control = (name: string) =>
  [...host.querySelectorAll("button")].find((one) => one.getAttribute("aria-label") === `${RUN} · ${name}`);
const press = (name: string) => act(async () => control(name)!.click());
const says = () => host.textContent!.replaceAll("\u00a0", " ");

describe("the press that stops a run", () => {
  it("names the dates it would close and counts the reserved ones before sending anything", async () => {
    show([EMPTY, RESERVED, EMPTY_LATER]);
    await press("정기 배치 중단");

    expect(posts).toEqual([]);
    expect(says()).toContain("닫힐 슬롯 2개");
    expect(says()).toContain("예약이 있어 남는 슬롯 1개");
    const times = [...host.querySelectorAll(".escape-scope time")];
    expect(times.map((el) => el.textContent)).toEqual(
      [EMPTY, EMPTY_LATER].map(({ onDate }) => `${onDate} (${weekdayName(onDate, "ko")})`),
    );
    expect(host.querySelector('[role="status"] time')).not.toBeNull();
    expect(says()).toContain("닫은 슬롯은 정기 배치를 다시 시작해도 열리지 않습니다");
    expect(control("정기 배치 중단")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("sends nothing on 취소 or Escape, and gives the switch its focus back", async () => {
    show([EMPTY]);
    for (const leave of [
      () => press("정기 배치 중단"),
      () => press("취소"),
      () =>
        act(async () => {
          control("취소")!.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        }),
    ]) {
      await press("정기 배치 중단");
      expect(says()).toContain("닫힐 슬롯 1개");
      expect(says()).toContain("예약이 있어 남는 슬롯 0개");
      await leave();
      expect(control("중단하고 닫기")).toBeUndefined();
      expect(document.activeElement).toBe(control("정기 배치 중단"));
    }
    expect(posts).toEqual([]);
  });

  it("reports the server's figure and not the list it showed", async () => {
    show([EMPTY, EMPTY_LATER]);
    await press("정기 배치 중단");
    closed = 1;
    await press("중단하고 닫기");
    show([EMPTY], true);

    expect(posts).toEqual([{ timetable: "ebeam_window", placing: false }]);
    expect(says()).toContain("이번에 닫은 정기 슬롯 · 1");
    expect(control("중단하고 닫기")).toBeUndefined();
  });

  it("stops at once when there is nothing to close", async () => {
    show([RESERVED]);
    expect(control("정기 배치 중단")?.hasAttribute("aria-expanded")).toBe(false);
    await press("정기 배치 중단");
    expect(posts).toEqual([{ timetable: "ebeam_window", placing: false }]);
  });

  it("asks nothing in front of a restart, whatever is open", async () => {
    show([EMPTY], true);
    await press("정기 배치 다시 시작");
    expect(posts).toEqual([{ timetable: "ebeam_window", placing: true }]);
  });
});
