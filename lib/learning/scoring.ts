export const PASS_MARK = 80;

export type AnswerOutcome = {
  topic: string;
  isCorrect: boolean;
};

export type KnowledgeGap = {
  topic: string;
  misses: number;
  confidence: "low" | "medium";
};

export function calculateScore(correctAnswers: number, totalAnswers: number) {
  if (totalAnswers <= 0) {
    return 0;
  }

  return Math.round((correctAnswers / totalAnswers) * 100);
}

export function hasPassed(correctAnswers: number, totalAnswers: number) {
  return calculateScore(correctAnswers, totalAnswers) >= PASS_MARK;
}

export function aggregateKnowledgeGaps(outcomes: AnswerOutcome[]) {
  const missesByTopic = new Map<string, number>();

  for (const outcome of outcomes) {
    if (outcome.isCorrect) {
      continue;
    }

    missesByTopic.set(outcome.topic, (missesByTopic.get(outcome.topic) ?? 0) + 1);
  }

  return Array.from(missesByTopic.entries())
    .map(([topic, misses]) => ({
      topic,
      misses,
      confidence: misses >= 2 ? "low" : "medium",
    }) satisfies KnowledgeGap)
    .sort((a, b) => b.misses - a.misses || a.topic.localeCompare(b.topic));
}

export function createRemediationFocus(gaps: KnowledgeGap[], limit = 3) {
  return [...gaps]
    .sort((a, b) => b.misses - a.misses || a.topic.localeCompare(b.topic))
    .slice(0, limit)
    .map((gap) => gap.topic);
}
