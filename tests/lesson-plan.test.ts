import { describe, expect, it } from "vitest";
import { lessonPlanSchema } from "@/lib/ai/provider";

const validPlan = {
  title: "Recovery plan",
  focus: ["Ethics"],
  modules: [
    {
      title: "Ethical foundations",
      objective: "• Define ethical AI principles\n• Explain privacy obligations",
      expectations: "Read each lesson fully, note key terms, and be ready to apply concepts in practice.",
      content:
        "This module introduces ethical AI principles and privacy obligations. The lessons build from definitions to applied scenarios using examples from the source material.",
      lessons: [
        {
          title: "Human dignity",
          expectations:
            "By the end of this lesson, you will be able to define human dignity in AI contexts and identify three privacy safeguards.",
          content:
            "Human dignity is a foundational principle in ethical AI. It requires that automated systems respect the inherent worth of every person and avoid treatment that reduces individuals to data points or risk scores without justification. Privacy protection requires organisations to collect only necessary data, secure it against unauthorised access, and give individuals meaningful control over how their information is used. In Zimbabwe and similar contexts, public-sector AI deployments must align with constitutional protections and sector-specific regulations governing personal data.",
        },
        {
          title: "Accountability",
          expectations:
            "By the end of this lesson, you will be able to explain accountability mechanisms for AI decisions.",
          content:
            "Accountability in AI means that organisations can explain, audit, and correct automated decisions. Effective accountability requires documented model purposes, training data provenance, and human oversight for high-impact outcomes. When an algorithm affects access to services, employment, or credit, affected people need a clear path to challenge errors. Regular impact assessments help teams identify bias, security gaps, and compliance risks before deployment rather than after harm occurs.",
        },
      ],
    },
    {
      title: "Applied practice",
      objective: "• Apply ethical frameworks\n• Evaluate trade-offs",
      expectations: "Complete both lessons and reflect on how concepts connect to the source material.",
      content:
        "This module moves from theory to practice. Each lesson presents scenarios that require weighing benefits, risks, and stakeholder interests.",
      lessons: [
        {
          title: "Scenario analysis",
          expectations:
            "By the end of this lesson, you will be able to analyse an AI ethics scenario using a structured framework.",
          content:
            "Scenario analysis begins by stating the decision context: who is affected, what data is used, and what outcome the system produces. Next, map the scenario against ethical principles such as fairness, transparency, and proportionality. Identify stakeholders with the most exposure to harm and document mitigations such as consent processes, appeal channels, or model retraining triggers. Strong analysis connects each recommendation to evidence from policy guidance and the uploaded study material rather than generic platitudes.",
        },
      ],
    },
  ],
};

describe("lessonPlanSchema", () => {
  it("accepts plans with expectations and reading-style lesson content", () => {
    expect(() => lessonPlanSchema.parse(validPlan)).not.toThrow();
  });

  it("rejects lesson content shorter than 400 characters", () => {
    expect(() =>
      lessonPlanSchema.parse({
        ...validPlan,
        modules: [
          {
            ...validPlan.modules[0],
            lessons: [
              {
                title: "Too short",
                expectations: "By the end of this lesson, you will be able to define the topic.",
                content: "This lesson explores the topic briefly.",
              },
            ],
          },
          validPlan.modules[1],
        ],
      }),
    ).toThrow();
  });

  it("rejects lesson expectations shorter than 40 characters", () => {
    expect(() =>
      lessonPlanSchema.parse({
        ...validPlan,
        modules: [
          {
            ...validPlan.modules[0],
            lessons: [
              {
                title: "Missing expectations",
                expectations: "Learn the topic.",
                content: validPlan.modules[0].lessons[0].content,
              },
            ],
          },
          validPlan.modules[1],
        ],
      }),
    ).toThrow();
  });
});
