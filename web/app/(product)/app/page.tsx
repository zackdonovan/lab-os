import Link from "next/link";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type Project = {
  id: string;
  name: string;
  experiment_type: string;
  status: string;
  metadata: { sections?: unknown[]; labTag?: string } | null;
  updated_at: string;
};

export default async function ProjectsHomePage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  // RLS filters to projects the viewer is a member of.
  const { data: projects } = await supabase
    .from("experiments")
    .select("id, name, experiment_type, status, metadata, updated_at")
    .eq("status", "active")
    .order("updated_at", { ascending: false });

  const list = (projects ?? []) as Project[];

  return (
    <div className="app-home">
      <div className="app-home-header">
        <div>
          <h1>Projects</h1>
          <p>Each project is a self-contained research context — runs, sessions, memory, and integrations live here.</p>
        </div>
        <Link href="/app/projects/new" className="primary-button">
          + New project
        </Link>
      </div>

      {list.length === 0 ? (
        <div className="app-home-empty">
          <strong>No projects yet</strong>
          <p>Create your first project to get started. You&rsquo;ll describe what you&rsquo;re working on and the agent will shape the rest.</p>
          <Link href="/app/projects/new" className="primary-button" style={{ justifySelf: "center" }}>
            Create first project
          </Link>
        </div>
      ) : (
        <div className="app-project-grid">
          {list.map((p) => {
            const sectionCount = p.metadata?.sections?.length ?? 0;
            const labTag = p.metadata?.labTag;
            return (
              <Link key={p.id} href={`/app/projects/${p.id}`} className="app-project-card">
                <div className="app-project-card-header">
                  <strong>{p.name}</strong>
                  {p.experiment_type && p.experiment_type !== "general" && (
                    <span className="app-project-type">{p.experiment_type}</span>
                  )}
                </div>
                <div className="app-project-meta">
                  {labTag ? <span>{labTag}</span> : null}
                  <span>{sectionCount} section{sectionCount !== 1 ? "s" : ""}</span>
                  <span>{new Date(p.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
