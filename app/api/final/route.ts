import { NextResponse } from "next/server";
import { fallbackQuestions, generateFinalTest } from "@/lib/ai/provider";
import { getChunks, getSnapshot, saveQuestions } from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { courseId } = (await request.json()) as { courseId?: string };
  if (!courseId) {
    return NextResponse.json({ error: "Missing courseId." }, { status: 400 });
  }

  const snapshot = getSnapshot();
  const courseModules = snapshot.modules.filter((module) => module.courseId === courseId);
  const hasIncompleteModules =
    courseModules.length === 0 || courseModules.some((module) => module.status !== "completed");

  if (hasIncompleteModules) {
    return NextResponse.json(
      { error: "Complete every lesson module before generating the final test." },
      { status: 400 },
    );
  }

  const chunks = getChunks();
  let questions;
  try {
    questions = await generateFinalTest(chunks);
  } catch {
    questions = fallbackQuestions("final", chunks);
  }

  saveQuestions({ courseId, kind: "final", questions });
  return NextResponse.json(getSnapshot());
}
