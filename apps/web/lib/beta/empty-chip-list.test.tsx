import { JSDOM } from "jsdom";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import NewChipForm from "@/app/(beta)/chips/NewChipForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

it("only suggests creating the first flow while the empty form is closed", async () => {
  const view = new JSDOM("<!doctype html><body></body>").window;
  view.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  view.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new view.Event("close"));
  };
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // React checks for input event support when the client module loads.
  const { createRoot } = await import("react-dom/client");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    await act(async () => root.render(
      <LanguageProvider initialLang="ko">
        <NewChipForm empty layouts={[]} substrates={[]} />
      </LanguageProvider>,
    ));
    expect(host.querySelector(".notice")?.textContent).toContain("첫 공정 플로우");
    await act(async () => host.querySelector("button")!.click());
    expect(host.querySelector(".notice")).toBeNull();
    expect(host.querySelector("dialog[open] form")).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
