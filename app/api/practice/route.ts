import { NextResponse } from "next/server";
import { fallbackQuestions, generatePracticeQuestions } from "@/lib/ai/provider";
import {
  getChunks,
  getSnapshot,
  markModuleComplete,
  markModuleStarted,
  saveQuestions,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { courseId, moduleId } = (await request.json()) as {
    courseId?: string;
    moduleId?: string;
  };
  if (!courseId || !moduleId) {
    return NextResponse.json({ error: "Missing courseId or moduleId." }, { status: 400 });
  }

  const snapshot = getSnapshot();
  const lessonModule = snapshot.modules.find((item) => item.id === moduleId);
  if (!lessonModule) {
    return NextResponse.json({ error: "Module not found." }, { status: 404 });
  }

  const moduleLessons = snapshot.lessons.filter((lesson) => lesson.moduleId === moduleId);
  if (moduleLessons.length === 0 || moduleLessons.some((lesson) => lesson.status !== "completed")) {
    return NextResponse.json(
      { error: "Complete every lesson in this module before starting the module practice." },
      { status: 400 },
    );
  }

  markModuleStarted(moduleId);
  markModuleComplete(moduleId);
  let questions;
  try {
    questions = await generatePracticeQuestions(lessonModule, snapshot.lessonPlan?.focus ?? []);
  } catch {
    questions = fallbackQuestions("practice", getChunks());
  }

  saveQuestions({ courseId, kind: "practice", moduleId, questions });
  return NextResponse.json(getSnapshot());
}
