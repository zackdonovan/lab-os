"use client";

import { useState, useTransition } from "react";

import { env } from "@/lib/env";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type EmailAuthFormProps = {
  nextPath?: string;
};

export function EmailAuthForm({ nextPath }: EmailAuthFormProps) {
  const [email, setEmail] = useState("");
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
              "Supabase auth is not configured yet. Add the env vars in web/.env.local to enable invite-only sign-in."
            );
            return;
          }

          const redirectTo = new URL("/auth/callback", env.siteUrl);
          if (nextPath) {
            redirectTo.searchParams.set("next", nextPath);
          }

          const { error: signInError } = await supabase.auth.signInWithOtp({
            email,
            options: {
              emailRedirectTo: redirectTo.toString()
            }
          });

          if (signInError) {
            setError(signInError.message);
            return;
          }

          setNotice(
            "Check your email for the secure Labframe sign-in link. After authentication you’ll return here automatically."
          );
        });
      }}
    >
      <div className="field">
        <label htmlFor="email">Work email</label>
        <input
          id="email"
          type="email"
          placeholder="researcher@lab.org"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>

      <button className="primary-button" type="submit" disabled={isPending}>
        {isPending ? "Sending sign-in link..." : "Email me a secure sign-in link"}
      </button>

      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {error ? <div className="notice notice-danger">{error}</div> : null}
    </form>
  );
}
