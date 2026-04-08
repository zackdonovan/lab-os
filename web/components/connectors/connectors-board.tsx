"use client";

import { useState, useTransition } from "react";

import { StatusPill } from "@/components/ui/status-pill";
import type { ConnectorRecord } from "@/lib/labframe/types";

type ConnectorsBoardProps = {
  connectors: ConnectorRecord[];
};

export function ConnectorsBoard({ connectors }: ConnectorsBoardProps) {
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  return (
    <div className="connectors-grid">
      {connectors.map((connector) => (
        <div className="panel" key={connector.id}>
          <div className="panel-header">
            <span className="panel-eyebrow">{connector.connectorType}</span>
            <h2>{connector.name}</h2>
          </div>
          <p className="body-copy">{connector.details}</p>
          <div className="chip-row">
            <StatusPill
              tone={
                connector.status === "connected"
                  ? "success"
                  : connector.status === "attention"
                    ? "warning"
                    : "danger"
              }
            >
              {connector.status}
            </StatusPill>
            {connector.lastSyncedAt ? (
              <span className="chip">
                last sync {new Date(connector.lastSyncedAt).toLocaleString()}
              </span>
            ) : null}
          </div>
          <div className="chip-row">
            {connector.linkedExperiments.map((item) => (
              <span className="chip" key={item}>
                {item}
              </span>
            ))}
          </div>
          <button
            className="secondary-button"
            disabled={isPending}
            type="button"
            onClick={() => {
              startTransition(async () => {
                const response = await fetch(`/api/connectors/${connector.id}/sync`, {
                  method: "POST"
                });
                if (!response.ok) {
                  setMessages((current) => ({
                    ...current,
                    [connector.id]: "Sync failed."
                  }));
                  return;
                }
                setMessages((current) => ({
                  ...current,
                  [connector.id]: "Sync queued."
                }));
              });
            }}
          >
            {isPending ? "Syncing..." : "Sync connector"}
          </button>
          {messages[connector.id] ? (
            <div className="notice">{messages[connector.id]}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
