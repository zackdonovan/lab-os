import { redirect, notFound } from "next/navigation";

import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data: project } = await supabase
    .from("experiments")
    .select("id, name, experiment_type, metadata")
    .eq("id", id)
    .single();

  if (!project) notFound();

  const meta =
    (project.metadata as {
      researchAgendaMd?: string;
      labTag?: string;
      autonomy?: "advise" | "suggest" | "do";
    } | null) ?? {};

  return (
    <ProjectWorkspace
      projectId={project.id}
      name={project.name}
      experimentType={project.experiment_type}
      labTag={meta.labTag ?? null}
      autonomy={meta.autonomy ?? "do"}
      researchAgendaMd={meta.researchAgendaMd ?? ""}
    />
  );
}
