import { describe, expect, it } from "vitest";
import { createStudyStore } from "@/lib/state/study-store";

describe("study store", () => {
  it("tracks mobile workflow state without storing durable course data", () => {
    const store = createStudyStore();

    store.getState().setActiveCourse("course_1");
    store.getState().setStep("lessons");
    store.getState().setCurrentModuleIndex(2);
    store.getState().setOnline(false);

    expect(store.getState()).toMatchObject({
      activeCourseId: "course_1",
      step: "lessons",
      currentModuleIndex: 2,
      isOnline: false,
    });
  });
});
