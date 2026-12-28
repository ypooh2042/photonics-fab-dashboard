import { act, type ReactElement } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import SlotControls from "@/app/(beta)/slots/SlotControls";
import HeldDeferral from "@/app/(beta)/slots/holdings/[id]/HeldDeferral";
import type { DeferChoice, DeferDestinations, DeferPick } from "./bookings";
import { addDaysToLabDate, labToday } from "./lab-time";

// Before react-dom loads, for the reason booking-unsaved-render.test.tsx gives.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  Object.assign(globalThis, { window, self: window, document: window.document, HTMLElement: window.HTMLElement });
});
const { createRoot } = await import("react-dom/client");
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

/**
 * THE DEFERRAL'S TWO QUESTIONS WHILE THE PAGE UNDER THEM IS READ AGAIN.
 *
 * `router.refresh()` keeps every component and its state and hands it new rows. A
 * cancelled booking's number goes to the next booking, so a row with the same
 * number may be somebody else's work.
 */

const commission = (bookingId: number, commissionId: number) =>
  ({ bookingId, subject: { kind: "commission", commissionId } }) as unknown as DeferPick;
const MINE = commission(9, 90);
const THEIRS = commission(9, 91);
/** The same number under the other kind of subject. */
const THEIR_STEP = { bookingId: 9, subject: { kind: "step", stepId: 90 } } as unknown as DeferPick;
const OTHER = commission(4, 40);

const choice = (pick: DeferPick, title: string) =>
  ({ ...pick, title, requester: { displayName: title, displayNameEn: null }, reservedMinutes: 6 }) as unknown as DeferChoice;

const offering = (minutes: number | "unpriceable", beamCurrentNa = 5) =>
  ({
    inTurn: "machine",
    slots: [
      {
        id: 21,
        slotStepType: "ebeam_litho",
        stepTypeKey: "betaSlotsStepEbeam",
        when: addDaysToLabDate(labToday(), 9),
        owner: null,
        beamCurrentNa,
        census: null,
        openedByHand: true,
        minutesLeft: 120,
        takes: [9, 4].map((bookingId) => ({ bookingId, minutes })),
      },
    ],
  }) as unknown as DeferDestinations;

let host: HTMLElement;
let root: Root;
let posts: { bookings: unknown[]; toSlotId?: number }[];
let refusal: string | null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  refresh.mockClear();
  posts = [];
  refusal = null;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    posts.push(JSON.parse(init.body));
    return refusal === null
      ? new Response(JSON.stringify({ deferral: { movedCount: 1, targetCount: 1 } }), { status: 200 })
      : new Response(JSON.stringify({ error: { code: refusal } }), { status: 409 });
  });
  // jsdom draws a <dialog> and opens none.
  Object.assign(window.HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new window.Event("close"));
    },
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** One page read, drawn over the last. */
const draw = (page: ReactElement) =>
  act(async () => root.render(<LanguageProvider initialLang="ko">{page}</LanguageProvider>));
const says = () => host.textContent!.replaceAll("\u00a0", " ");
const button = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name);
const press = (name: string) => act(async () => button(name)!.click());
const pickSlot = (value: string) =>
  act(async () => {
    const select = host.querySelector("select")!;
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });

describe("the slot's popup", () => {
  const page = (choices: readonly DeferChoice[], destinations = offering(15)) => (
    <SlotControls
      slotId={3}
      subject="칸"
      initial={{} as never}
      owners={[]}
      canEdit={false}
      canClose={false}
      canDefer
      deferChoices={choices}
      deferDestinations={destinations}
    />
  );
  const tick = (bookingId: number) =>
    act(async () => host.querySelector<HTMLInputElement>(`[name="deferPick${bookingId}"]`)!.click());
  const ticked = () =>
    [...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].filter((one) => one.checked).map((one) => one.name);

  it.each([
    ["another commission", THEIRS],
    ["a step of the same number", THEIR_STEP],
  ])("does not leave %s ticked in the place of the one chosen", async (_name, stranger) => {
    await draw(page([choice(MINE, "칩 가")]));
    await press("다음 런으로 미루기");
    await tick(9);
    await pickSlot("21");
    await draw(page([choice(stranger, "칩 나")]));

    expect(says()).toContain("칩 나");
    expect(ticked()).toEqual([]);
    await press("옮기기");
    expect(posts).toEqual([]);
  });

  it("keeps the ones still there and sends them without the newcomer", async () => {
    await draw(page([choice(MINE, "칩 가"), choice(OTHER, "칩 다")]));
    await press("다음 런으로 미루기");
    await act(async () => host.querySelector<HTMLInputElement>('[name="deferPickAll"]')!.click());
    await pickSlot("21");
    await draw(page([choice(OTHER, "칩 다"), choice(THEIRS, "칩 나")]));

    expect(ticked()).toEqual(["deferPick4"]);
    await press("옮기기");
    expect(posts.map((post) => post.bookings)).toEqual([[{ ...OTHER, shownMinutes: 15 }]]);
  });

  it("keeps the tick on the same work read again", async () => {
    await draw(page([choice(MINE, "칩 가")]));
    await press("다음 런으로 미루기");
    await tick(9);
    await pickSlot("21");
    await draw(page([choice(commission(9, 90), "칩 가")]));

    expect(ticked()).toEqual(["deferPickAll", "deferPick9"]);
    await press("옮기기");
    expect(posts).toEqual([
      { type: "defer", slotId: 3, bookings: [{ ...MINE, shownMinutes: 15 }], toSlotId: 21 },
    ]);
  });

  it("sends no minutes while the slots are filled in turn", async () => {
    await draw(page([choice(MINE, "칩 가")]));
    await press("다음 런으로 미루기");
    await tick(9);
    await press("옮기기");
    expect(posts).toEqual([{ type: "defer", slotId: 3, bookings: [MINE] }]);
  });

  it("asks for the slot again when the minutes were not the ones shown, then shows the new ones", async () => {
    await draw(page([choice(MINE, "칩 가")]));
    await press("다음 런으로 미루기");
    await tick(9);
    await pickSlot("21");
    expect(says()).toContain("6 분 → 15 분");
    refusal = "deferral_minutes_changed";
    await press("옮기기");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(says()).toContain("보여 준 것과 달라");
    // Nothing to press until the slot is picked again, so a double press moves nothing.
    expect(button("옮기기")?.getAttribute("aria-disabled")).toBe("true");
    await press("옮기기");
    expect(posts).toHaveLength(1);
    // The e-beam is one machine, so the reason given is not that it is uncertain.
    expect(says()).not.toContain("확실하지 않아");

    refusal = null;
    await draw(page([choice(MINE, "칩 가")], offering(33, 2)));
    expect(ticked()).toContain("deferPick9");
    await pickSlot("21");
    expect(says()).toContain("6 분 → 33 분");
    expect(says()).not.toContain("보여 준 것과 달라");
    await press("옮기기");
    expect(posts[1]).toMatchObject({ bookings: [{ ...MINE, shownMinutes: 33 }], toSlotId: 21 });
  });
});

describe("one commitment's page", () => {
  const page = (booking: DeferPick, slotId = 3, destinations = offering(15)) => (
    <HeldDeferral slotId={slotId} booking={booking} reservedMinutes={6} subject="칸" destinations={destinations} />
  );

  it.each([
    ["another commission", THEIRS, 3],
    ["a step of the same number", THEIR_STEP, 3],
    ["the same commitment in another slot", MINE, 5],
  ])("drops the open question and its slot for %s", async (_name, booking, slotId) => {
    await draw(page(MINE));
    await press("다음 런으로 미루기");
    await pickSlot("21");
    await draw(page(booking, slotId));

    expect(button("옮기기")).toBeUndefined();
    await press("다음 런으로 미루기");
    expect(host.querySelector("select")?.value).toBe("in-turn");
    expect(posts).toEqual([]);
  });

  it("does not open it again when the first commitment comes back", async () => {
    await draw(page(MINE));
    await press("다음 런으로 미루기");
    await draw(page(THEIRS));
    await draw(page(MINE));
    expect(button("옮기기")).toBeUndefined();
  });

  it("keeps the question and the slot for the same commitment read again", async () => {
    await draw(page(MINE));
    await press("다음 런으로 미루기");
    await pickSlot("21");
    await draw(page(commission(9, 90)));

    await press("옮기기");
    expect(posts).toEqual([
      { type: "defer", slotId: 3, bookings: [{ ...MINE, shownMinutes: 15 }], toSlotId: 21 },
    ]);
  });

  it("says the move is done after the page follows it, and not over the next one's work", async () => {
    await draw(page(MINE));
    await press("다음 런으로 미루기");
    await pickSlot("21");
    await press("옮기기");
    await draw(page(MINE, 21));
    expect(says()).toContain("뒤 슬롯으로 옮겼습니다.");
    await draw(page(THEIRS, 21));
    expect(says()).not.toContain("뒤 슬롯으로 옮겼습니다.");
  });

  it("sends what it showed where the time could not be calculated", async () => {
    await draw(page(MINE, 3, offering("unpriceable")));
    await press("다음 런으로 미루기");
    await pickSlot("21");
    await press("옮기기");
    expect(posts[0].bookings).toEqual([{ ...MINE, shownMinutes: "unpriceable" }]);
  });
});
