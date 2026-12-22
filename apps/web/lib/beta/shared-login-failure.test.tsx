import { JSDOM } from "jsdom";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { translate, type DictKey } from "@/lib/i18n";
import LoginForm from "@/app/(public)/login/LoginForm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let view: JSDOM["window"];
let root: Root;

beforeEach(async () => {
  view = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://site.example/login" }).window;
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // React checks for input event support when the client module loads.
  const { createRoot } = await import("react-dom/client");
  root = createRoot(view.document.getElementById("root")!);
  await act(async () => root.render(<LanguageProvider initialLang="ko"><LoginForm /></LanguageProvider>));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

/** Types a password, sends it, and reads what the form says once the answer is in. */
async function send(answer: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(answer));
  const box = view.document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")!.set!.call(box, "typed");
    box.dispatchEvent(new view.Event("input", { bubbles: true }));
  });
  await act(async () => {
    view.document.querySelector("form")!.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true }));
  });
  const button = view.document.querySelector<HTMLButtonElement>("button[type=submit]")!;
  return {
    says: view.document.querySelector("[role=alert]")?.textContent,
    button: button.textContent,
    disabled: button.disabled,
  };
}

const ready = { button: translate("loginContinue", "ko"), disabled: false };

it("says the connection failed, and offers the button again, when the request never lands", async () => {
  const seen = await send(() => Promise.reject(new TypeError("Failed to fetch")));
  expect(seen).toEqual({ ...ready, says: translate("loginUnreachable", "ko") });
});

it.each<[number, DictKey]>([
  [401, "loginError"],
  [502, "loginUnreachable"],
  [503, "loginUnreachable"],
  [504, "loginUnreachable"],
  [500, "betaErrInternal"],
])("answers %i with %s", async (status, key) => {
  const seen = await send(async () => new Response("", { status }));
  expect(seen).toEqual({ ...ready, says: translate(key, "ko") });
});
