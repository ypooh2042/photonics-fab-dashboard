"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";
import PasswordField from "../PasswordField";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { actionClass } from "@/lib/beta/action-weight";
import { fieldMarkup } from "@/lib/beta/field-markup";

export default function LoginForm({ next }: { next: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const boxId = useId();
  /* Through the one call although this box says nothing under itself, which is
     the whole of what D310 closed. A label that spells `field` by hand is a
     label the sweep cannot see, so the day somebody puts a sentence in here it
     folds into the box's own name and no gate looks. `field-markup.test.ts`
     forbids the hand-written class for that reason.

     `name`, AND IT WAS `null`, WHICH IS D331. A login id is something a person
     called themselves and field-width.ts measures this box's own widest at
     151px. Before this the one typed box on the form took the whole 420px
     column, which `drive fields` reported as 2.6 times its value, on a page
     whose entire job is two boxes. The box below is a password and PasswordField
     decides its own. */
  const usernameBox = fieldMarkup({
    base: boxId,
    caption: t("betaFieldUsername"),
    width: "name",
    drawn: {},
  });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    setShowPassword(false);

    const result = await postBeta<{ next: string }>("/api/beta/account/login", {
      username: String(form.get("username") ?? ""),
      password: String(form.get("password") ?? ""),
    });

    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    router.replace(next || result.data.next);
    router.refresh();
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label className={usernameBox.className}>
        <span>{t("betaFieldUsername")}</span>
        <input
          name="username"
          autoComplete="username"
          required
          maxLength={64}
          {...usernameBox.control}
        />
      </label>
      <PasswordField
        name="password"
        label="betaFieldPassword"
        autoComplete="current-password"
        revealed={showPassword}
        onToggle={() => setShowPassword(!showPassword)}
      />
      {failure ? (
        <p className="notice notice-error">
          {t(failure.key)}
          {failure.note ? ` ${failure.note}` : ""}
        </p>
      ) : null}
      <button className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })} type="submit" disabled={busy}>
        {busy ? t("betaWorking") : t("betaLoginSubmit")}
      </button>
      <Link className="text-link" href="/signup">
        {t("betaLoginToSignup")}
      </Link>
    </form>
  );
}
