"use client";

import { useState, useTransition } from "react";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type Mode = "signin" | "signup" | "reset";

type PasswordAuthFormProps = {
  nextPath?: string;
};

export function PasswordAuthForm({ nextPath }: PasswordAuthFormProps) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setNotice(null);
    setError(null);
  }

  function switchMode(next: Mode) {
    reset();
    setMode(next);
  }

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        reset();

        startTransition(async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) {
            setError("Auth is not configured. Add Supabase env vars in web/.env.local.");
            return;
          }

          if (mode === "reset") {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: `${window.location.origin}/auth/callback?next=/account/password`,
            });
            if (resetError) {
              setError(resetError.message);
            } else {
              setNotice("Check your email for a password reset link.");
            }
            return;
          }

          if (mode === "signup") {
            const signup = await fetch("/api/auth/password-signup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email, password }),
            });
            if (!signup.ok) {
              const payload = (await signup.json().catch(() => null)) as { error?: string } | null;
              setError(payload?.error ?? "Could not create the account. Try signing in instead.");
              return;
            }
          }

          const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
          if (signInError) {
            setError(signInError.message);
            return;
          }

          // Hard navigation so the browser sends fresh cookies with the new request.
          // Avoids a race where the server can't see the just-set session cookie.
          window.location.href = nextPath ?? "/app";
        });
      }}
    >
      <div className="field">
        <label htmlFor="pw-email">Email</label>
        <input
          id="pw-email"
          type="email"
          placeholder="researcher@lab.org"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>

      {mode !== "reset" && (
        <div className="field">
          <label htmlFor="pw-password">Password</label>
          <input
            id="pw-password"
            type="password"
            placeholder={mode === "signup" ? "Choose a strong password" : "Your password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
      )}

      <button className="primary-button" type="submit" disabled={isPending}>
        {isPending
          ? "Working..."
          : mode === "signin"
            ? "Sign in"
            : mode === "signup"
              ? "Create account"
              : "Send reset link"}
      </button>

      <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
        {mode !== "signin" && (
          <button
            className="ghost-link"
            type="button"
            onClick={() => switchMode("signin")}
          >
            Sign in instead
          </button>
        )}
        {mode !== "signup" && (
          <button
            className="ghost-link"
            type="button"
            onClick={() => switchMode("signup")}
          >
            Create account
          </button>
        )}
        {mode !== "reset" && (
          <button
            className="ghost-link"
            type="button"
            onClick={() => switchMode("reset")}
          >
            Forgot password?
          </button>
        )}
      </div>

      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {error ? <div className="notice notice-danger">{error}</div> : null}
    </form>
  );
}
