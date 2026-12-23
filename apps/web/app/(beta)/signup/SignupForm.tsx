"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";
import PasswordField from "../PasswordField";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { actionClass } from "@/lib/beta/action-weight";
import { fieldMarkup } from "@/lib/beta/field-markup";

export default function SignupForm({ children }: React.PropsWithChildren) {
  const { t, lang } = useLanguage();
  // Someone filling the form in English is writing their name, not a second
  // version of it, so there is only one box and it becomes display_name. The
  // English reading then falls back to it and they appear the same everywhere.
  const asksForEnglishName = lang === "ko";
  /* All four boxes through the one function, including the two that say
     nothing. Two of these labels used to spell `className="field"` by hand
     beside two that asked for a name and a description, which is the pair D310
     closed: the next box added to this form copies whichever neighbour it
     lands next to.

     AND ALL FOUR NOW STATE A WIDTH, WHICH IS D331 AND IS A VISUAL CHANGE. They
     held `width: null`, which said nothing about this form and only that
     `"field"` was what the hand-written line had been, so each box took the
     420px `.form-stack` gives its grid and all four right edges fell at the
     same place whatever went in them. Measured with `drive fields` at 1440
     before: 420px of box each, holding 135px, 167px, 255px and 151px, for
     1270px of slack across the six boxes on the form.

     Three of them are `name`, which field-width.ts measures against these very
     values. 이메일 is the one box on the surface that lands between two
     clusters, at 255px against the 230px `name` leaves, so it takes `prose` and
     that member's own entry holds the figure and says why inside this shell it
     still draws at the column. */
  const boxId = useId();
  const displayNameBox = fieldMarkup({
    base: `${boxId}-displayName`,
    caption: t("betaFieldDisplayName"),
    width: "name",
    drawn: {},
  });
  const displayNameEnBox = fieldMarkup({
    base: `${boxId}-displayNameEn`,
    caption: t("betaFieldDisplayNameEn"),
    width: "name",
    drawn: {},
  });
  const emailBox = fieldMarkup({
    base: `${boxId}-email`,
    caption: t("betaFieldEmail"),
    width: "prose",
    drawn: { hint: true },
  });
  const usernameBox = fieldMarkup({
    base: `${boxId}-username`,
    caption: t("betaFieldUsername"),
    width: "name",
    drawn: { hint: true },
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    setShowPassword(false);
    setShowPasswordConfirm(false);

    const result = await postBeta<{ status: string }>("/api/beta/account/signup", {
      displayName: String(form.get("displayName") ?? ""),
      displayNameEn: asksForEnglishName ? String(form.get("displayNameEn") ?? "") : "",
      username: String(form.get("username") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      passwordConfirm: String(form.get("passwordConfirm") ?? ""),
    });

    setBusy(false);
    if (result.ok) setDone(true);
    else setFailure(result.failure);
  }

  if (done) {
    return (
      <>
        <div className="form-stack">
          <p className="notice">{t("betaSignupDone")}</p>
          <Link className="text-link" href="/signin">
            {t("betaSignupToLogin")}
          </Link>
        </div>
        {children}
      </>
    );
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label className={displayNameBox.className}>
        <span>{t("betaFieldDisplayName")}</span>
        <input
          name="displayName"
          autoComplete="name"
          required
          maxLength={64}
          {...displayNameBox.control}
        />
      </label>
      {asksForEnglishName ? (
        <label className={displayNameEnBox.className}>
          <span>{t("betaFieldDisplayNameEn")}</span>
          <input
            name="displayNameEn"
            autoComplete="off"
            maxLength={64}
            {...displayNameEnBox.control}
          />
        </label>
      ) : null}
      <label className={emailBox.className}>
        <span>{t("betaFieldEmail")}</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          {...emailBox.control}
        />
        <small id={emailBox.id.hint}>{t("betaFieldEmailHint")}</small>
      </label>
      <label className={usernameBox.className}>
        <span>{t("betaFieldUsername")}</span>
        <input
          name="username"
          autoComplete="username"
          required
          maxLength={32}
          {...usernameBox.control}
        />
        <small id={usernameBox.id.hint}>{t("betaFieldUsernameHint")}</small>
      </label>
      <PasswordField
        name="password"
        label="betaFieldPassword"
        hint="betaFieldPasswordHint"
        autoComplete="new-password"
        revealed={showPassword}
        onToggle={() => setShowPassword(!showPassword)}
      />
      <PasswordField
        name="passwordConfirm"
        label="betaFieldPasswordConfirm"
        hint="betaFieldPasswordMatchHint"
        autoComplete="new-password"
        revealed={showPasswordConfirm}
        onToggle={() => setShowPasswordConfirm(!showPasswordConfirm)}
      />
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      <button className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })} type="submit" disabled={busy}>
        {busy ? t("betaWorking") : t("betaSignupSubmit")}
      </button>
      <Link className="text-link" href="/signin">
        {t("betaSignupToLogin")}
      </Link>
    </form>
  );
}
