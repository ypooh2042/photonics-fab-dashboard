"use client";

import { actionClass } from "@/lib/beta/action-weight";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";

export default function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const router = useRouter();

  function toggle() {
    const next = lang === "ko" ? "en" : "ko";
    setLang(next);
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
      title={lang === "ko" ? "Switch to English" : "한국어로 전환"}
    >
      {t("languageToggleLabel")}
    </button>
  );
}
