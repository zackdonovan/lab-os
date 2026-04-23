import Link from "next/link";
import { redirect } from "next/navigation";

import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect(`/sign-in?next=${encodeURIComponent(`/invites/${token}`)}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/sign-in?next=${encodeURIComponent(`/invites/${token}`)}`);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return (
      <main style={{ maxWidth: 540, margin: "80px auto", padding: "0 24px" }}>
        <h1>Invite unavailable</h1>
        <p>Supabase is not configured on this environment.</p>
      </main>
    );
  }

  const { data: invite } = await admin
    .from("project_invites")
    .select("id, project_id, email, role, status")
    .eq("token", token)
    .maybeSingle<{
      id: string;
      project_id: string;
      email: string;
      role: string;
      status: string;
    }>();

  if (!invite) {
    return (
      <main style={{ maxWidth: 540, margin: "80px auto", padding: "0 24px" }}>
        <h1>Invite not found</h1>
        <p>The link may have been revoked or mistyped.</p>
        <p>
          <Link href="/app">Go to your projects →</Link>
        </p>
      </main>
    );
  }

  const { data: project } = await admin
    .from("experiments")
    .select("id, name")
    .eq("id", invite.project_id)
    .single<{ id: string; name: string }>();

  const mismatched =
    (user.email ?? "").toLowerCase() !== invite.email.toLowerCase();

  return (
    <main style={{ maxWidth: 540, margin: "80px auto", padding: "0 24px" }}>
      <h1>Join project</h1>
      <p style={{ marginTop: 6 }}>
        You&rsquo;ve been invited to join <strong>{project?.name ?? "a project"}</strong> as a{" "}
        <strong>{invite.role}</strong>.
      </p>

      {invite.status !== "pending" && (
        <p style={{ color: "rgba(200,60,60,0.9)" }}>
          This invite is {invite.status}.
        </p>
      )}
      {mismatched && (
        <p style={{ color: "rgba(200,60,60,0.9)" }}>
          This invite was sent to <strong>{invite.email}</strong>, but you&rsquo;re signed in as
          {" "}<strong>{user.email}</strong>. Sign in with the right account to accept.
        </p>
      )}

      <form
        action={async () => {
          "use server";
          await fetch(new URL("/api/projects/invites/accept", env.siteUrl).toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          });
          redirect(`/app/projects/${invite.project_id}`);
        }}
      >
        <button
          type="submit"
          className="primary-button"
          disabled={invite.status !== "pending" || mismatched}
          style={{ marginTop: 18 }}
        >
          Accept invite
        </button>
      </form>

      <p style={{ marginTop: 18 }}>
        <Link href="/app">← Back to projects</Link>
      </p>
    </main>
  );
}
