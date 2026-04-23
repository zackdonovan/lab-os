"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = { projectId: string };

export function ProjectTabBar({ projectId }: Props) {
  const pathname = usePathname();
  const isAgent = pathname.endsWith("/agent");

  return (
    <nav className="project-tab-bar">
      <Link
        href={`/app/projects/${projectId}`}
        className={`project-tab${!isAgent ? " project-tab-active" : ""}`}
      >
        Workspace
      </Link>
      <Link
        href={`/app/projects/${projectId}/agent`}
        className={`project-tab${isAgent ? " project-tab-active" : ""}`}
      >
        Research Agent
      </Link>
    </nav>
  );
}
