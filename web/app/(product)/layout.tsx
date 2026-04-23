import type { ReactNode } from "react";

import { ProductShell } from "@/components/layout/product-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ProductLayout({
  children,
}: {
  children: ReactNode;
}) {
  const supabase = await createSupabaseServerClient();
  const user = (await supabase?.auth.getUser())?.data.user ?? null;

  return (
    <ProductShell
      viewer={{
        id: user?.id,
        email: user?.email ?? undefined,
        name:
          typeof user?.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name
            : undefined,
        authenticated: Boolean(user),
      }}
    >
      {children}
    </ProductShell>
  );
}
