import Link from "next/link";

import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { PasswordAuthForm } from "@/components/auth/password-auth-form";

export default async function SignInPage(props: {
  searchParams: Promise<{ next?: string }>;
}) {
  const searchParams = await props.searchParams;
  const nextPath = searchParams.next;

  return (
    <main className="auth-shell">
      <nav className="marketing-nav">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>AI-native research workspaces</span>
          </div>
        </Link>
        <div className="auth-actions">
          <Link className="ghost-button" href="/">
            Back
          </Link>
        </div>
      </nav>

      <section className="auth-grid">
        <div className="auth-panel">
          <span className="eyebrow">Get started</span>
          <h1>Your research workspace starts here.</h1>
          <p>
            Sign in or create an account. Labframe will bootstrap a workspace for you
            automatically — no setup required.
          </p>
          <div className="auth-trust-row">
            <div className="auth-trust-item">
              <strong>UC Berkeley</strong>
              <span>Trusted in research labs</span>
            </div>
            <div className="auth-trust-item">
              <strong>Stanford</strong>
              <span>Trusted in research labs</span>
            </div>
          </div>
        </div>

        <div className="auth-panel">
          <span className="eyebrow">Magic link</span>
          <h2>Sign in with email</h2>
          <EmailAuthForm nextPath={nextPath} />
          <div className="auth-divider"><span>or</span></div>
          <span className="eyebrow">Password</span>
          <h2>Create or sign in with password</h2>
          <PasswordAuthForm nextPath={nextPath} />
        </div>
      </section>
    </main>
  );
}
