"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type PasswordAuthFormProps = {
  nextPath?: string;
};

export function PasswordAuthForm({ nextPath }: PasswordAuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setNotice(null);
        setError(null);

        startTransition(async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) {
            setError(
              "Supabase auth is not configured yet. Add the env vars in web/.env.local to enable password sign in."
            );
            return;
          }

          if (isSignup) {
            const signup = await fetch("/api/auth/password-signup", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                email,
                password
              })
            });

            if (!signup.ok) {
              const payload = (await signup.json().catch(() => null)) as
                | { error?: string }
                | null;
              setError(
                payload?.error ??
                  "Could not create the account. Try switching to sign in."
              );
              return;
            }
          }

          const { error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password
          });

          if (signInError) {
            setError(signInError.message);
            return;
          }

          const bootstrap = await fetch("/api/auth/bootstrap", {
            method: "POST"
          });
          if (!bootstrap.ok) {
            setError("Signed in, but workspace bootstrap failed.");
            return;
          }

          setNotice("Signed in. Redirecting to your workspace...");
          router.push((nextPath ?? "/app") as Route);
        });
      }}
    >
      <div className="field">
        <label htmlFor="password-email">Email</label>
        <input
          id="password-email"
          type="email"
          placeholder="researcher@lab.org"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="password-pass">Password</label>
        <input
          id="password-pass"
          type="password"
          placeholder="Choose a strong password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>

      <div className="stack">
        <button className="primary-button" type="submit" disabled={isPending}>
          {isPending
            ? "Working..."
            : isSignup
              ? "Create account and enter workspace"
              : "Sign in with password"}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => setIsSignup((current) => !current)}
        >
          {isSignup ? "Switch to sign in" : "Create a test account"}
        </button>
      </div>

      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {error ? <div className="notice notice-danger">{error}</div> : null}
    </form>
  );
}
