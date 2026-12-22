import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { translate } from "@/lib/i18n";
import LoginForm from "@/app/(public)/login/LoginForm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

it.each(["ko", "en"] as const)("labels the shared password separately from personal login in %s", (lang) => {
  const html = renderToStaticMarkup(<LanguageProvider initialLang={lang}><LoginForm /></LanguageProvider>);
  const label = lang === "ko" ? "연구실 공용 비밀번호" : "Shared lab password";
  expect(html).toContain(`<span>${label}</span><input type="password"`);
  expect(html).toContain(lang === "ko" ? ">계속</button>" : ">Continue</button>");
  expect(html).toMatch(/autofocus/i);
  expect(translate("betaLoginHeading", lang)).toBe(lang === "ko" ? "개인 계정 로그인" : "Personal account login");
});
