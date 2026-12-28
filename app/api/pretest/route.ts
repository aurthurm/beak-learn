import { NextResponse } from "next/server";
import { fallbackQuestions, generatePretest } from "@/lib/ai/provider";
import { getChunks, getSnapshot, saveQuestions, updateCourseStatus } from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { courseId } = (await request.json()) as { courseId?: string };
  if (!courseId) {
    return NextResponse.json({ error: "Missing courseId." }, { status: 400 });
  }

  const chunks = getChunks();
  if (chunks.length === 0) {
    return NextResponse.json({ error: "Upload study material before creating a pretest." }, { status: 400 });
  }

  let questions;
  try {
    questions = await generatePretest(chunks);
  } catch {
    questions = fallbackQuestions("pretest", chunks);
  }

  saveQuestions({ courseId, kind: "pretest", questions });
  updateCourseStatus(courseId, "learning");

  return NextResponse.json(getSnapshot());
}
