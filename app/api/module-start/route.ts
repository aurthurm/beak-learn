import { NextResponse } from "next/server";
import { getSnapshot, markModuleStarted } from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { moduleId } = (await request.json()) as { moduleId?: string };

  if (!moduleId) {
    return NextResponse.json({ error: "Missing moduleId." }, { status: 400 });
  }

  markModuleStarted(moduleId);

  return NextResponse.json(getSnapshot());
}
