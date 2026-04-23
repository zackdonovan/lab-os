import { redirect, notFound } from "next/navigation";

import { AgentStudio } from "@/components/agent/agent-studio";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AgentPage({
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
    .select("id, name, metadata")
    .eq("id", id)
    .single();

  if (!project) notFound();

  const meta = (project.metadata as {
    initialResearchComplete?: boolean;
    initialResearchGoal?: string;
  } | null) ?? {};

  return (
    <AgentStudio
      projectId={project.id}
      projectName={project.name}
      initialResearchComplete={Boolean(meta.initialResearchComplete)}
      initialResearchGoal={meta.initialResearchGoal ?? ""}
    />
  );
}
