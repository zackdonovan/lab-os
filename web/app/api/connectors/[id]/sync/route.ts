import { NextResponse } from "next/server";

import { createId } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const admin = createSupabaseAdminClient();

  if (!admin) {
    return NextResponse.json({ status: "queued", mode: "mock" });
  }

  await admin
    .from("run_events")
    .insert({
      id: createId("event"),
      workspace_id: null,
      connector_id: id,
      event_type: "connector.sync_requested",
      payload: {}
    });

  await admin
    .from("tool_connections")
    .update({
      status: "attention",
      last_synced_at: new Date().toISOString()
    })
    .eq("id", id);

  return NextResponse.json({ status: "queued" });
}
