export type TextChunk = {
  documentId: string;
  content: string;
  chunkIndex: number;
};

export type ChunkOptions = {
  maxWords?: number;
  overlapWords?: number;
};

const DEFAULT_MAX_WORDS = 180;
const DEFAULT_OVERLAP_WORDS = 30;

export function chunkText(
  documentId: string,
  text: string,
  options: ChunkOptions = {},
): TextChunk[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }

  const maxWords = options.maxWords ?? DEFAULT_MAX_WORDS;
  const overlapWords = options.overlapWords ?? DEFAULT_OVERLAP_WORDS;
  const stride = Math.max(1, maxWords - overlapWords);
  const words = normalized.split(" ");
  const chunks: TextChunk[] = [];

  for (let start = 0; start < words.length; start += stride) {
    const content = words.slice(start, start + maxWords).join(" ");
    if (!content) {
      continue;
    }

    chunks.push({
      documentId,
      content,
      chunkIndex: chunks.length,
    });

    if (start + maxWords >= words.length) {
      break;
    }
  }

  return chunks;
}
