export type DocumentStatus = "processing" | "ready" | "failed";

export type StudyDocument = {
  id: string;
  name: string;
  type: string;
  status: DocumentStatus;
  summary: string | null;
  error: string | null;
  createdAt: string;
};

export type KnowledgeChunk = {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
};

export type Course = {
  id: string;
  title: string;
  status: "ready" | "learning" | "passed" | "remediation";
  passMark: number;
  createdAt: string;
};

export type QuestionKind = "pretest" | "practice" | "final";

export type Question = {
  id: string;
  courseId: string;
  kind: QuestionKind;
  moduleId: string | null;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  topic: string;
  explanation: string;
  createdAt: string;
};

export type AnswerResult = {
  id: string;
  questionId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  explanation: string;
  topic: string;
  createdAt: string;
};

export type LessonPlan = {
  id: string;
  courseId: string;
  title: string;
  focus: string[];
  createdAt: string;
};

export type LessonModule = {
  id: string;
  planId: string;
  courseId: string;
  title: string;
  objective: string;
  expectations: string;
  content: string;
  orderIndex: number;
  status: "not_started" | "in_progress" | "completed";
  startedAt: string | null;
  completedAt: string | null;
  completed: boolean;
};

export type ModuleLesson = {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  expectations: string;
  content: string;
  orderIndex: number;
  status: "not_started" | "in_progress" | "completed";
  startedAt: string | null;
  completedAt: string | null;
};

export type AppSnapshot = {
  documents: StudyDocument[];
  course: Course | null;
  chunks: KnowledgeChunk[];
  pretest: Question[];
  practice: Question[];
  finalTest: Question[];
  answers: AnswerResult[];
  lessonPlan: LessonPlan | null;
  modules: LessonModule[];
  lessons: ModuleLesson[];
};
