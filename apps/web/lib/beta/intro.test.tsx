import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import Home from "@/app/(beta)/page";
import Signin from "@/app/(beta)/signin/page";
import Signup from "@/app/(beta)/signup/page";
import { claimIntro, markIntroSeen } from "./intro-seen";

const files = vi.hoisted(() => new Set<string>());
const chips = vi.hoisted(() => [] as object[]);
vi.mock("node:fs", async (original) => ({
  ...await original<typeof import("node:fs")>(),
  accessSync: () => {},
  statSync: (path: string) => files.has(path.split("/").pop()!) ? { isFile: () => true } : undefined,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: () => "ko" }));
vi.mock("./session", () => ({
  requireActive: () => ({ userId: 7, displayName: "Sample" }),
  resolveSession: () => ({ kind: "none" }),
}));
vi.mock("./layouts", () => ({ listLayouts: () => [] }));
vi.mock("./flows", () => ({ listChips: () => chips }));
// Expose the slot that the form mounts only on a successful response.
vi.mock("@/app/(beta)/signup/SignupForm", () => ({ default: ({ children }: React.PropsWithChildren) => children }));

afterEach(() => {
  files.clear();
  chips.length = 0;
  vi.unstubAllGlobals();
});

async function pages() {
  const views = [await Home(), await Signin({ searchParams: Promise.resolve({}) }), await Signup()];
  return views.map(view => renderToStaticMarkup(<LanguageProvider initialLang="ko">{view}</LanguageProvider>));
}

it.each([[], ["intro.jpg"], ["intro.mp4"]].map(present => ({ present })))("keeps all three original pages with $present", async ({ present }) => {
  present.forEach(file => files.add(file));
  const html = await pages();
  expect(html[0]).toContain('class="text-link" href="/chips"');
  for (const page of html) expect(page).not.toMatch(/<video|소개 영상|guide-help|intro\.jpg/);
});

it("offers help everywhere but only previews before a first flow and after signup", async () => {
  files.add("intro.jpg").add("intro.mp4");
  const [home, login, done] = await pages();
  expect(home).toContain("guide-help");
  expect(home).toContain("<video");
  expect(login).toContain("소개 영상 보기");
  expect(login).not.toContain("<video");
  expect(done).toContain("<video");
  chips.push({ id: 1, name: "Sample", steps: [], completedAt: null, layoutId: null });
  const [existing] = await pages();
  expect(existing).toContain("guide-help");
  expect(existing).not.toContain("<video");
});

it("remembers a stop for this reader only and declines motion or storage restrictions", () => {
  const { window } = new JSDOM("", { url: "https://lab.example" });
  vi.stubGlobal("window", window);
  expect(claimIntro(7, true)).toBe(false);
  expect(claimIntro(7, false)).toBe(true);
  markIntroSeen(7);
  expect(claimIntro(7, false)).toBe(false);
  expect(claimIntro(8, false)).toBe(true);
  window.Storage.prototype.setItem = () => {};
  expect(claimIntro(8, false)).toBe(false);
  expect(claimIntro(undefined, false)).toBe(false);
  window.close();
});

it("keeps the site available and logs one failure when stat throws", async () => {
  const stat = vi.spyOn(await import("node:fs"), "statSync").mockImplementation(() => {
    throw new Error("unreadable intro");
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const html = await pages();
    for (const page of html) expect(page).not.toMatch(/<video|소개 영상|guide-help/);
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    stat.mockRestore();
    log.mockRestore();
  }
});
