import { NextResponse } from "next/server";
import { explainAnswer } from "@/lib/ai/provider";
import { getQuestion, getSnapshot, saveAnswer, updateCourseStatus } from "@/lib/db/repository";
import { hasPassed } from "@/lib/learning/scoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    questionId?: string;
    selectedOptionIndex?: number;
  };
  if (!body.questionId || typeof body.selectedOptionIndex !== "number") {
    return NextResponse.json({ error: "Missing questionId or selectedOptionIndex." }, { status: 400 });
  }

  const question = getQuestion(body.questionId);
  if (!question) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }

  const isCorrect = question.correctOptionIndex === body.selectedOptionIndex;
  let explanation = isCorrect
    ? `Correct. ${question.explanation}`
    : `Not quite. ${question.explanation}`;

  try {
    explanation = await explainAnswer(question, body.selectedOptionIndex);
  } catch {
    // The stored question explanation is already validated and safe to show.
  }

  saveAnswer({
    questionId: question.id,
    selectedOptionIndex: body.selectedOptionIndex,
    isCorrect,
    explanation,
    topic: question.topic,
  });

  const snapshot = getSnapshot();
  if (question.kind === "final") {
    const finalIds = new Set(snapshot.finalTest.map((item) => item.id));
    const finalAnswers = snapshot.answers.filter((answer) => finalIds.has(answer.questionId));
    if (finalAnswers.length >= snapshot.finalTest.length && snapshot.finalTest.length > 0) {
      const correct = finalAnswers.filter((answer) => answer.isCorrect).length;
      updateCourseStatus(
        question.courseId,
        hasPassed(correct, snapshot.finalTest.length) ? "passed" : "remediation",
      );
    }
  }

  return NextResponse.json(getSnapshot());
}
