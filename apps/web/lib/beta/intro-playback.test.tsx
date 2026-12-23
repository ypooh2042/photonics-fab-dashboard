import { JSDOM } from "jsdom";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Intro, { IntroHelp, IntroLink, IntroPreview } from "@/app/(beta)/intro/Intro";
import { dictionary } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageContext";
import { claimIntro, markIntroSeen } from "./intro-seen";

let dom: JSDOM;
let root: Root;
let intersect: (visible: boolean) => void;
const starts: { video: HTMLMediaElement; muted: boolean }[] = [];
const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const preview = () => get<HTMLVideoElement>(".intro-preview video");
const dialog = () => get<HTMLDialogElement>("dialog");
const movie = () => get<HTMLVideoElement>("dialog video");
const launch = () => get<HTMLButtonElement>(".intro-caption [aria-haspopup]");
const pause = () => get<HTMLButtonElement>(".intro-caption button:first-child");
const click = async (element: HTMLElement) => act(async () => element.click());
const fire = async (element: HTMLElement, type: string) => act(async () => {
  element.dispatchEvent(new window.Event(type));
});

beforeEach(async () => {
  dom = new JSDOM("<!doctype html><body></body>", { url: "https://lab.example", pretendToBeVisual: true });
  const view = dom.window;
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  view.IntersectionObserver = class {
    constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = visible => notify([{ isIntersecting: visible }]);
    }
    observe() {}
    disconnect() { intersect = () => {}; }
  };
  vi.stubGlobal("IntersectionObserver", view.IntersectionObserver);
  const media = view.HTMLMediaElement.prototype;
  media.play = async function () {
    starts.push({ video: this, muted: this.muted });
    this.dispatchEvent(new view.Event("play"));
    this.dispatchEvent(new view.Event("playing"));
  };
  media.pause = vi.fn();
  media.load = vi.fn();
  view.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
    this.querySelector("button")?.focus();
  };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  starts.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function render({ width = 1440, height = 900, touch = false, reduce = false } = {}) {
  Object.defineProperty(dom.window, "matchMedia", { value: (query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reduce :
      width <= 734 || (query.includes("pointer: coarse") && query.includes("max-height") && height <= 500 && touch),
    addEventListener() {},
    removeEventListener() {},
  }) });
  await act(async () => root.render(
    <LanguageProvider initialLang="ko">
      <Intro readerId={7}><IntroHelp /><IntroPreview /><IntroLink /></Intro>
    </LanguageProvider>,
  ));
  expect(starts).toHaveLength(0);
  await act(async () => intersect(true));
}

it.each([
  { width: 400 },
  { width: 844, height: 390, touch: true },
  { reduce: true },
])("keeps a poster without fetching for %o", async setting => {
  await render(setting);
  expect(preview().hasAttribute("src")).toBe(false);
  expect(starts).toHaveLength(0);
});

it("respects an earlier viewing on mount", async () => {
  markIntroSeen(7);
  await render();
  expect(preview().hasAttribute("src")).toBe(false);
  expect(starts).toHaveLength(0);
});

it.each(["pause", "end", "open"])("starts muted and remembers %s", async action => {
  await render();
  expect(starts[0].video).toBe(preview());
  expect(starts[0].muted).toBe(true);
  pause().focus();
  if (action === "pause") await click(pause());
  if (action === "end") await fire(preview(), "ended");
  if (action === "open") await click(launch());
  expect(claimIntro(7, false)).toBe(false);
  if (action !== "open") expect(document.activeElement).toBe(launch());
});

it("does not move another control's focus at the end", async () => {
  await render();
  const help = get(".guide-help");
  help.focus();
  await fire(preview(), "ended");
  expect(document.activeElement).toBe(help);
});

it("stops playback and returns focus to the launch button after a picture click", async () => {
  await render({ reduce: true });
  await click(preview());
  const player = movie();
  const stop = vi.spyOn(player, "pause");
  dialog().open = false;
  await fire(dialog(), "close");
  expect(stop).toHaveBeenCalled();
  expect(document.activeElement).toBe(launch());
});

it("ignores a previous close after reopening", async () => {
  await render({ reduce: true });
  await click(launch());
  dialog().open = false;
  await click(launch());
  await fire(dialog(), "close");
  expect(movie()).not.toBeNull();
});

it("blocks a held Enter in the dialog and at each opener", async () => {
  await render({ reduce: true });
  await click(launch());
  for (const target of [get(".guide-help"), launch(), get(".intro-link"), get("dialog button")]) {
    const key = new window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, repeat: true, key: "Enter" });
    target.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
  }
});

it.each(["error", "stall"])("abandons a failed preview without marking it seen on %s", async kind => {
  vi.useFakeTimers();
  await render();
  if (kind === "error") await fire(preview(), "error");
  else await act(async () => { vi.advanceTimersByTime(15000); });
  expect(preview().hasAttribute("src")).toBe(false);
  await act(async () => { intersect(false); intersect(true); });
  expect(starts).toHaveLength(1);
  expect(claimIntro(7, false)).toBe(true);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("reports a failed movie and reloads it on Play", async () => {
  await render({ reduce: true });
  await click(launch());
  await fire(movie(), "error");
  expect(get('[role="alert"]')).not.toBeNull();
  const load = vi.spyOn(movie(), "load");
  await click(get(".intro-controls button"));
  expect(load).toHaveBeenCalled();
  expect(starts).toHaveLength(2);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("keeps the help dialog open on a second click and still dismisses on a separate outside click", async () => {
  await render({ reduce: true });
  const close = vi.fn();
  dialog().close = close;
  const send = (element: HTMLElement, x: number, detail: number) =>
    act(async () => {
      element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, detail, clientX: x }));
    });
  await send(get(".guide-help"), 10, 1);
  await send(dialog(), 10, 1);
  await send(dialog(), 10, 2);
  expect(close).not.toHaveBeenCalled();
  await send(dialog(), 400, 1);
  expect(close).toHaveBeenCalledTimes(1);
});

it("allows a tablet to start", async () => {
  await render({ width: 1024, height: 768, touch: true });
  expect(starts).toHaveLength(1);
});

it("does not treat a low mouse window as a phone", async () => {
  await render({ width: 844, height: 390 });
  expect(starts).toHaveLength(1);
});

const elapse = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

it.each(["preview", "dialog"])("keeps a slow %s alive while data arrives, then detects a stall", async where => {
  vi.useFakeTimers();
  await render({ reduce: where === "dialog" });
  if (where === "dialog") await click(launch());
  const video = where === "dialog" ? movie() : preview();
  const failed = () => where === "dialog"
    ? !!document.querySelector('[role="alert"]')
    : !video.hasAttribute("src");
  // Before the first frame and after seeking, playback can stand still
  // through several downloads. Only the last ten seconds are silent.
  for (const position of [0, 60]) {
    video.currentTime = position;
    await fire(video, "timeupdate");
    for (let i = 0; i < 3; i++) {
      await elapse(6000);
      expect(failed()).toBe(false);
      await fire(video, "progress");
    }
  }
  await elapse(9999);
  expect(failed()).toBe(false);
  await elapse(1);
  expect(failed()).toBe(true);
});

it("does not time out a paused movie even if more data arrives", async () => {
  vi.useFakeTimers();
  await render({ reduce: true });
  await click(launch());
  await fire(movie(), "pause");
  await fire(movie(), "progress");
  await elapse(15000);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("clears the failure when playback resumes outside the dialog controls", async () => {
  await render({ reduce: true });
  await click(launch());
  await fire(movie(), "error");
  expect(get('[role="alert"]')).not.toBeNull();
  await act(async () => movie().play());
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(get(".intro-controls button").textContent).toBe(dictionary.betaIntroPause.ko);
});

it.each(["pause", "help"])("preserves keyboard focus on preview failure from %s", async from => {
  await render();
  const help = get(".guide-help");
  (from === "pause" ? pause() : help).focus();
  await fire(preview(), "error");
  expect(document.activeElement).toBe(from === "pause" ? launch() : help);
  expect(claimIntro(7, false)).toBe(true);
});
