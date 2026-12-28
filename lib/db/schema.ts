import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  status: text("status").notNull(),
  summary: text("summary"),
  error: text("error"),
  createdAt: text("created_at").notNull(),
});

export const documentChunks = sqliteTable("document_chunks", {
  id: text("id").primaryKey(),
  documentId: text("document_id").notNull(),
  chunkIndex: integer("chunk_index").notNull(),
  content: text("content").notNull(),
  embedding: text("embedding").notNull(),
});

export const courses = sqliteTable("courses", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  status: text("status").notNull(),
  passMark: integer("pass_mark").notNull(),
  createdAt: text("created_at").notNull(),
});

export const questions = sqliteTable("questions", {
  id: text("id").primaryKey(),
  courseId: text("course_id").notNull(),
  kind: text("kind").notNull(),
  moduleId: text("module_id"),
  prompt: text("prompt").notNull(),
  options: text("options").notNull(),
  correctOptionIndex: integer("correct_option_index").notNull(),
  topic: text("topic").notNull(),
  explanation: text("explanation").notNull(),
  createdAt: text("created_at").notNull(),
});

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  questionId: text("question_id").notNull(),
  selectedOptionIndex: integer("selected_option_index").notNull(),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull(),
  explanation: text("explanation").notNull(),
  topic: text("topic").notNull(),
  createdAt: text("created_at").notNull(),
});

export const lessonPlans = sqliteTable("lesson_plans", {
  id: text("id").primaryKey(),
  courseId: text("course_id").notNull(),
  title: text("title").notNull(),
  focus: text("focus").notNull(),
  createdAt: text("created_at").notNull(),
});

export const lessonModules = sqliteTable("lesson_modules", {
  id: text("id").primaryKey(),
  planId: text("plan_id").notNull(),
  courseId: text("course_id").notNull(),
  title: text("title").notNull(),
  objective: text("objective").notNull(),
  expectations: text("expectations").notNull(),
  content: text("content").notNull(),
  orderIndex: integer("order_index").notNull(),
  status: text("status").notNull(),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  completed: integer("completed", { mode: "boolean" }).notNull(),
});

export const moduleLessons = sqliteTable("module_lessons", {
  id: text("id").primaryKey(),
  moduleId: text("module_id").notNull(),
  courseId: text("course_id").notNull(),
  title: text("title").notNull(),
  expectations: text("expectations").notNull(),
  content: text("content").notNull(),
  orderIndex: integer("order_index").notNull(),
  status: text("status").notNull(),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
});
