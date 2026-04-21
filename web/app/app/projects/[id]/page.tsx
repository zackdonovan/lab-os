import { redirect, notFound } from "next/navigation";

import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ProjectSectionRecord } from "@/lib/labframe/types";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data: project } = await supabase
    .from("experiments")
    .select("id, name, experiment_type, metadata, workspace_id")
    .eq("id", id)
    .single();

  if (!project) notFound();

  // Load workspace context for AI features
  let workspaceContext = "";
  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data: ws } = await admin
      .from("workspaces")
      .select("metadata")
      .eq("id", project.workspace_id)
      .single();
    const wsMeta = (ws?.metadata as { config?: { context?: string } } | null) ?? {};
    workspaceContext = wsMeta.config?.context ?? "";
  }

  const meta = (project.metadata as {
    sections?: ProjectSectionRecord[];
    activityLabel?: string;
    intake?: Record<string, string>;
  } | null) ?? {};

  const sections: ProjectSectionRecord[] = meta.sections ?? [];
  const activityLabel: string = meta.activityLabel ?? "experiment";
  const intakeAnswers: Record<string, string> = meta.intake ?? {};

  const { data: sessions } = await supabase
    .from("project_sessions")
    .select("id, title, session_type, summary, status, updated_at")
    .eq("project_id", id)
    .order("updated_at", { ascending: false });

  return (
    <ProjectWorkspace
      projectId={project.id}
      workspaceId={project.workspace_id}
      name={project.name}
      experimentType={project.experiment_type}
      sections={sections}
      sessions={sessions ?? []}
      activityLabel={activityLabel}
      intakeAnswers={intakeAnswers}
      workspaceContext={workspaceContext}
    />
  );
}
