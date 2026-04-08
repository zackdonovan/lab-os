"use client";

import { useState, useTransition } from "react";

type InviteManagerProps = {
  workspaceId: string;
};

export function InviteManager({ workspaceId }: InviteManagerProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setNotice(null);

        startTransition(async () => {
          const response = await fetch(`/api/workspaces/${workspaceId}/invites`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, role })
          });

          const payload = (await response.json()) as {
            inviteUrl?: string;
            error?: string;
          };

          if (!response.ok) {
            setNotice(payload.error ?? "Unable to create invite.");
            return;
          }

          setNotice(
            payload.inviteUrl
              ? `Invite created: ${payload.inviteUrl}`
              : "Invite created."
          );
          setEmail("");
        });
      }}
    >
      <div className="field">
        <label htmlFor="invite-email">Invite teammate</label>
        <input
          id="invite-email"
          type="email"
          placeholder="pi@lab.org"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="invite-role">Role</label>
        <select
          id="invite-role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
      </div>
      <button className="primary-button" disabled={isPending} type="submit">
        {isPending ? "Creating invite..." : "Create invite"}
      </button>
      {notice ? <div className="notice">{notice}</div> : null}
    </form>
  );
}
