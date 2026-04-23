export default function AgentLoading() {
  return (
    <div className="pw-shell">
      <div className="pw-header">
        <div>
          <a href="/app" className="pw-back">← Projects</a>
          <h1 className="pw-title" style={{ color: "var(--muted)" }}>Research Agent</h1>
        </div>
      </div>
      <div style={{ padding: "40px 24px", color: "var(--muted)", fontSize: "0.9rem" }}>
        Loading agent…
      </div>
    </div>
  );
}
