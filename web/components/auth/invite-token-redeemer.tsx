"use client";

import { useState, useTransition } from "react";

type InviteTokenRedeemerProps = {
  token?: string;
};

export function InviteTokenRedeemer({ token }: InviteTokenRedeemerProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!token) {
    return null;
  }

  return (
    <div className="form-stack">
      <button
        className="secondary-button"
        disabled={isPending}
        type="button"
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const response = await fetch("/api/invites/accept", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({ token })
            });

            const payload = (await response.json()) as {
              accepted?: boolean;
              error?: string;
            };

            if (!response.ok) {
              setMessage(payload.error ?? "Invite acceptance failed.");
              return;
            }

            setMessage("Invite accepted. Open the workspace app to continue.");
          });
        }}
      >
        {isPending ? "Accepting invite..." : "Accept this workspace invite"}
      </button>
      {message ? <div className="notice">{message}</div> : null}
    </div>
  );
}
