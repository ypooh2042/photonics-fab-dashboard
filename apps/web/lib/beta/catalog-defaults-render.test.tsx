import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CatalogSection from "@/app/(beta)/admin/catalog/CatalogSection";
import { LanguageProvider } from "@/components/LanguageContext";
import type { ManagedOption } from "./step-catalog";
import { catalogOptionIdSchema } from "./step-registry";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

it("explains the fallback for each unspecified resist setting", () => {
  const option: ManagedOption = {
    id: catalogOptionIdSchema.parse(1), catalogKey: "resist", label: "R", labelEn: null,
    details: {}, pairedResistIds: [], spinCurve: null, imageFileId: null, retiredAt: null, createdAt: "", version: "v1",
  };
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">
      <CatalogSection catalogKey="resist" options={[option]} resists={[option]} masks={[]} offered={{}} named={[]} />
    </LanguageProvider>,
  );
  const facts = new JSDOM(html).window.document.querySelector(".record-nested .record-facts")?.textContent;
  expect(facts).toContain("분류 미지정(레지스트로 취급)");
  expect(facts).toContain("노광 미지정(전자빔·포토 모두 표시)");
  expect(facts).toContain("하드 베이크 미지정(식각 시 기본값 없음)");
  expect(facts).toContain("스핀 커브 없음");
});
