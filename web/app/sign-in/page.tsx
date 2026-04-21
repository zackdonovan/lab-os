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
            <span>Invite-only workspace access</span>
          </div>
        </Link>
        <div className="auth-actions">
          <Link className="ghost-button" href="/">
            Back to marketing
          </Link>
        </div>
      </nav>

      <section className="auth-grid">
        <div className="auth-panel">
          <span className="eyebrow">Sign in</span>
          <h1>Use Labframe with or without an invite</h1>
          <p>
            You can still use invite links for production labs, but for testing you
            can create a normal password account and the app will bootstrap a demo
            workspace automatically.
          </p>
          <div className="notice">
            If you were sent an invite link, use the same email address on the invite
            so Labframe can attach you to the right workspace.
          </div>
        </div>

        <div className="auth-panel">
          <span className="eyebrow">Email auth</span>
          <h2>Magic link sign in</h2>
          <EmailAuthForm nextPath={nextPath} />
          <div style={{ height: 18 }} />
          <span className="eyebrow">Password auth</span>
          <h2>Create or sign into a test account</h2>
          <PasswordAuthForm nextPath={nextPath} />
        </div>
      </section>
    </main>
  );
}
