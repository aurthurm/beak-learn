import { NextResponse } from "next/server";
import { generateLessonPlan } from "@/lib/ai/provider";
import { getChunks, getSnapshot, saveLessonPlan, updateCourseStatus } from "@/lib/db/repository";
import { aggregateKnowledgeGaps, createRemediationFocus } from "@/lib/learning/scoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { courseId } = (await request.json()) as { courseId?: string };
  if (!courseId) {
    return NextResponse.json({ error: "Missing courseId." }, { status: 400 });
  }

  const snapshot = getSnapshot();
  const pretestIds = new Set(snapshot.pretest.map((question) => question.id));
  const gaps = aggregateKnowledgeGaps(
    snapshot.answers
      .filter((answer) => pretestIds.has(answer.questionId))
      .map((answer) => ({ topic: answer.topic, isCorrect: answer.isCorrect })),
  );
  const focus = createRemediationFocus(gaps, 4);
  const chunks = getChunks();

  let generated;
  try {
    generated = await generateLessonPlan({ chunks, gaps: focus });
  } catch {
    const fallbackLessonContent = (topic: string, kind: "foundations" | "application") =>
      kind === "foundations"
        ? `${topic} covers the foundational concepts from your uploaded study material. Start by locating the key definitions and noting how the source explains each term in context.

Definitions matter because they anchor every later application. Write each definition in your own words, then compare your version with the source to catch gaps in understanding.

Look for examples in the material that illustrate how ${topic} appears in practice. Pay attention to cause-and-effect relationships, common misconceptions, and any regional or policy context the source mentions. Strong notes here make the practice questions much easier later.`
        : `Applying ${topic} means using the definitions and relationships you studied to analyse a concrete situation. Start with a short scenario from the source material and identify which concepts are in play.

Work through the scenario step by step: state what you know, what principle applies, and what conclusion follows. Compare your reasoning with any worked examples in the uploaded file.

Common mistakes include skipping definitions, confusing similar terms, and answering from memory without checking the source. Review your notes from the foundations lesson before attempting practice questions on ${topic}.`;

    generated = {
      title: "Focused recovery plan",
      focus: focus.length ? focus : ["Foundations"],
      modules: (focus.length ? focus : ["Foundations", "Applied practice"]).map((topic, index) => ({
        title: topic,
        objective: `• Define core ideas in ${topic}\n• Explain how ${topic} applies in examples from the source`,
        expectations:
          "Read each lesson fully, note key terms, and be ready to apply concepts in practice questions.",
        content: `This module connects the ideas in ${topic} across two lessons. The first lesson builds vocabulary and conceptual foundations from your uploaded material. The second lesson shows how those ideas work in applied scenarios. Complete both lessons before attempting practice.`,
        lessons: [
          {
            title: `${topic} foundations`,
            expectations: `By the end of this lesson, you will be able to define ${topic} terms and explain how they relate in the source material.`,
            content: fallbackLessonContent(topic, "foundations"),
          },
          {
            title: `${topic} application`,
            expectations: `By the end of this lesson, you will be able to apply ${topic} to a short scenario and justify your reasoning.`,
            content: fallbackLessonContent(topic, "application"),
          },
        ],
        orderIndex: index,
      })),
    };
  }

  saveLessonPlan({
    courseId,
    title: generated.title,
    focus: generated.focus,
    modules: generated.modules.map((module, index) => ({
      title: module.title,
      objective: module.objective,
      expectations: module.expectations,
      content: module.content,
      orderIndex: index,
      lessons: module.lessons.map((lesson, lessonIndex) => ({
        title: lesson.title,
        expectations: lesson.expectations,
        content: lesson.content,
        orderIndex: lessonIndex,
      })),
    })),
  });
  updateCourseStatus(courseId, "learning");

  return NextResponse.json(getSnapshot());
}
