"use client";

import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";

export default function BetaLanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const router = useRouter();

  function toggle() {
    setLang(lang === "ko" ? "en" : "ko");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="button-dark-utility"
      title={t("betaLanguageSwitch")}
    >
      {t("languageToggleLabel")}
    </button>
  );
}
