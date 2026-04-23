import "server-only";

import type {
  ProjectMemberRecord,
  ProjectSummary,
  Viewer,
} from "@/lib/labframe/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ProjectListSnapshot = {
  viewer: Viewer;
  authRequired: boolean;
  projects: ProjectSummary[];
};

type ExperimentRow = {
  id: string;
  name: string;
  slug: string;
  experiment_type: string;
  status: string;
  description: string | null;
  owner_user_id: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

type MemberRow = {
  id: string;
  project_id: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  created_at: string;
  // Supabase returns the joined row as an array even for to-one FK joins in some versions.
  profiles:
    | { email: string | null; full_name: string | null }
    | Array<{ email: string | null; full_name: string | null }>
    | null;
};

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function mapSummary(row: ExperimentRow, memberCount: number): ProjectSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    experimentType: row.experiment_type,
    status: (row.status as ProjectSummary["status"]) || "active",
    description: row.description ?? "",
    ownerUserId: row.owner_user_id,
    memberCount,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
    lastActivityAt: row.updated_at,
  };
}

export async function getProjectListForViewer(): Promise<ProjectListSnapshot> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { viewer: { authenticated: false }, authRequired: true, projects: [] };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { viewer: { authenticated: false }, authRequired: true, projects: [] };
  }

  // RLS filters experiments to those the viewer is a member of.
  const { data: experiments } = await supabase
    .from("experiments")
    .select("id, name, slug, experiment_type, status, description, owner_user_id, metadata, created_at, updated_at")
    .order("updated_at", { ascending: false });

  const rows = (experiments ?? []) as ExperimentRow[];
  if (rows.length === 0) {
    return {
      viewer: {
        id: user.id,
        email: user.email ?? undefined,
        name:
          typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name
            : undefined,
        authenticated: true,
      },
      authRequired: false,
      projects: [],
    };
  }

  const ids = rows.map((r) => r.id);
  const { data: memberCounts } = await supabase
    .from("project_members")
    .select("project_id")
    .in("project_id", ids);

  const countByProject = new Map<string, number>();
  for (const m of memberCounts ?? []) {
    const pid = (m as { project_id: string }).project_id;
    countByProject.set(pid, (countByProject.get(pid) ?? 0) + 1);
  }

  return {
    viewer: {
      id: user.id,
      email: user.email ?? undefined,
      name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined,
      authenticated: true,
    },
    authRequired: false,
    projects: rows.map((row) => mapSummary(row, countByProject.get(row.id) ?? 1)),
  };
}

export async function getProjectMembers(projectId: string): Promise<ProjectMemberRecord[]> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("project_members")
    .select("id, project_id, user_id, role, created_at, profiles(email, full_name)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  return ((data ?? []) as unknown as MemberRow[]).map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      projectId: row.project_id,
      userId: row.user_id,
      role: row.role,
      email: profile?.email ?? undefined,
      fullName: profile?.full_name ?? undefined,
      createdAt: row.created_at,
    };
  });
}

export async function viewerCanAccessProject(projectId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data } = await supabase
    .from("project_members")
    .select("id")
    .eq("project_id", projectId)
    .eq("user_id", user.id)
    .maybeSingle();
  return Boolean(data);
}

export function projectLabel(row: ExperimentRow | ProjectSummary): string {
  const metadata =
    ("metadata" in row && typeof row.metadata === "object" ? row.metadata : null) ??
    {};
  const labTag = asString((metadata as { labTag?: string }).labTag ?? "");
  return labTag ? `${row.name} · ${labTag}` : row.name;
}
