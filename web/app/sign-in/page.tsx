import Link from "next/link";

import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { PasswordAuthForm } from "@/components/auth/password-auth-form";

export default async function SignInPage(props: {
  searchParams: Promise<{ next?: string }>;
}) {
  const searchParams = await props.searchParams;
  const nextPath = searchParams.next;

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Link href="/" className="lp-logo">
            <span className="lp-mark">LF</span>
            <strong style={{ color: "#f0ede8" }}>Labframe</strong>
          </Link>
          <Link href="/" style={{ fontSize: "0.82rem", color: "rgba(240,237,232,0.4)" }}>← Back</Link>
        </div>

        <div className="lp-auth-card" style={{ position: "static" }}>
          <div className="lp-auth-card-header">
            <strong>Sign in to Labframe</strong>
            <span>No account? You'll create one below.</span>
          </div>

          <div className="lp-auth-section">
            <p className="lp-auth-label">Magic link</p>
            <EmailAuthForm nextPath={nextPath} />
          </div>

          <div className="lp-auth-or"><span>or</span></div>

          <div className="lp-auth-section">
            <p className="lp-auth-label">Password</p>
            <PasswordAuthForm nextPath={nextPath} />
          </div>
        </div>
      </div>
    </main>
  );
}
