import { describe, expect, it } from "vitest";
import {
  clearKnowledgeBase,
  createDocument,
  createOrGetCourse,
  getSnapshot,
  saveAnswer,
  saveChunks,
  saveLessonPlan,
  saveQuestions,
} from "@/lib/db/repository";

const emptySnapshot = {
  documents: [],
  course: null,
  chunks: [],
  pretest: [],
  practice: [],
  finalTest: [],
  answers: [],
  lessonPlan: null,
  modules: [],
  lessons: [],
};

describe("repository", () => {
  it("clearKnowledgeBase removes all documents, chunks, and derived learning data", () => {
    const document = createDocument({ name: "notes.txt", type: "text/plain" });
    saveChunks([
      {
        documentId: document.id,
        chunkIndex: 0,
        content: "Sample chunk content.",
        embedding: [0.1, 0.2],
      },
    ]);

    const course = createOrGetCourse("Test course");
    const [question] = saveQuestions({
      courseId: course.id,
      kind: "pretest",
      questions: [
        {
          prompt: "What is photosynthesis?",
          options: ["A", "B", "C", "D"],
          correctOptionIndex: 0,
          topic: "Biology",
          explanation: "Because science.",
        },
      ],
    });

    saveAnswer({
      questionId: question.id,
      selectedOptionIndex: 1,
      isCorrect: false,
      explanation: "Incorrect.",
      topic: "Biology",
    });

    saveLessonPlan({
      courseId: course.id,
      title: "Remediation plan",
      focus: ["Biology"],
      modules: [
        {
          title: "Module 1",
          objective: "• Understand photosynthesis\n• Explain light-dependent reactions",
          expectations: "Read each lesson fully and note key terms before practice.",
          content: "Module overview covering photosynthesis foundations.",
          orderIndex: 0,
          lessons: [
            {
              title: "Lesson 1",
              expectations: "By the end of this lesson, you will be able to define photosynthesis.",
              content:
                "Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose. Chlorophyll in chloroplasts absorbs light, primarily in the blue and red wavelengths, driving reactions that split water and release oxygen as a byproduct. The light-dependent reactions produce ATP and NADPH, which fuel the Calvin cycle where carbon dioxide is fixed into sugars. Understanding these stages is essential for connecting plant biology to ecosystem energy flow.",
              orderIndex: 0,
            },
          ],
        },
      ],
    });

    const beforeClear = getSnapshot();
    expect(beforeClear.documents).toHaveLength(1);
    expect(beforeClear.chunks).toHaveLength(1);
    expect(beforeClear.course).not.toBeNull();
    expect(beforeClear.pretest).toHaveLength(1);
    expect(beforeClear.answers).toHaveLength(1);
    expect(beforeClear.lessonPlan).not.toBeNull();
    expect(beforeClear.modules).toHaveLength(1);
    expect(beforeClear.lessons).toHaveLength(1);
    expect(beforeClear.modules[0]?.expectations).toBe(
      "Read each lesson fully and note key terms before practice.",
    );
    expect(beforeClear.lessons[0]?.expectations).toBe(
      "By the end of this lesson, you will be able to define photosynthesis.",
    );

    clearKnowledgeBase();

    expect(getSnapshot()).toEqual(emptySnapshot);
  });
});
