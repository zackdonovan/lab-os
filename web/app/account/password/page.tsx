"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <main style={{
      minHeight: "100vh",
      background: "#111111",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      padding: "40px 24px",
      fontFamily: "var(--sans)"
    }}>
      <div style={{ width: "100%", maxWidth: "420px", display: "grid", gap: "32px" }}>
        <div className="lp-auth-card" style={{ position: "static" }}>
          <div className="lp-auth-card-header">
            <strong>Set a new password</strong>
            <span>Choose a strong password for your Labframe account.</span>
          </div>

          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              setNotice(null);

              if (password !== confirm) {
                setError("Passwords don't match.");
                return;
              }
              if (password.length < 8) {
                setError("Password must be at least 8 characters.");
                return;
              }

              startTransition(async () => {
                const supabase = getSupabaseBrowserClient();
                if (!supabase) {
                  setError("Auth is not configured.");
                  return;
                }

                const { error: updateError } = await supabase.auth.updateUser({ password });
                if (updateError) {
                  setError(updateError.message);
                  return;
                }

                setNotice("Password updated. Redirecting...");
                setTimeout(() => router.push("/app"), 1200);
              });
            }}
          >
            <div className="field">
              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type="password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="confirm-password">Confirm password</label>
              <input
                id="confirm-password"
                type="password"
                placeholder="Same password again"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>

            <button className="primary-button" type="submit" disabled={isPending}>
              {isPending ? "Updating..." : "Update password"}
            </button>

            {notice ? <div className="notice notice-success">{notice}</div> : null}
            {error ? <div className="notice notice-danger">{error}</div> : null}
          </form>
        </div>
      </div>
    </main>
  );
}
