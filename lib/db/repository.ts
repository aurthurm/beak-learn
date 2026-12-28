import { nanoid } from "nanoid";
import { PASS_MARK } from "@/lib/learning/scoring";
import type {
  AnswerResult,
  AppSnapshot,
  Course,
  KnowledgeChunk,
  LessonModule,
  LessonPlan,
  ModuleLesson,
  Question,
  QuestionKind,
  StudyDocument,
} from "@/lib/study/types";
import { ensureSchema, getSqlite } from "./client";

const sql = getSqlite();

function now() {
  return new Date().toISOString();
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) {
    return fallback;
  }

  return JSON.parse(value) as T;
}

export function initializeStore() {
  ensureSchema();
}

export function createDocument(input: Pick<StudyDocument, "name" | "type">) {
  initializeStore();
  const document: StudyDocument = {
    id: nanoid(),
    name: input.name,
    type: input.type,
    status: "processing",
    summary: null,
    error: null,
    createdAt: now(),
  };

  sql
    .prepare(
      "INSERT INTO documents (id, name, type, status, summary, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      document.id,
      document.name,
      document.type,
      document.status,
      document.summary,
      document.error,
      document.createdAt,
    );

  return document;
}

export function setDocumentReady(documentId: string, summary: string) {
  initializeStore();
  sql
    .prepare("UPDATE documents SET status = 'ready', summary = ?, error = NULL WHERE id = ?")
    .run(summary, documentId);
}

export function setDocumentFailed(documentId: string, error: string) {
  initializeStore();
  sql
    .prepare("UPDATE documents SET status = 'failed', error = ? WHERE id = ?")
    .run(error, documentId);
}

export function createOrGetCourse(title: string) {
  initializeStore();
  const existing = sql
    .prepare("SELECT * FROM courses ORDER BY created_at DESC LIMIT 1")
    .get() as CourseRow | undefined;

  if (existing) {
    return mapCourse(existing);
  }

  const course: Course = {
    id: nanoid(),
    title,
    status: "ready",
    passMark: PASS_MARK,
    createdAt: now(),
  };

  sql
    .prepare(
      "INSERT INTO courses (id, title, status, pass_mark, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(course.id, course.title, course.status, course.passMark, course.createdAt);

  return course;
}

export function updateCourseStatus(courseId: string, status: Course["status"]) {
  initializeStore();
  sql.prepare("UPDATE courses SET status = ? WHERE id = ?").run(status, courseId);
}

export function saveChunks(chunks: Omit<KnowledgeChunk, "id">[]) {
  initializeStore();
  const insert = sql.prepare(
    "INSERT INTO document_chunks (id, document_id, chunk_index, content, embedding) VALUES (?, ?, ?, ?, ?)",
  );

  for (const chunk of chunks) {
    insert.run(
      nanoid(),
      chunk.documentId,
      chunk.chunkIndex,
      chunk.content,
      JSON.stringify(chunk.embedding),
    );
  }
}

export function getChunks() {
  initializeStore();
  const rows = sql
    .prepare("SELECT * FROM document_chunks ORDER BY chunk_index ASC")
    .all() as ChunkRow[];

  return rows.map(mapChunk);
}

export function saveQuestions(input: {
  courseId: string;
  kind: QuestionKind;
  moduleId?: string | null;
  questions: Omit<Question, "id" | "courseId" | "kind" | "moduleId" | "createdAt">[];
}) {
  initializeStore();
  deleteAnswersForQuestionKind(input.courseId, input.kind);
  sql.prepare("DELETE FROM questions WHERE course_id = ? AND kind = ?").run(input.courseId, input.kind);
  const insert = sql.prepare(
    `INSERT INTO questions
      (id, course_id, kind, module_id, prompt, options, correct_option_index, topic, explanation, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  return input.questions.map((question) => {
    const saved: Question = {
      ...question,
      id: nanoid(),
      courseId: input.courseId,
      kind: input.kind,
      moduleId: input.moduleId ?? null,
      createdAt: now(),
    };

    insert.run(
      saved.id,
      saved.courseId,
      saved.kind,
      saved.moduleId,
      saved.prompt,
      JSON.stringify(saved.options),
      saved.correctOptionIndex,
      saved.topic,
      saved.explanation,
      saved.createdAt,
    );

    return saved;
  });
}

export function getQuestion(questionId: string) {
  initializeStore();
  const row = sql.prepare("SELECT * FROM questions WHERE id = ?").get(questionId) as
    | QuestionRow
    | undefined;
  return row ? mapQuestion(row) : null;
}

export function getQuestionsByKind(courseId: string, kind: QuestionKind) {
  initializeStore();
  const rows = sql
    .prepare("SELECT * FROM questions WHERE course_id = ? AND kind = ? ORDER BY created_at ASC")
    .all(courseId, kind) as QuestionRow[];

  return rows.map(mapQuestion);
}

export function deleteAnswersForQuestionKind(courseId: string, kind: QuestionKind) {
  initializeStore();
  const questions = getQuestionsByKind(courseId, kind);
  const deleteAnswer = sql.prepare("DELETE FROM answers WHERE question_id = ?");

  const transaction = sql.transaction(() => {
    for (const question of questions) {
      deleteAnswer.run(question.id);
    }
  });

  transaction();
  return questions.length;
}

export function saveAnswer(input: Omit<AnswerResult, "id" | "createdAt">) {
  initializeStore();
  const answer: AnswerResult = {
    ...input,
    id: nanoid(),
    createdAt: now(),
  };

  sql
    .prepare(
      `INSERT INTO answers
        (id, question_id, selected_option_index, is_correct, explanation, topic, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      answer.id,
      answer.questionId,
      answer.selectedOptionIndex,
      answer.isCorrect ? 1 : 0,
      answer.explanation,
      answer.topic,
      answer.createdAt,
    );

  return answer;
}

export function replaceAnswersForQuestions(inputs: Omit<AnswerResult, "id" | "createdAt">[]) {
  initializeStore();

  if (inputs.length === 0) {
    return [];
  }

  const deleteAnswer = sql.prepare("DELETE FROM answers WHERE question_id = ?");
  const insertAnswer = sql.prepare(
    `INSERT INTO answers
      (id, question_id, selected_option_index, is_correct, explanation, topic, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  const saved: AnswerResult[] = [];
  const transaction = sql.transaction(() => {
    for (const input of inputs) {
      deleteAnswer.run(input.questionId);
      const answer: AnswerResult = {
        ...input,
        id: nanoid(),
        createdAt: now(),
      };
      insertAnswer.run(
        answer.id,
        answer.questionId,
        answer.selectedOptionIndex,
        answer.isCorrect ? 1 : 0,
        answer.explanation,
        answer.topic,
        answer.createdAt,
      );
      saved.push(answer);
    }
  });

  transaction();
  return saved;
}

export function saveLessonPlan(input: {
  courseId: string;
  title: string;
  focus: string[];
  modules: (Omit<
    LessonModule,
    "id" | "planId" | "courseId" | "status" | "startedAt" | "completedAt" | "completed"
  > & {
    lessons: Omit<ModuleLesson, "id" | "moduleId" | "courseId" | "status" | "startedAt" | "completedAt">[];
  })[];
}) {
  initializeStore();
  sql.prepare("DELETE FROM module_lessons WHERE course_id = ?").run(input.courseId);
  sql.prepare("DELETE FROM lesson_modules WHERE course_id = ?").run(input.courseId);
  sql.prepare("DELETE FROM lesson_plans WHERE course_id = ?").run(input.courseId);

  const plan: LessonPlan = {
    id: nanoid(),
    courseId: input.courseId,
    title: input.title,
    focus: input.focus,
    createdAt: now(),
  };

  sql
    .prepare(
      "INSERT INTO lesson_plans (id, course_id, title, focus, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(plan.id, plan.courseId, plan.title, JSON.stringify(plan.focus), plan.createdAt);

  const insertModule = sql.prepare(
    `INSERT INTO lesson_modules
      (id, plan_id, course_id, title, objective, expectations, content, order_index, status, started_at, completed_at, completed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const modules = input.modules.map((module) => {
    const { lessons, ...moduleInput } = module;
    const saved: LessonModule = {
      ...moduleInput,
      id: nanoid(),
      planId: plan.id,
      courseId: input.courseId,
      status: "not_started",
      startedAt: null,
      completedAt: null,
      completed: false,
    };

    insertModule.run(
      saved.id,
      saved.planId,
      saved.courseId,
      saved.title,
      saved.objective,
      saved.expectations,
      saved.content,
      saved.orderIndex,
      saved.status,
      saved.startedAt,
      saved.completedAt,
      saved.completed ? 1 : 0,
    );

    const insertLesson = sql.prepare(
      `INSERT INTO module_lessons
        (id, module_id, course_id, title, expectations, content, order_index, status, started_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const lesson of lessons) {
      insertLesson.run(
        nanoid(),
        saved.id,
        saved.courseId,
        lesson.title,
        lesson.expectations,
        lesson.content,
        lesson.orderIndex,
        "not_started",
        null,
        null,
      );
    }

    return saved;
  });

  return { plan, modules };
}

export function markLessonComplete(lessonId: string) {
  initializeStore();
  const timestamp = now();
  sql
    .prepare(
      `UPDATE module_lessons
       SET status = 'completed',
           started_at = COALESCE(started_at, ?),
           completed_at = COALESCE(completed_at, ?)
       WHERE id = ?`,
    )
    .run(timestamp, timestamp, lessonId);
}

export function markLessonStarted(lessonId: string) {
  initializeStore();
  sql
    .prepare(
      `UPDATE module_lessons
       SET status = CASE WHEN status = 'completed' THEN status ELSE 'in_progress' END,
           started_at = COALESCE(started_at, ?)
       WHERE id = ?`,
    )
    .run(now(), lessonId);
}

export function markModuleStarted(moduleId: string) {
  initializeStore();
  sql
    .prepare(
      `UPDATE lesson_modules
       SET status = CASE WHEN status = 'completed' THEN status ELSE 'in_progress' END,
           started_at = COALESCE(started_at, ?)
       WHERE id = ?`,
    )
    .run(now(), moduleId);
}

export function markModuleComplete(moduleId: string) {
  initializeStore();
  const timestamp = now();
  sql
    .prepare(
      `UPDATE lesson_modules
       SET completed = 1,
           status = 'completed',
           started_at = COALESCE(started_at, ?),
           completed_at = COALESCE(completed_at, ?)
       WHERE id = ?`,
    )
    .run(timestamp, timestamp, moduleId);
}

export function clearKnowledgeBase() {
  initializeStore();

  const transaction = sql.transaction(() => {
    sql.prepare("DELETE FROM answers").run();
    sql.prepare("DELETE FROM questions").run();
    sql.prepare("DELETE FROM module_lessons").run();
    sql.prepare("DELETE FROM lesson_modules").run();
    sql.prepare("DELETE FROM lesson_plans").run();
    sql.prepare("DELETE FROM courses").run();
    sql.prepare("DELETE FROM document_chunks").run();
    sql.prepare("DELETE FROM documents").run();
  });

  transaction();
}

export function getSnapshot(): AppSnapshot {
  initializeStore();
  const documents = (sql
    .prepare("SELECT * FROM documents ORDER BY created_at DESC")
    .all() as DocumentRow[]).map(mapDocument);
  const courses = (sql
    .prepare("SELECT * FROM courses ORDER BY created_at DESC")
    .all() as CourseRow[]).map(mapCourse);
  const course = courses[0] ?? null;
  const questions = course
    ? ((sql
        .prepare("SELECT * FROM questions WHERE course_id = ? ORDER BY created_at ASC")
        .all(course.id) as QuestionRow[]).map(mapQuestion))
    : [];
  const answers = (sql
    .prepare("SELECT * FROM answers ORDER BY created_at ASC")
    .all() as AnswerRow[]).map(mapAnswer);
  const planRow = course
    ? (sql
        .prepare("SELECT * FROM lesson_plans WHERE course_id = ? ORDER BY created_at DESC LIMIT 1")
        .get(course.id) as LessonPlanRow | undefined)
    : undefined;
  const modules = course
    ? ((sql
        .prepare("SELECT * FROM lesson_modules WHERE course_id = ? ORDER BY order_index ASC")
        .all(course.id) as LessonModuleRow[]).map(mapModule))
    : [];
  const lessons = course
    ? ((sql
        .prepare("SELECT * FROM module_lessons WHERE course_id = ? ORDER BY module_id ASC, order_index ASC")
        .all(course.id) as ModuleLessonRow[]).map(mapLesson))
    : [];

  return {
    documents,
    course,
    chunks: getChunks(),
    pretest: questions.filter((question) => question.kind === "pretest"),
    practice: questions.filter((question) => question.kind === "practice"),
    finalTest: questions.filter((question) => question.kind === "final"),
    answers,
    lessonPlan: planRow ? mapLessonPlan(planRow) : null,
    modules,
    lessons,
  };
}

type DocumentRow = {
  id: string;
  name: string;
  type: string;
  status: StudyDocument["status"];
  summary: string | null;
  error: string | null;
  created_at: string;
};

type ChunkRow = {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  embedding: string;
};

type CourseRow = {
  id: string;
  title: string;
  status: Course["status"];
  pass_mark: number;
  created_at: string;
};

type QuestionRow = {
  id: string;
  course_id: string;
  kind: QuestionKind;
  module_id: string | null;
  prompt: string;
  options: string;
  correct_option_index: number;
  topic: string;
  explanation: string;
  created_at: string;
};

type AnswerRow = {
  id: string;
  question_id: string;
  selected_option_index: number;
  is_correct: number;
  explanation: string;
  topic: string;
  created_at: string;
};

type LessonPlanRow = {
  id: string;
  course_id: string;
  title: string;
  focus: string;
  created_at: string;
};

type LessonModuleRow = {
  id: string;
  plan_id: string;
  course_id: string;
  title: string;
  objective: string;
  expectations: string;
  content: string;
  order_index: number;
  status: LessonModule["status"] | null;
  started_at: string | null;
  completed_at: string | null;
  completed: number;
};

type ModuleLessonRow = {
  id: string;
  module_id: string;
  course_id: string;
  title: string;
  expectations: string;
  content: string;
  order_index: number;
  status: ModuleLesson["status"];
  started_at: string | null;
  completed_at: string | null;
};

function mapDocument(row: DocumentRow): StudyDocument {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    status: row.status,
    summary: row.summary,
    error: row.error,
    createdAt: row.created_at,
  };
}

function mapChunk(row: ChunkRow): KnowledgeChunk {
  return {
    id: row.id,
    documentId: row.document_id,
    chunkIndex: row.chunk_index,
    content: row.content,
    embedding: parseJson<number[]>(row.embedding, []),
  };
}

function mapCourse(row: CourseRow): Course {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    passMark: row.pass_mark,
    createdAt: row.created_at,
  };
}

function mapQuestion(row: QuestionRow): Question {
  return {
    id: row.id,
    courseId: row.course_id,
    kind: row.kind,
    moduleId: row.module_id,
    prompt: row.prompt,
    options: parseJson<string[]>(row.options, []),
    correctOptionIndex: row.correct_option_index,
    topic: row.topic,
    explanation: row.explanation,
    createdAt: row.created_at,
  };
}

function mapAnswer(row: AnswerRow): AnswerResult {
  return {
    id: row.id,
    questionId: row.question_id,
    selectedOptionIndex: row.selected_option_index,
    isCorrect: Boolean(row.is_correct),
    explanation: row.explanation,
    topic: row.topic,
    createdAt: row.created_at,
  };
}

function mapLessonPlan(row: LessonPlanRow): LessonPlan {
  return {
    id: row.id,
    courseId: row.course_id,
    title: row.title,
    focus: parseJson<string[]>(row.focus, []),
    createdAt: row.created_at,
  };
}

function mapModule(row: LessonModuleRow): LessonModule {
  return {
    id: row.id,
    planId: row.plan_id,
    courseId: row.course_id,
    title: row.title,
    objective: row.objective,
    expectations: row.expectations ?? "",
    content: row.content,
    orderIndex: row.order_index,
    status: row.completed ? "completed" : row.status ?? "not_started",
    startedAt: row.started_at,
    completedAt: row.completed_at,
    completed: Boolean(row.completed),
  };
}

function mapLesson(row: ModuleLessonRow): ModuleLesson {
  return {
    id: row.id,
    moduleId: row.module_id,
    courseId: row.course_id,
    title: row.title,
    expectations: row.expectations ?? "",
    content: row.content,
    orderIndex: row.order_index,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}
