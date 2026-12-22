"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta } from "@/lib/beta/client";

export default function LogoutButton() {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logOut() {
    setBusy(true);
    await postBeta("/api/beta/account/logout", {});
    router.replace("/signin");
    router.refresh();
  }

  return (
    <button
      className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
      type="button"
      onClick={logOut}
      disabled={busy}
    >
      {busy ? t("betaWorking") : t("betaAccountNavLogout")}
    </button>
  );
}
