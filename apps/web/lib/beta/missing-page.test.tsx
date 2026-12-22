import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import NotFound from "@/app/(beta)/not-found";
import { getServerLang } from "@/lib/i18n-server";

vi.mock("@/lib/i18n-server", () => ({ getServerLang: vi.fn() }));

it.each(["ko", "en"] as const)("offers a way home in %s on a missing page", async (lang) => {
  vi.mocked(getServerLang).mockResolvedValue(lang);
  const html = renderToStaticMarkup(await NotFound());
  expect(html).toContain(lang === "ko" ? "찾는 페이지가 없습니다" : "Page not found");
  expect(html).toContain('href="/"');
  expect(html).toContain(lang === "ko" ? "홈으로" : "Back home");
});
