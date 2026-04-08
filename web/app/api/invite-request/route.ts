import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const body = (await request.json()) as { email?: string; labName?: string };
  return NextResponse.json({
    accepted: true,
    message: `Invite request captured for ${body.email ?? "unknown user"} from ${body.labName ?? "an unknown lab"}.`
  });
}
