import { NextResponse } from "next/server";
import { explainAnswer } from "@/lib/ai/provider";
import {
  getQuestionsByKind,
  getSnapshot,
  replaceAnswersForQuestions,
  updateCourseStatus,
} from "@/lib/db/repository";
import {
  markQuestionSelections,
  summarizeMarkedSelections,
  type QuestionSelection,
} from "@/lib/learning/marking";
import type { QuestionKind } from "@/lib/study/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    courseId?: string;
    kind?: QuestionKind;
    selections?: QuestionSelection[];
  };

  if (!body.courseId || !body.kind || !Array.isArray(body.selections)) {
    return NextResponse.json({ error: "Missing courseId, kind, or selections." }, { status: 400 });
  }

  if (!["pretest", "practice", "final"].includes(body.kind)) {
    return NextResponse.json({ error: "Unsupported test kind." }, { status: 400 });
  }

  const questions = getQuestionsByKind(body.courseId, body.kind);

  try {
    const marked = markQuestionSelections(questions, body.selections);
    const explanations = await Promise.all(
      marked.results.map(async (result) => {
        const question = questions.find((item) => item.id === result.questionId);
        if (!question) {
          return result.explanation;
        }

        try {
          return await explainAnswer(question, result.selectedOptionIndex);
        } catch {
          return result.isCorrect
            ? `Correct. ${question.explanation}`
            : `Not quite. Correct answer: ${question.options[question.correctOptionIndex]}. ${question.explanation}`;
        }
      }),
    );

    replaceAnswersForQuestions(
      marked.results.map((result, index) => ({
        ...result,
        explanation: explanations[index] ?? result.explanation,
      })),
    );

    if (body.kind === "final") {
      updateCourseStatus(body.courseId, marked.passed ? "passed" : "remediation");
    }

    return NextResponse.json({
      ...getSnapshot(),
      submission: {
        kind: body.kind,
        score: marked.score,
        correct: marked.correct,
        total: marked.total,
        passed: marked.passed,
        summary: summarizeMarkedSelections(marked.results),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not submit test." },
      { status: 400 },
    );
  }
}
