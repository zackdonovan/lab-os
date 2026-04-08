import Link from "next/link";

import { EmailAuthForm } from "@/components/auth/email-auth-form";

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
          <h1>Secure access for invited lab members</h1>
          <p>
            Labframe uses email-based authentication so each invite maps cleanly to
            a workspace member record. After signing in, you’ll return to the product
            and can accept any pending invite token.
          </p>
          <div className="notice">
            If you were sent an invite link, sign in with the same email address on
            the invite to join the workspace automatically.
          </div>
        </div>

        <div className="auth-panel">
          <span className="eyebrow">Email auth</span>
          <h2>Request a secure sign-in link</h2>
          <EmailAuthForm nextPath={nextPath} />
        </div>
      </section>
    </main>
  );
}
