import { NextResponse } from "next/server";
import { getSnapshot, markLessonStarted } from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { lessonId } = (await request.json()) as { lessonId?: string };

  if (!lessonId) {
    return NextResponse.json({ error: "Missing lessonId." }, { status: 400 });
  }

  markLessonStarted(lessonId);

  return NextResponse.json(getSnapshot());
}
