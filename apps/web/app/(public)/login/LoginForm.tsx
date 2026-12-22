"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import LanguageToggle from "@/components/LanguageToggle";
import { localPath } from "@/lib/local-path";

export default function LoginForm() {
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFailed(false);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setLoading(false);
    if (!res.ok) {
      setFailed(true);
      return;
    }
    // Hard navigation, not router.push()+router.refresh(): if the target route
    // was already visited while unauthenticated, the App Router's client cache
    // can hold onto the earlier "redirect to /login" result and bounce the user
    // right back after a successful login. A full page load always re-fetches
    // fresh from the server, which now sees the just-set session cookie.
    window.location.href = localPath(searchParams.get("next")) ?? "/";
  }

  return (
    <form className="form-stack" onSubmit={onSubmit}>
      <div className="list-head">
        <h1 className="display-md">KIMGROUP PDK</h1>
        <LanguageToggle />
      </div>
      <label className="field">
        <span>{t("loginSharedPassword")}</span>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {failed && <p className="notice notice-error" role="alert">{t("loginError")}</p>}
      <button className="button-primary" type="submit" disabled={loading || !password}>
        {loading ? t("loginChecking") : t("loginContinue")}
      </button>
    </form>
  );
}
