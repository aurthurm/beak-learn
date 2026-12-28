import { describe, expect, it } from "vitest";
import { markQuestionSelections, summarizeMarkedSelections } from "@/lib/learning/marking";
import type { Question } from "@/lib/study/types";

const baseQuestion = {
  courseId: "course_1",
  kind: "pretest",
  moduleId: null,
  options: ["A", "B", "C", "D"],
  explanation: "Use the source material to compare the chosen option with the correct option.",
  createdAt: "2026-06-19T00:00:00.000Z",
} satisfies Partial<Question>;

describe("markQuestionSelections", () => {
  it("marks a submitted set only after all selections are provided", () => {
    const questions: Question[] = [
      {
        ...baseQuestion,
        id: "q1",
        prompt: "First?",
        correctOptionIndex: 1,
        topic: "Topic A",
      } as Question,
      {
        ...baseQuestion,
        id: "q2",
        prompt: "Second?",
        correctOptionIndex: 0,
        topic: "Topic B",
      } as Question,
    ];

    const result = markQuestionSelections(questions, [
      { questionId: "q1", selectedOptionIndex: 1 },
      { questionId: "q2", selectedOptionIndex: 3 },
    ]);

    expect(result.score).toBe(50);
    expect(result.passed).toBe(false);
    expect(result.results).toMatchObject([
      { questionId: "q1", selectedOptionIndex: 1, isCorrect: true, topic: "Topic A" },
      { questionId: "q2", selectedOptionIndex: 3, isCorrect: false, topic: "Topic B" },
    ]);
  });

  it("rejects incomplete submissions", () => {
    const questions: Question[] = [
      {
        ...baseQuestion,
        id: "q1",
        prompt: "First?",
        correctOptionIndex: 1,
        topic: "Topic A",
      } as Question,
    ];

    expect(() => markQuestionSelections(questions, [])).toThrow("Answer every question before submitting.");
  });

  it("rejects selections outside the available options", () => {
    const questions: Question[] = [
      {
        ...baseQuestion,
        id: "q1",
        prompt: "First?",
        correctOptionIndex: 1,
        topic: "Topic A",
      } as Question,
    ];

    expect(() =>
      markQuestionSelections(questions, [{ questionId: "q1", selectedOptionIndex: 9 }]),
    ).toThrow("Every selected answer must match one of the available options.");
  });

  it("summarizes strengths and weaknesses from marked selections", () => {
    const summary = summarizeMarkedSelections([
      {
        questionId: "q1",
        selectedOptionIndex: 0,
        isCorrect: true,
        explanation: "Good",
        topic: "Photosynthesis",
      },
      {
        questionId: "q2",
        selectedOptionIndex: 1,
        isCorrect: false,
        explanation: "Review",
        topic: "Cell division",
      },
    ]);

    expect(summary.strengths).toEqual(["Photosynthesis"]);
    expect(summary.weaknesses).toEqual(["Cell division"]);
    expect(summary.insight).toContain("Cell division");
  });
});
