import { NextResponse } from "next/server";
import { deleteAnswersForQuestionKind, getSnapshot } from "@/lib/db/repository";
import type { QuestionKind } from "@/lib/study/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    courseId?: string;
    kind?: QuestionKind;
  };

  if (!body.courseId || !body.kind) {
    return NextResponse.json({ error: "Missing courseId or kind." }, { status: 400 });
  }

  if (!["pretest", "practice", "final"].includes(body.kind)) {
    return NextResponse.json({ error: "Unsupported test kind." }, { status: 400 });
  }

  deleteAnswersForQuestionKind(body.courseId, body.kind);

  return NextResponse.json({
    ...getSnapshot(),
    reset: { kind: body.kind },
  });
}
