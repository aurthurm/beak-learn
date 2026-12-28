import { NextResponse } from "next/server";
import { embedTexts } from "@/lib/ai/provider";
import {
  createDocument,
  createOrGetCourse,
  getSnapshot,
  saveChunks,
  setDocumentFailed,
  setDocumentReady,
} from "@/lib/db/repository";
import { chunkText } from "@/lib/ingestion/chunking";
import { extractTextFromFile, summarizeText } from "@/lib/ingestion/extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }

  const document = createDocument({ name: file.name, type: file.type || "application/octet-stream" });

  try {
    const text = await extractTextFromFile(file);
    const chunks = chunkText(document.id, text);

    if (chunks.length === 0) {
      throw new Error("No readable text was found in this file.");
    }

    const embeddings = await embedTexts(chunks.map((chunk) => chunk.content));
    saveChunks(
      chunks.map((chunk, index) => ({
        ...chunk,
        embedding: embeddings[index] ?? [],
      })),
    );
    setDocumentReady(document.id, summarizeText(text));
    createOrGetCourse("Personal study course");

    return NextResponse.json(getSnapshot());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    setDocumentFailed(document.id, message);
    return NextResponse.json({ error: message, snapshot: getSnapshot() }, { status: 500 });
  }
}
