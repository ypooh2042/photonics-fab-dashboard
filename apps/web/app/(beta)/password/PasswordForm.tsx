"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import PasswordField from "../PasswordField";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { actionClass } from "@/lib/beta/action-weight";

export default function PasswordForm() {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showNewConfirm, setShowNewConfirm] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    setShowCurrent(false);
    setShowNew(false);
    setShowNewConfirm(false);

    const result = await postBeta<{ next: string }>("/api/beta/account/password", {
      currentPassword: String(form.get("currentPassword") ?? ""),
      newPassword: String(form.get("newPassword") ?? ""),
      newPasswordConfirm: String(form.get("newPasswordConfirm") ?? ""),
    });

    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    router.replace(result.data.next);
    router.refresh();
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <PasswordField
        name="currentPassword"
        label="betaFieldCurrentPassword"
        autoComplete="current-password"
        revealed={showCurrent}
        onToggle={() => setShowCurrent(!showCurrent)}
      />
      <PasswordField
        name="newPassword"
        label="betaFieldNewPassword"
        hint="betaFieldPasswordHint"
        autoComplete="new-password"
        revealed={showNew}
        onToggle={() => setShowNew(!showNew)}
      />
      <PasswordField
        name="newPasswordConfirm"
        label="betaFieldNewPasswordConfirm"
        hint="betaFieldPasswordMatchHint"
        autoComplete="new-password"
        revealed={showNewConfirm}
        onToggle={() => setShowNewConfirm(!showNewConfirm)}
      />
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      <button className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })} type="submit" disabled={busy}>
        {busy ? t("betaWorking") : t("betaPasswordSubmit")}
      </button>
    </form>
  );
}
