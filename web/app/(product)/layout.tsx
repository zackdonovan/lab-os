import type { ReactNode } from "react";

import { ProductShell } from "@/components/layout/product-shell";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function ProductLayout({
  children
}: {
  children: ReactNode;
}) {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <ProductShell
      viewer={snapshot.viewer}
      workspace={snapshot.workspace}
      mode={snapshot.mode as "legacy" | "supabase"}
    >
      {children}
    </ProductShell>
  );
}
