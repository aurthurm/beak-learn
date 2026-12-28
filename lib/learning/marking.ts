import type { Question } from "@/lib/study/types";
import { calculateScore, hasPassed } from "./scoring";

export type QuestionSelection = {
  questionId: string;
  selectedOptionIndex: number;
};

export type MarkedSelection = {
  questionId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  explanation: string;
  topic: string;
};

export type SubmissionSummary = {
  strengths: string[];
  weaknesses: string[];
  insight: string;
};

export function markQuestionSelections(questions: Question[], selections: QuestionSelection[]) {
  const selectionsByQuestion = new Map(
    selections.map((selection) => [selection.questionId, selection.selectedOptionIndex]),
  );

  if (questions.length === 0) {
    throw new Error("No questions are available to mark.");
  }

  if (questions.some((question) => !selectionsByQuestion.has(question.id))) {
    throw new Error("Answer every question before submitting.");
  }

  const results: MarkedSelection[] = questions.map((question) => {
    const selectedOptionIndex = selectionsByQuestion.get(question.id);
    if (typeof selectedOptionIndex !== "number") {
      throw new Error("Answer every question before submitting.");
    }

    if (selectedOptionIndex < 0 || selectedOptionIndex >= question.options.length) {
      throw new Error("Every selected answer must match one of the available options.");
    }

    const isCorrect = question.correctOptionIndex === selectedOptionIndex;

    return {
      questionId: question.id,
      selectedOptionIndex,
      isCorrect,
      explanation: question.explanation,
      topic: question.topic,
    };
  });
  const correct = results.filter((result) => result.isCorrect).length;

  return {
    results,
    correct,
    total: questions.length,
    score: calculateScore(correct, questions.length),
    passed: hasPassed(correct, questions.length),
  };
}

export function summarizeMarkedSelections(results: MarkedSelection[]): SubmissionSummary {
  const strengths = uniqueTopics(results.filter((result) => result.isCorrect).map((result) => result.topic));
  const weaknesses = uniqueTopics(results.filter((result) => !result.isCorrect).map((result) => result.topic));

  if (weaknesses.length === 0) {
    return {
      strengths: strengths.slice(0, 4),
      weaknesses: [],
      insight:
        "You showed consistent control across the tested topics. Keep the momentum by reviewing the explanations and moving into the next study step.",
    };
  }

  return {
    strengths: strengths.slice(0, 4),
    weaknesses: weaknesses.slice(0, 4),
    insight: `Your stronger areas are ${formatList(strengths.slice(0, 3)) || "the questions you answered correctly"}. The next lesson plan should focus on ${formatList(weaknesses.slice(0, 3))}, because those misses are the clearest gaps to close before the next attempt.`,
  };
}

function uniqueTopics(topics: string[]) {
  return Array.from(new Set(topics.filter(Boolean)));
}

function formatList(items: string[]) {
  if (items.length === 0) {
    return "";
  }

  if (items.length === 1) {
    return items[0] ?? "";
  }

  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
