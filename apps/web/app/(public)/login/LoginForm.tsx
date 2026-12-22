"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import LanguageToggle from "@/components/LanguageToggle";
import type { DictKey } from "@/lib/i18n";
import { localPath } from "@/lib/local-path";

/**
 * What a refused login says. Only 401 is about the password. 502 to 504 are the
 * proxy in front of the site answering while the site restarts, which a reader
 * waits out like a dropped connection.
 */
function refusalKey(status: number): DictKey {
  if (status === 401) return "loginError";
  return status >= 502 && status <= 504 ? "loginUnreachable" : "betaErrInternal";
}

export default function LoginForm() {
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<DictKey | null>(null);
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFailure(null);
    let res: Response;
    try {
      res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
    } catch {
      // `fetch` throws only when no answer came back at all.
      setFailure("loginUnreachable");
      return;
    } finally {
      setLoading(false);
    }
    if (!res.ok) {
      setFailure(refusalKey(res.status));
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
      {failure && <p className="notice notice-error" role="alert">{t(failure)}</p>}
      <button className="button-primary" type="submit" disabled={loading || !password}>
        {loading ? t("loginChecking") : t("loginContinue")}
      </button>
    </form>
  );
}
