import { JSDOM } from "jsdom";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import NewChipForm from "@/app/(beta)/chips/NewChipForm";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("./client", () => ({ postBeta: async () => ({ ok: true, data: { chip: { id: 42 } } }) }));

it("moves focus both ways, waits for explicit choices and opens the created flow", async () => {
  const view = new JSDOM("<!doctype html><body></body>").window;
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // React checks for input event support when the client module loads.
  const { createRoot } = await import("react-dom/client");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const add = () => host.querySelector<HTMLButtonElement>(".list-head button")!;
  try {
    await act(async () => root.render(
      <LanguageProvider initialLang="ko">
        <NewChipForm layouts={[]} substrates={[{ id: 1, label: "Si", labelEn: "Si" }]} />
      </LanguageProvider>,
    ));
    await act(async () => add().click());
    const name = host.querySelector<HTMLInputElement>('[name="name"]')!;
    expect(document.activeElement).toBe(name);
    expect(host.querySelector(".notice-warn, input:checked")).toBeNull();
    expect(host.querySelector(".mode-ask")?.textContent).toContain("둘 중 하나를 고르세요");
    expect(host.querySelector<HTMLButtonElement>('[type="submit"]')?.disabled).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>(".record-actions button:last-child")!.click());
    expect(document.activeElement).toBe(add());
    await act(async () => add().click());
    await act(async () => host.querySelector<HTMLInputElement>('input[type="radio"]')!.click());
    const substrate = host.querySelector<HTMLSelectElement>('[name="substrate"]')!;
    expect(substrate.value).toBe("");
    await act(async () => {
      substrate.value = "1";
      substrate.dispatchEvent(new view.Event("change", { bubbles: true }));
    });
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(refresh).toHaveBeenCalledBefore(push);
    expect(push).toHaveBeenCalledWith("/chips/42");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
