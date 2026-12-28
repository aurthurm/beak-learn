import { NextResponse } from "next/server";
import { clearKnowledgeBase, getSnapshot } from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  clearKnowledgeBase();

  return NextResponse.json({
    ...getSnapshot(),
    cleared: true,
  });
}
