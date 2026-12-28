import { describe, expect, it } from "vitest";
import {
  aggregateKnowledgeGaps,
  calculateScore,
  createRemediationFocus,
  hasPassed,
} from "@/lib/learning/scoring";

describe("learning scoring", () => {
  it("requires 80 percent to pass", () => {
    expect(hasPassed(4, 5)).toBe(true);
    expect(hasPassed(3, 5)).toBe(false);
  });

  it("calculates rounded percentage scores", () => {
    expect(calculateScore(7, 9)).toBe(78);
    expect(calculateScore(0, 0)).toBe(0);
  });

  it("aggregates incorrect answers into ranked knowledge gaps", () => {
    const gaps = aggregateKnowledgeGaps([
      { topic: "Cell division", isCorrect: false },
      { topic: "Cell division", isCorrect: false },
      { topic: "Photosynthesis", isCorrect: true },
      { topic: "Osmosis", isCorrect: false },
    ]);

    expect(gaps).toEqual([
      { topic: "Cell division", misses: 2, confidence: "low" },
      { topic: "Osmosis", misses: 1, confidence: "medium" },
    ]);
  });

  it("creates remediation focus from the weakest topics", () => {
    const focus = createRemediationFocus(
      [
        { topic: "A", misses: 1, confidence: "medium" },
        { topic: "B", misses: 3, confidence: "low" },
        { topic: "C", misses: 2, confidence: "low" },
        { topic: "D", misses: 1, confidence: "medium" },
      ],
      2,
    );

    expect(focus).toEqual(["B", "C"]);
  });
});
