import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CatalogSection from "@/app/(beta)/admin/catalog/CatalogSection";
import { LanguageProvider } from "@/components/LanguageContext";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

it.each(["substrate", "etch_chemistry", "unit"] as const)("pairs the %s heading with add and its empty state", (catalogKey) => {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">
      <CatalogSection catalogKey={catalogKey} options={[]} resists={[]} masks={[]} offered={{}} named={[]} />
    </LanguageProvider>,
  );
  const doc = new JSDOM(html).window.document;
  const heading = doc.querySelector("h2")!;
  expect(heading.nextElementSibling?.getAttribute("aria-label")).toBe(`${heading.textContent} · 추가`);
  expect(heading.parentElement?.querySelector(".meta")?.textContent).toBe("비어 있음");
  expect(doc.querySelector(".record-list")).toBeNull();
});
