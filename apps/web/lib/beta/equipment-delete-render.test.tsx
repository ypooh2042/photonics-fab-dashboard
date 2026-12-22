import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import EquipmentControls from "@/app/(beta)/equipment/[id]/EquipmentControls";
import { EMPTY_EQUIPMENT_FORM } from "@/app/(beta)/equipment/equipment-form-values";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => vi.unstubAllGlobals());

it("leaves no way back to a deleted machine's page", async () => {
  const view = new JSDOM("<!doctype html><body><div id=root></div></body>").window;
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ equipment: { id: 9 } }))));
  const root = createRoot(view.document.getElementById("root")!);
  await act(async () => root.render(
    <LanguageProvider initialLang="ko">
      <EquipmentControls
        id={9}
        subject="Etcher A"
        initial={EMPTY_EQUIPMENT_FORM}
        groups={[]}
        listHref="/equipment?group=etch"
      />
    </LanguageProvider>,
  ));
  const press = (name: string) => act(async () => view.document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!.click());
  await press("Etcher A · 삭제");
  await press("Etcher A · 삭제 확인");

  expect(router.push).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith("/equipment?group=etch");
  // The cached copies of the pages behind this one still hold the machine.
  expect(router.refresh).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});
