import { describe, expect, it } from "vitest";
import { chunkText } from "@/lib/ingestion/chunking";

describe("chunkText", () => {
  it("splits text into stable overlapping chunks", () => {
    const chunks = chunkText("doc_1", "Alpha beta gamma delta epsilon zeta eta theta.", {
      maxWords: 4,
      overlapWords: 1,
    });

    expect(chunks).toEqual([
      {
        documentId: "doc_1",
        content: "Alpha beta gamma delta",
        chunkIndex: 0,
      },
      {
        documentId: "doc_1",
        content: "delta epsilon zeta eta",
        chunkIndex: 1,
      },
      {
        documentId: "doc_1",
        content: "eta theta.",
        chunkIndex: 2,
      },
    ]);
  });

  it("ignores empty text", () => {
    expect(chunkText("doc_1", " \n\t ")).toEqual([]);
  });
});
