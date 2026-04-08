import Link from "next/link";

import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { InviteTokenRedeemer } from "@/components/auth/invite-token-redeemer";
import { PasswordAuthForm } from "@/components/auth/password-auth-form";

export default async function AcceptInvitePage(props: {
  searchParams: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  const token = searchParams.token ?? "";
  const nextPath = token ? `/accept-invite?token=${encodeURIComponent(token)}` : "/accept-invite";

  return (
    <main className="auth-shell">
      <nav className="marketing-nav">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>Workspace invitation</span>
          </div>
        </Link>
      </nav>

      <section className="auth-grid">
        <div className="auth-panel">
          <span className="eyebrow">Accept invite</span>
          <h1>Join your lab workspace</h1>
          <p>
            Use the secure sign-in flow first, then return here with the same email to
            redeem the workspace invitation. If a token is present, it will be used
            after authentication.
          </p>
          <div className="notice">
            Invite token: <code>{token || "No token supplied yet"}</code>
          </div>
        </div>

        <div className="auth-panel">
          <span className="eyebrow">Step 1</span>
          <h2>Authenticate or create a test account</h2>
          <EmailAuthForm nextPath={nextPath} />
          <div style={{ height: 18 }} />
          <PasswordAuthForm nextPath={nextPath} />
          <InviteTokenRedeemer token={token} />
        </div>
      </section>
    </main>
  );
}
