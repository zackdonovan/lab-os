import { redirect } from "next/navigation";

import { CreateProject } from "@/components/projects/create-project";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function NewProjectPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data: experiments } = await supabase
    .from("experiments")
    .select("id, name, metadata")
    .eq("status", "active")
    .order("updated_at", { ascending: false });

  const existingProjects = (experiments ?? []).map((e) => ({
    id: e.id as string,
    name: e.name as string,
    metadata: e.metadata,
  }));

  return (
    <div className="pw-page-shell">
      <CreateProject existingProjects={existingProjects} />
    </div>
  );
}
