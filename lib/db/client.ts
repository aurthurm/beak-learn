import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const defaultDbPath = path.join(process.cwd(), "data", "beak-learn.sqlite");

function getDatabasePath() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return defaultDbPath;
  }

  return url.startsWith("file:") ? url.slice("file:".length) : url;
}

const dbPath = getDatabasePath();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

export function getSqlite() {
  return sqlite;
}

export function ensureSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT,
      error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      embedding TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      pass_mark INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      module_id TEXT,
      prompt TEXT NOT NULL,
      options TEXT NOT NULL,
      correct_option_index INTEGER NOT NULL,
      topic TEXT NOT NULL,
      explanation TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS answers (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      selected_option_index INTEGER NOT NULL,
      is_correct INTEGER NOT NULL,
      explanation TEXT NOT NULL,
      topic TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_plans (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL,
      title TEXT NOT NULL,
      focus TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_modules (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      course_id TEXT NOT NULL,
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      expectations TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_started',
      started_at TEXT,
      completed_at TEXT,
      completed INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS module_lessons (
      id TEXT PRIMARY KEY,
      module_id TEXT NOT NULL,
      course_id TEXT NOT NULL,
      title TEXT NOT NULL,
      expectations TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_started',
      started_at TEXT,
      completed_at TEXT
    );
  `);

  const columns = sqlite.prepare("PRAGMA table_info(lesson_modules)").all() as { name: string }[];
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("status")) {
    sqlite.exec("ALTER TABLE lesson_modules ADD COLUMN status TEXT NOT NULL DEFAULT 'not_started'");
  }
  if (!columnNames.has("started_at")) {
    sqlite.exec("ALTER TABLE lesson_modules ADD COLUMN started_at TEXT");
  }
  if (!columnNames.has("completed_at")) {
    sqlite.exec("ALTER TABLE lesson_modules ADD COLUMN completed_at TEXT");
  }
  if (!columnNames.has("expectations")) {
    sqlite.exec("ALTER TABLE lesson_modules ADD COLUMN expectations TEXT NOT NULL DEFAULT ''");
  }

  const lessonColumns = sqlite.prepare("PRAGMA table_info(module_lessons)").all() as { name: string }[];
  const lessonColumnNames = new Set(lessonColumns.map((column) => column.name));

  if (!lessonColumnNames.has("expectations")) {
    sqlite.exec("ALTER TABLE module_lessons ADD COLUMN expectations TEXT NOT NULL DEFAULT ''");
  }

  sqlite.exec(`
    UPDATE lesson_modules
    SET status = CASE WHEN completed = 1 THEN 'completed' ELSE status END,
        completed_at = CASE WHEN completed = 1 AND completed_at IS NULL THEN datetime('now') ELSE completed_at END
    WHERE status IS NULL OR status = 'not_started' OR completed = 1;
  `);
}
