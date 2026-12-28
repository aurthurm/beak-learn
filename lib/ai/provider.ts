import OpenAI from "openai";
import { z } from "zod";
import type { KnowledgeChunk, LessonModule, Question } from "@/lib/study/types";

const questionSchema = z.object({
  prompt: z.string().min(8),
  options: z.array(z.string().min(1)).length(4),
  correctOptionIndex: z.number().int().min(0).max(3),
  topic: z.string().min(1),
  explanation: z.string().min(8),
});

const questionsSchema = z.object({
  questions: z.array(questionSchema).min(3).max(10),
});

const lessonPlanSchema = z.object({
  title: z.string().min(3),
  focus: z.array(z.string().min(1)).min(1).max(5),
  modules: z
    .array(
      z.object({
        title: z.string().min(3),
        objective: z.string().min(8),
        expectations: z.string().min(40),
        content: z.string().min(40),
        lessons: z
          .array(
            z.object({
              title: z.string().min(3),
              expectations: z.string().min(40),
              content: z.string().min(400),
            }),
          )
          .min(1)
          .max(6),
      }),
    )
    .min(2)
    .max(5),
});

export { lessonPlanSchema };

const answerSchema = z.object({
  explanation: z.string().min(8),
});

export type GeneratedQuestion = z.infer<typeof questionSchema>;

function getClient() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is missing. Add it to .env before using AI actions.");
  }

  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function generationModel() {
  return process.env.OPENAI_GENERATION_MODEL ?? "gpt-4.1-mini";
}

function embeddingModel() {
  return process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";
}

function webSearchModel() {
  return process.env.OPENAI_WEB_SEARCH_MODEL ?? generationModel();
}

function sourceBrief(chunks: KnowledgeChunk[], maxChars = 9000) {
  return chunks
    .slice(0, 10)
    .map((chunk, index) => `Source ${index + 1}:\n${chunk.content}`)
    .join("\n\n")
    .slice(0, maxChars);
}

async function generateJson<T>(
  system: string,
  user: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const completion = await getClient().chat.completions.create({
    model: generationModel(),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });

  const content = completion.choices[0]?.message.content;
  if (!content) {
    throw new Error("OpenAI returned an empty response.");
  }

  return schema.parse(JSON.parse(content));
}

export async function embedTexts(texts: string[]) {
  if (texts.length === 0) {
    return [];
  }

  const response = await getClient().embeddings.create({
    model: embeddingModel(),
    input: texts,
  });

  return response.data.map((item) => item.embedding);
}

export async function generatePretest(chunks: KnowledgeChunk[]) {
  const result = await generateJson(
    "You create diagnostic multiple-choice pretests from study material. Return only JSON.",
    `Create 6 questions from these sources. JSON shape: {"questions":[{"prompt":"...","options":["A","B","C","D"],"correctOptionIndex":0,"topic":"...","explanation":"..."}]}.\n\n${sourceBrief(chunks)}`,
    questionsSchema,
  );

  return result.questions;
}

export async function generatePracticeQuestions(module: LessonModule, gaps: string[]) {
  const result = await generateJson(
    "You create short practice questions for a learner. Return only JSON.",
    `Create 4 practice questions for this lesson module. Focus gaps: ${gaps.join(", ") || "general review"}.\n\nTitle: ${module.title}\nObjective: ${module.objective}\nContent:\n${module.content}\n\nReturn {"questions":[...]}.`,
    questionsSchema,
  );

  return result.questions;
}

export async function generateFinalTest(chunks: KnowledgeChunk[]) {
  const result = await generateJson(
    "You create final mastery tests from study material. Return only JSON.",
    `Create 8 final test questions covering these sources. Return {"questions":[...]}.\n\n${sourceBrief(chunks)}`,
    questionsSchema,
  );

  return result.questions;
}

export async function explainAnswer(question: Question, selectedOptionIndex: number) {
  const selected = question.options[selectedOptionIndex] ?? "No answer selected";
  const correct = question.options[question.correctOptionIndex] ?? "Unknown";
  const result = await generateJson(
    "You explain quiz answers in two concise sentences. Return only JSON.",
    `Question: ${question.prompt}\nSelected answer: ${selected}\nCorrect answer: ${correct}\nTopic: ${question.topic}\nBase explanation: ${question.explanation}\n\nReturn {"explanation":"..."}.`,
    answerSchema,
  );

  return result.explanation;
}

export async function generateLessonPlan(input: {
  chunks: KnowledgeChunk[];
  gaps: string[];
}) {
  const prompt = `Create a module-by-module lesson plan. The uploaded document is the original guide and must stay central. Use web search only to enrich explanations, add current/public examples, and clarify concepts.
Focus first on these gaps: ${input.gaps.join(", ") || "general foundations"}.
Each module must include 2-4 lessons.

Field contracts (each field has a distinct role — do not repeat the same text across fields):
- Module "objective": 2-4 measurable learning goals as bullet points (e.g. "• Define X\\n• Explain Y"). Do not start with "To understand..."
- Module "expectations": what students must do across the module (read fully, reflect, apply, complete lessons). At least 40 characters.
- Module "content": brief overview tying lessons together (80-200 words). Not lesson body text.
- Lesson "expectations": "By the end of this lesson, you will be able to..." outcomes. At least 40 characters.
- Lesson "content": substantive reading material — definitions, explanations, examples, Zimbabwe-context where relevant. At least 400 characters. FORBIDDEN in lesson content: meta phrases like "This lesson explores", "Students will learn", "In this lesson we will".

Return JSON only with shape:
{"title":"...","focus":["..."],"modules":[{"title":"...","objective":"• ...\\n• ...","expectations":"...","content":"module overview...","lessons":[{"title":"...","expectations":"By the end of this lesson, you will be able to...","content":"Human dignity is a foundational principle...\\n\\nPrivacy protection requires..."}]}]}

Uploaded source context:
${sourceBrief(input.chunks)}`;

  try {
    const response = await getClient().responses.create({
      model: webSearchModel(),
      tools: [{ type: "web_search" }],
      input: [
        {
          role: "system",
          content:
            "You create comprehensive personalized lessons. Return only valid JSON and do not include markdown fences.",
        },
        { role: "user", content: prompt },
      ],
    } as Parameters<ReturnType<typeof getClient>["responses"]["create"]>[0]);
    const outputText = (response as { output_text: string }).output_text;
    return lessonPlanSchema.parse(JSON.parse(outputText));
  } catch {
    return generateJson(
      "You create personalized lesson plans from missed topics and source material. Return only JSON.",
      prompt,
      lessonPlanSchema,
    );
  }
}

export function fallbackQuestions(kind: "pretest" | "practice" | "final", chunks: KnowledgeChunk[]) {
  const source = chunks[0]?.content ?? "the uploaded study material";
  return [
    {
      prompt: `What is the main idea in this material: ${source.slice(0, 120)}...?`,
      options: [
        "The central concept described in the source",
        "An unrelated historical event",
        "A random calculation with no context",
        "A formatting detail only",
      ],
      correctOptionIndex: 0,
      topic: kind === "final" ? "Final review" : "Foundations",
      explanation: "The answer should reflect the core concept described in the source material.",
    },
    {
      prompt: "Which study action best improves understanding after a missed question?",
      options: [
        "Review the relevant source and practice a similar question",
        "Skip the topic entirely",
        "Memorize only the option letters",
        "Ignore explanations",
      ],
      correctOptionIndex: 0,
      topic: "Study strategy",
      explanation: "Reviewing the source and practicing a related item closes the knowledge gap.",
    },
    {
      prompt: "What should a lesson plan focus on after a low score?",
      options: [
        "The topics connected to incorrect answers",
        "Only the topics already mastered",
        "Unrelated material",
        "The shortest words in the document",
      ],
      correctOptionIndex: 0,
      topic: "Remediation",
      explanation: "A remediation plan should target the weak topics shown by incorrect answers.",
    },
  ];
}
