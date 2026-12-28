"use client";

import { useEffect, useMemo, useState } from "react";
import type React from "react";
import type { AppSnapshot, Question } from "@/lib/study/types";
import { calculateScore } from "@/lib/learning/scoring";
import { useStudyStore } from "@/lib/state/use-study-store";

type SubmissionState = {
  score: number;
  correct: number;
  total: number;
  passed: boolean;
  summary?: {
    strengths: string[];
    weaknesses: string[];
    insight: string;
  };
};

const emptySnapshot: AppSnapshot = {
  documents: [],
  course: null,
  chunks: [],
  pretest: [],
  practice: [],
  finalTest: [],
  answers: [],
  lessonPlan: null,
  modules: [],
  lessons: [],
};

const tabs = [
  { id: "library", label: "Library", icon: "Files" },
  { id: "pretest", label: "Pretest", icon: "Check" },
  { id: "lessons", label: "Lessons", icon: "Learn" },
  { id: "practice", label: "Practice", icon: "Drill" },
  { id: "test", label: "Test", icon: "Score" },
] as const;

export default function Home() {
  const [snapshot, setSnapshot] = useState<AppSnapshot>(emptySnapshot);
  const [message, setMessage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [practiceContext, setPracticeContext] = useState<{
    moduleTitle: string;
    objective: string;
  } | null>(null);
  const [activeLessonByModule, setActiveLessonByModule] = useState<Record<string, number | undefined>>({});
  const [selectionsBySet, setSelectionsBySet] = useState<Record<string, Record<string, number>>>({});
  const [submissionBySet, setSubmissionBySet] = useState<Record<string, SubmissionState>>({});
  const [showDetailsBySet, setShowDetailsBySet] = useState<Record<string, boolean>>({});
  const step = useStudyStore((state) => state.step);
  const setStep = useStudyStore((state) => state.setStep);
  const isLoading = useStudyStore((state) => state.isLoading);
  const setLoading = useStudyStore((state) => state.setLoading);
  const isOnline = useStudyStore((state) => state.isOnline);
  const setOnline = useStudyStore((state) => state.setOnline);
  const currentModuleIndex = useStudyStore((state) => state.currentModuleIndex);
  const setCurrentModuleIndex = useStudyStore((state) => state.setCurrentModuleIndex);

  useEffect(() => {
    refreshSnapshot(setSnapshot, setMessage);
  }, []);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, [setOnline]);

  const answeredByQuestion = useMemo(() => {
    const map = new Map<string, (typeof snapshot.answers)[number]>();
    for (const answer of snapshot.answers) {
      map.set(answer.questionId, answer);
    }
    return map;
  }, [snapshot]);

  const finalScore = useMemo(() => {
    if (snapshot.finalTest.length === 0) {
      return 0;
    }
    const finalIds = new Set(snapshot.finalTest.map((question) => question.id));
    const correct = snapshot.answers.filter(
      (answer) => finalIds.has(answer.questionId) && answer.isCorrect,
    ).length;
    return calculateScore(correct, snapshot.finalTest.length);
  }, [snapshot.answers, snapshot.finalTest]);

  async function runAction(
    action: () => Promise<Response>,
    success?: string,
    actionLabel?: string,
    minimumLoadingMs = 0,
  ) {
    if (!navigator.onLine) {
      setMessage("You are offline. AI actions need a connection.");
      return null;
    }

    setLoading(true);
    setActiveAction(actionLabel ?? "Working...");
    setMessage(null);
    const startedAt = Date.now();
    try {
      const response = await action();
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "The action failed.");
      }
      const remainingLoadingMs = minimumLoadingMs - (Date.now() - startedAt);
      if (remainingLoadingMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingLoadingMs));
      }
      setSnapshot(payload);
      if (payload.submission) {
        setSubmissionBySet((current) => ({
          ...current,
          [payload.submission.kind ?? step]: payload.submission,
        }));
        setShowDetailsBySet((current) => ({
          ...current,
          [payload.submission.kind ?? step]: false,
        }));
      }
      if (payload.reset) {
        clearQuestionSetState(payload.reset.kind);
      }
      if (payload.cleared) {
        setFile(null);
        for (const kind of ["pretest", "practice", "final"] as const) {
          clearQuestionSetState(kind);
        }
        setPracticeContext(null);
        setActiveLessonByModule({});
        setStep("library");
        setCurrentModuleIndex(0);
      }
      if (success) {
        setMessage(success);
      }
      return payload;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
      return null;
    } finally {
      setLoading(false);
      setActiveAction(null);
    }
  }

  async function uploadFile() {
    if (!file) {
      setMessage("Choose a file first.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    await runAction(
      () =>
        fetch("/api/upload", {
          method: "POST",
          body: formData,
        }),
      "File processed and added to your knowledge base.",
      "Extracting text, creating chunks, and embedding your file...",
    );
  }

  const courseId = snapshot.course?.id;
  const activeModule = snapshot.modules[currentModuleIndex] ?? snapshot.modules[0];
  const allModulesCompleted =
    snapshot.modules.length > 0 && snapshot.modules.every((module) => module.status === "completed");

  function selectAnswer(setKey: string, questionId: string, selectedOptionIndex: number) {
    setSelectionsBySet((current) => ({
      ...current,
      [setKey]: {
        ...(current[setKey] ?? {}),
        [questionId]: selectedOptionIndex,
      },
    }));
  }

  function clearQuestionSetState(kind: string) {
    setSelectionsBySet((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    setSubmissionBySet((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    setShowDetailsBySet((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
  }

  async function generatePretestAction(success = "Pretest generated.") {
    clearQuestionSetState("pretest");
    setSnapshot((current) => ({
      ...current,
      pretest: [],
      answers: current.answers.filter(
        (answer) => !new Set(current.pretest.map((question) => question.id)).has(answer.questionId),
      ),
    }));
    const payload = await runAction(
      () =>
        fetch("/api/pretest", {
          method: "POST",
          body: JSON.stringify({ courseId }),
        }),
      success,
      success.includes("regenerated") ? "Regenerating a fresh pretest..." : "Generating your diagnostic pretest...",
    );

    if (payload) {
      clearQuestionSetState("pretest");
    }
  }

  async function retakePretestAction() {
    const payload = await runAction(
      () =>
        fetch("/api/retake-test", {
          method: "POST",
          body: JSON.stringify({ courseId, kind: "pretest" }),
        }),
      "Pretest reset. You can retake it now.",
      "Clearing your pretest attempt...",
    );

    if (!payload) {
      return;
    }

    clearQuestionSetState("pretest");
  }

  async function retakeFinalAction() {
    const payload = await runAction(
      () =>
        fetch("/api/retake-test", {
          method: "POST",
          body: JSON.stringify({ courseId, kind: "final" }),
        }),
      "Final test reset. You can retake it now.",
      "Clearing your final test attempt...",
    );

    if (!payload) {
      return;
    }

    clearQuestionSetState("final");
  }

  async function clearKnowledgeBaseAction() {
    const confirmed = window.confirm(
      "This will remove all uploaded sources and reset all course progress (pretest, lessons, practice, and final test). This cannot be undone. Continue?",
    );
    if (!confirmed) {
      return;
    }

    await runAction(
      () => fetch("/api/clear-knowledge-base", { method: "POST" }),
      "Knowledge base cleared.",
      "Clearing...",
    );
  }

  async function submitQuestionSet(kind: "pretest" | "practice" | "final", questions: Question[]) {
    const selectionMap = selectionsBySet[kind] ?? {};
    await runAction(
      () =>
        fetch("/api/submit-test", {
          method: "POST",
          body: JSON.stringify({
            courseId,
            kind,
            selections: questions.map((question) => ({
              questionId: question.id,
              selectedOptionIndex: selectionMap[question.id],
            })),
          }),
        }),
      "Submitted. Your score and insights are ready.",
      kind === "final" ? "Marking your final test..." : "Marking your answers and preparing insights...",
      1600,
    );
  }

  async function buildLessonPlanAction(options: {
    success: string;
    loading: string;
  }) {
    const payload = await runAction(
      () =>
        fetch("/api/lesson-plan", {
          method: "POST",
          body: JSON.stringify({ courseId }),
        }),
      options.success,
      options.loading,
    );

    if (payload) {
      setStep("lessons");
    }
  }

  async function completeModuleAndPracticeAction(module: NonNullable<typeof activeModule>) {
    if (!courseId) {
      return;
    }

    clearQuestionSetState("practice");
    setSnapshot((current) => ({
      ...current,
      practice: [],
      answers: current.answers.filter(
        (answer) => !new Set(current.practice.map((question) => question.id)).has(answer.questionId),
      ),
    }));
    setPracticeContext({
      moduleTitle: module.title,
      objective: module.objective,
    });
    const payload = await runAction(
      () =>
        fetch("/api/practice", {
          method: "POST",
          body: JSON.stringify({ courseId, moduleId: module.id }),
        }),
      `Practice generated for ${module.title}.`,
      "Completing module and creating practice questions...",
    );

    if (payload) {
      setStep("practice");
    }
  }

  async function completeLessonAction(lessonId: string) {
    await runAction(
      () =>
        fetch("/api/lesson-complete", {
          method: "POST",
          body: JSON.stringify({ lessonId }),
        }),
      "Lesson marked complete.",
      "Saving lesson progress...",
    );
  }

  async function startLessonAction(lessonId: string) {
    await runAction(
      () =>
        fetch("/api/lesson-start", {
          method: "POST",
          body: JSON.stringify({ lessonId }),
        }),
      undefined,
      "Opening lesson...",
    );
  }

  return (
    <main className="min-h-dvh bg-[var(--background)] text-[var(--foreground)]">
      <div className="flex min-h-dvh w-full flex-col pb-24 md:grid md:grid-cols-[280px_1fr] md:pb-0">
        <aside className="hidden border-r border-[#d8d0c3] bg-[#ebe3d5]/80 p-6 md:block">
          <div className="sticky top-6">
            <BrandBlock />
            <nav className="mt-8 grid gap-2">
              {tabs.map((tab) => (
                <TabButton
                  key={tab.id}
                  active={step === tab.id}
                  label={tab.label}
                  icon={tab.icon}
                  onClick={() => setStep(tab.id)}
                />
              ))}
            </nav>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 border-b border-[#d8d0c3] bg-[#f7f4ed]/95 px-4 py-4 backdrop-blur md:px-8">
            <div className="flex items-center justify-between gap-4">
              <BrandBlock compact />
              <div className="text-right">
                <p className="text-xs uppercase tracking-[0.18em] text-[#6a5f4f]">
                  {isOnline ? "Online" : "Offline"}
                </p>
                <p className="text-sm font-semibold text-[#12312f]">
                  {snapshot.course?.status ?? "No course yet"}
                </p>
              </div>
            </div>
            {message ? (
              <div className="mt-3 rounded-md border border-[#d56b2a]/40 bg-[#fff7ed] px-3 py-2 text-sm text-[#693916]">
                {message}
              </div>
            ) : null}
          </header>

          <div className="flex-1 px-4 py-5 md:px-8 md:py-8">
            {step === "library" ? (
              <LibraryView
                file={file}
                setFile={setFile}
                uploadFile={uploadFile}
                clearKnowledgeBaseAction={clearKnowledgeBaseAction}
                snapshot={snapshot}
                isLoading={isLoading}
                loadingLabel={activeAction}
              />
            ) : null}

            {step === "pretest" ? (
              <div className="relative">
                {submissionBySet.pretest?.passed ? <ConfettiBurst /> : null}
                {submissionBySet.pretest && !showDetailsBySet.pretest ? (
                  <ResultScreen
                    title="Pretest marked"
                    submission={submissionBySet.pretest}
                    passMark={snapshot.course?.passMark ?? 80}
                    isLoading={isLoading}
                    loadingLabel={activeAction}
                    primaryLabel="Build lesson plan"
                    primaryLoadingLabel="Building lesson plan..."
                    onPrimary={() =>
                      buildLessonPlanAction({
                        success: "Lesson plan created from your results.",
                        loading: "Creating your lesson plan from your results...",
                      })
                    }
                    secondaryLabel="View results"
                    onSecondary={() => setShowDetailsBySet((current) => ({ ...current, pretest: true }))}
                  />
                ) : (
                  <>
                    {snapshot.pretest.length > 0 ? (
                      <div className="mb-3 grid gap-3 sm:grid-cols-2">
                        <SecondaryButton disabled={isLoading || !courseId} onClick={retakePretestAction}>
                          {activeAction === "Clearing your pretest attempt..."
                            ? "Resetting pretest..."
                            : "Retake pretest"}
                        </SecondaryButton>
                        <SecondaryButton
                          disabled={isLoading || !courseId || snapshot.chunks.length === 0}
                          onClick={() => generatePretestAction("Pretest regenerated.")}
                        >
                          {activeAction === "Regenerating a fresh pretest..."
                            ? "Regenerating pretest..."
                            : "Regenerate pretest"}
                        </SecondaryButton>
                      </div>
                    ) : null}
                    <QuestionSetView
                      title="Diagnostic pretest"
                      description="Choose all answers first. You will only see your score, correct answers, and AI insights after submitting."
                      mode="deferred"
                      setKey="pretest"
                      questions={snapshot.pretest}
                      answeredByQuestion={answeredByQuestion}
                      selectedByQuestion={selectionsBySet.pretest ?? {}}
                      submission={showDetailsBySet.pretest ? submissionBySet.pretest : undefined}
                      isLoading={isLoading}
                      loadingLabel={activeAction}
                      emptyActionLabel="Generate pretest"
                      disabled={!courseId || snapshot.chunks.length === 0}
                      onEmptyAction={() => generatePretestAction()}
                      onSelect={(question, selectedOptionIndex) =>
                        selectAnswer("pretest", question.id, selectedOptionIndex)
                      }
                      onSubmit={() => submitQuestionSet("pretest", snapshot.pretest)}
                      followUp={
                        showDetailsBySet.pretest && submissionBySet.pretest ? (
                          <ResultBannerActions
                            isLoading={isLoading}
                            loadingLabel={activeAction}
                            primaryLabel="Build lesson plan"
                            primaryLoadingLabel="Building lesson plan..."
                            onPrimary={() =>
                              buildLessonPlanAction({
                                success: "Lesson plan created from your results.",
                                loading: "Creating your lesson plan from your results...",
                              })
                            }
                            secondaryLabel="Hide results"
                            onSecondary={() =>
                              setShowDetailsBySet((current) => ({ ...current, pretest: false }))
                            }
                          />
                        ) : null
                      }
                    />
                  </>
                )}
              </div>
            ) : null}

            {step === "lessons" ? (
              <LessonsView
                modules={snapshot.modules}
                lessons={snapshot.lessons}
                planTitle={snapshot.lessonPlan?.title}
                activeModule={activeModule}
                activeLessonIndex={activeModule ? activeLessonByModule[activeModule.id] : undefined}
                activeIndex={currentModuleIndex}
                setActiveIndex={(index) => {
                  setCurrentModuleIndex(index);
                  const selectedModule = snapshot.modules[index];
                  if (selectedModule && selectedModule.status === "not_started") {
                    runAction(
                      () =>
                        fetch("/api/module-start", {
                          method: "POST",
                          body: JSON.stringify({ moduleId: selectedModule.id }),
                        }),
                      undefined,
                      "Opening module...",
                    );
                  }
                }}
                setActiveLessonIndex={(moduleId, index) =>
                  setActiveLessonByModule((current) => ({ ...current, [moduleId]: index }))
                }
                onLessonStart={startLessonAction}
                onLessonComplete={completeLessonAction}
                isLoading={isLoading}
                loadingLabel={activeAction}
                onPractice={() =>
                  activeModule ? completeModuleAndPracticeAction(activeModule) : undefined
                }
              />
            ) : null}

            {step === "practice" ? (
              <div className="relative">
                {submissionBySet.practice?.passed ? <ConfettiBurst /> : null}
                {submissionBySet.practice && !showDetailsBySet.practice ? (
                  <ResultScreen
                    title="Practice marked"
                    submission={submissionBySet.practice}
                    passMark={snapshot.course?.passMark ?? 80}
                    isLoading={isLoading}
                    loadingLabel={activeAction}
                    primaryLabel={submissionBySet.practice.passed ? "Continue lessons" : "Review lesson"}
                    primaryLoadingLabel="Opening lesson..."
                    onPrimary={() => setStep("lessons")}
                    secondaryLabel="View results"
                    onSecondary={() => setShowDetailsBySet((current) => ({ ...current, practice: true }))}
                  />
                ) : (
                  <QuestionSetView
                    title={
                      practiceContext?.moduleTitle
                        ? `Practice: ${practiceContext.moduleTitle}`
                        : "AI practice"
                    }
                    description={
                      practiceContext?.objective
                        ? `These questions reinforce this module objective: ${practiceContext.objective}`
                        : "Practice questions are generated from the current lesson module and your weak topics."
                    }
                    mode="deferred"
                    setKey="practice"
                    questions={snapshot.practice}
                    answeredByQuestion={answeredByQuestion}
                    selectedByQuestion={selectionsBySet.practice ?? {}}
                    submission={showDetailsBySet.practice ? submissionBySet.practice : undefined}
                    isLoading={isLoading}
                    loadingLabel={activeAction}
                    emptyActionLabel="Open lessons first"
                    disabled
                    onEmptyAction={() => undefined}
                    onSelect={(question, selectedOptionIndex) =>
                      selectAnswer("practice", question.id, selectedOptionIndex)
                    }
                    onSubmit={() => submitQuestionSet("practice", snapshot.practice)}
                    followUp={
                      showDetailsBySet.practice && submissionBySet.practice ? (
                        <ResultBannerActions
                          isLoading={isLoading}
                          loadingLabel={activeAction}
                          primaryLabel={submissionBySet.practice.passed ? "Continue lessons" : "Review lesson"}
                          primaryLoadingLabel="Opening lesson..."
                          onPrimary={() => setStep("lessons")}
                          secondaryLabel="Hide results"
                          onSecondary={() =>
                            setShowDetailsBySet((current) => ({ ...current, practice: false }))
                          }
                        />
                      ) : null
                    }
                  />
                )}
              </div>
            ) : null}

            {step === "test" ? (
              <div className="relative">
                {submissionBySet.final?.passed ? <ConfettiBurst /> : null}
                {submissionBySet.final && !showDetailsBySet.final ? (
                  <ResultScreen
                    title="Final test marked"
                    submission={submissionBySet.final}
                    passMark={snapshot.course?.passMark ?? 80}
                    isLoading={isLoading}
                    loadingLabel={activeAction}
                    primaryLabel={submissionBySet.final.passed ? "Retake final" : "Create remediation"}
                    primaryLoadingLabel={
                      submissionBySet.final.passed ? "Resetting final..." : "Creating remediation..."
                    }
                    onPrimary={() =>
                      submissionBySet.final?.passed
                        ? retakeFinalAction()
                        : buildLessonPlanAction({
                            success: "Remediation plan created.",
                            loading: "Creating a focused remediation plan...",
                          })
                    }
                    secondaryLabel="View results"
                    onSecondary={() => setShowDetailsBySet((current) => ({ ...current, final: true }))}
                  />
                ) : (
                  <QuestionSetView
                    title="Final mastery test"
                    description={`Pass mark is 80%. Choose all answers before submitting. Current final score: ${finalScore}%.`}
                    mode="deferred"
                    setKey="final"
                    questions={snapshot.finalTest}
                    answeredByQuestion={answeredByQuestion}
                    selectedByQuestion={selectionsBySet.final ?? {}}
                    submission={showDetailsBySet.final ? submissionBySet.final : undefined}
                    isLoading={isLoading}
                    loadingLabel={activeAction}
                    emptyActionLabel="Generate final test"
                    emptyStateText={
                      allModulesCompleted
                        ? "No final test generated yet."
                        : "Complete every lesson module before generating the final test."
                    }
                    disabled={!courseId || !allModulesCompleted}
                    onEmptyAction={() =>
                      runAction(
                        () =>
                          fetch("/api/final", {
                            method: "POST",
                            body: JSON.stringify({ courseId }),
                          }),
                        "Final test generated.",
                        "Generating your final mastery test...",
                      )
                    }
                    onSelect={(question, selectedOptionIndex) =>
                      selectAnswer("final", question.id, selectedOptionIndex)
                    }
                    onSubmit={() => submitQuestionSet("final", snapshot.finalTest)}
                    followUp={
                      showDetailsBySet.final && submissionBySet.final ? (
                        <ResultBannerActions
                          isLoading={isLoading}
                          loadingLabel={activeAction}
                          primaryLabel={
                            submissionBySet.final.passed ? "Retake final" : "Create remediation"
                          }
                          primaryLoadingLabel={
                            submissionBySet.final.passed ? "Resetting final..." : "Creating remediation..."
                          }
                          onPrimary={() =>
                            submissionBySet.final?.passed
                              ? retakeFinalAction()
                              : buildLessonPlanAction({
                                  success: "Remediation plan created.",
                                  loading: "Creating a focused remediation plan...",
                                })
                          }
                          secondaryLabel="Hide results"
                          onSecondary={() => setShowDetailsBySet((current) => ({ ...current, final: false }))}
                        />
                      ) : null
                    }
                  />
                )}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[#d8d0c3] bg-[#12312f] px-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2 text-[#f7f4ed] md:hidden">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`rounded-md px-1 py-2 text-center text-[11px] font-semibold ${
              step === tab.id ? "bg-[#f7f4ed] text-[#12312f]" : "text-[#d8d0c3]"
            }`}
            type="button"
            onClick={() => setStep(tab.id)}
          >
            <span className="block text-[10px] uppercase tracking-[0.12em]">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </nav>
    </main>
  );
}

function BrandBlock({ compact = false }: { compact?: boolean }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#d56b2a]">Beak Learn</p>
      <h1 className={compact ? "text-xl font-black text-[#12312f]" : "text-3xl font-black text-[#12312f]"}>
        Competence assurance
      </h1>
    </div>
  );
}

function TabButton({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`flex items-center justify-between rounded-md px-4 py-3 text-left text-sm font-bold ${
        active ? "bg-[#12312f] text-[#f7f4ed]" : "bg-transparent text-[#12312f] hover:bg-[#d8d0c3]"
      }`}
      type="button"
      onClick={onClick}
    >
      {label}
      <span className="text-[10px] uppercase tracking-[0.16em]">{icon}</span>
    </button>
  );
}

function LibraryView({
  file,
  setFile,
  uploadFile,
  clearKnowledgeBaseAction,
  snapshot,
  isLoading,
  loadingLabel,
}: {
  file: File | null;
  setFile: (file: File | null) => void;
  uploadFile: () => void;
  clearKnowledgeBaseAction: () => void;
  snapshot: AppSnapshot;
  isLoading: boolean;
  loadingLabel: string | null;
}) {
  const [isDragging, setIsDragging] = useState(false);

  function handleDragOver(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (!isLoading) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: React.DragEvent<HTMLLabelElement>) {
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isLoading) {
      return;
    }
    const droppedFile = event.dataTransfer.files[0];
    if (droppedFile) {
      setFile(droppedFile);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <section className="rounded-md border border-[#d8d0c3] bg-[#fffaf2] p-4 shadow-sm md:p-6">
        <h2 className="text-2xl font-black text-[#12312f]">Knowledge base</h2>
        <p className="mt-2 text-sm leading-6 text-[#625847]">
          Upload TXT, Markdown, DOCX, PDF, or image files. The server extracts text, creates chunks, embeds
          them, and uses them as the source for tests and lessons.
        </p>
        <label
          className={`mt-5 block rounded-md border-2 border-dashed p-5 transition-colors ${
            isDragging ? "border-[#12312f] bg-[#fff7ed]" : "border-[#d56b2a] bg-white"
          }`}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <span className="block text-sm font-bold text-[#12312f]">
            {isDragging ? "Drop file to upload" : "Choose or drag a learning file"}
          </span>
          <input
            className="mt-3 w-full text-sm"
            disabled={isLoading}
            type="file"
            accept=".txt,.md,.docx,.pdf,image/*"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <span className="mt-2 block text-xs text-[#6a5f4f]">{file?.name ?? "No file selected"}</span>
        </label>
        <PrimaryButton disabled={isLoading || !file} onClick={uploadFile}>
          {loadingLabel ?? (isLoading ? "Processing..." : "Upload and ingest")}
        </PrimaryButton>
        {isLoading ? <InlineLoading text={loadingLabel ?? "Processing your file..."} /> : null}
      </section>

      <section className="rounded-md border border-[#d8d0c3] bg-white p-4 shadow-sm md:p-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[#12312f]">Sources</h2>
            <p className="text-sm text-[#6a5f4f]">{snapshot.chunks.length} knowledge chunks ready</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SecondaryButton
              disabled={isLoading || snapshot.documents.length === 0}
              onClick={clearKnowledgeBaseAction}
            >
              {loadingLabel === "Clearing..." ? "Clearing..." : "Clear knowledge base"}
            </SecondaryButton>
            <span className="rounded-md bg-[#12312f] px-3 py-2 text-sm font-bold text-[#f7f4ed]">
              {snapshot.documents.length}
            </span>
          </div>
        </div>
        <div className="mt-4 grid gap-3">
          {snapshot.documents.length === 0 ? (
            <EmptyState text="Upload your first learning file to begin." />
          ) : (
            snapshot.documents.map((document) => (
              <div key={document.id} className="rounded-md border border-[#e5ded2] bg-[#f7f4ed] p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate font-bold text-[#12312f]">{document.name}</p>
                  <span className="shrink-0 rounded bg-white px-2 py-1 text-xs font-bold text-[#6a5f4f]">
                    {document.status}
                  </span>
                </div>
                <p className="mt-2 line-clamp-3 text-sm leading-5 text-[#625847]">
                  {document.error ?? document.summary ?? "Processing..."}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

type MobileLessonsView = "modules" | "lessons" | "reader";

function moduleLessonProgress(lessons: AppSnapshot["lessons"], moduleId: string) {
  const moduleLessons = lessons.filter((lesson) => lesson.moduleId === moduleId);
  const completed = moduleLessons.filter((lesson) => lesson.status === "completed").length;
  return { completed, total: moduleLessons.length, moduleLessons };
}

function LessonsView({
  modules,
  lessons,
  planTitle,
  activeModule,
  activeLessonIndex,
  activeIndex,
  setActiveIndex,
  setActiveLessonIndex,
  onLessonStart,
  onLessonComplete,
  onPractice,
  isLoading,
  loadingLabel,
}: {
  modules: AppSnapshot["modules"];
  lessons: AppSnapshot["lessons"];
  planTitle?: string;
  activeModule?: AppSnapshot["modules"][number];
  activeLessonIndex?: number;
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  setActiveLessonIndex: (moduleId: string, index: number | undefined) => void;
  onLessonStart: (lessonId: string) => void | Promise<void>;
  onLessonComplete: (lessonId: string) => void | Promise<void>;
  onPractice: () => void | Promise<void> | undefined;
  isLoading: boolean;
  loadingLabel: string | null;
}) {
  const [expandedModuleIds, setExpandedModuleIds] = useState<Set<string>>(
    () => new Set(activeModule ? [activeModule.id] : []),
  );
  const [mobileView, setMobileView] = useState<MobileLessonsView>("modules");
  const [overviewOpen, setOverviewOpen] = useState(true);

  const moduleLessons = activeModule
    ? lessons.filter((lesson) => lesson.moduleId === activeModule.id)
    : [];
  const activeLesson =
    activeModule && typeof activeLessonIndex === "number"
      ? moduleLessons[activeLessonIndex]
      : undefined;
  const allLessonsComplete =
    moduleLessons.length > 0 && moduleLessons.every((lesson) => lesson.status === "completed");

  const ensureModuleExpanded = (moduleId: string) => {
    setExpandedModuleIds((current) => {
      if (current.has(moduleId)) {
        return current;
      }

      const next = new Set(current);
      next.add(moduleId);
      return next;
    });
  };

  const selectLesson = (
    moduleId: string,
    moduleIndex: number,
    lessonIndex: number,
    lesson: AppSnapshot["lessons"][number],
  ) => {
    if (activeIndex !== moduleIndex) {
      setActiveIndex(moduleIndex);
      ensureModuleExpanded(moduleId);
    }

    setOverviewOpen(false);
    setActiveLessonIndex(moduleId, lessonIndex);
    if (lesson.status === "not_started") {
      onLessonStart(lesson.id);
    }
  };

  const toggleModuleExpanded = (moduleId: string) => {
    setExpandedModuleIds((current) => {
      const next = new Set(current);
      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }
      return next;
    });
  };

  const handleModuleSelect = (index: number) => {
    const selectedModule = modules[index];
    setOverviewOpen(true);
    setActiveIndex(index);
    if (selectedModule) {
      setActiveLessonIndex(selectedModule.id, undefined);
      if (index === activeIndex) {
        toggleModuleExpanded(selectedModule.id);
      } else {
        ensureModuleExpanded(selectedModule.id);
      }
    }
  };

  const handleMobileModuleSelect = (index: number) => {
    const selectedModule = modules[index];
    if (selectedModule) {
      ensureModuleExpanded(selectedModule.id);
      setActiveLessonIndex(selectedModule.id, undefined);
    }
    setOverviewOpen(true);
    setActiveIndex(index);
    setMobileView("lessons");
  };

  const handleMobileLessonSelect = (
    moduleIndex: number,
    lessonIndex: number,
    lesson: AppSnapshot["lessons"][number],
  ) => {
    if (!activeModule) {
      return;
    }

    selectLesson(activeModule.id, moduleIndex, lessonIndex, lesson);
    setMobileView("reader");
  };

  if (!activeModule) {
    return <EmptyState text="Complete the pretest and build a lesson plan to unlock modules." />;
  }

  return (
    <>
      <div className="hidden md:grid md:grid-cols-[280px_minmax(0,1fr)] md:gap-5 md:items-start">
        <LessonsModuleSidebar
          modules={modules}
          lessons={lessons}
          planTitle={planTitle}
          activeIndex={activeIndex}
          activeModuleId={activeModule.id}
          activeLessonId={activeLesson?.id}
          expandedModuleIds={expandedModuleIds}
          isLoading={isLoading}
          onModuleSelect={handleModuleSelect}
          onLessonSelect={selectLesson}
        />
        <LessonsReaderPanel
          activeModule={activeModule}
          activeLesson={activeLesson}
          activeLessonIndex={activeLessonIndex}
          activeIndex={activeIndex}
          allLessonsComplete={allLessonsComplete}
          isLoading={isLoading}
          loadingLabel={loadingLabel}
          moduleLessons={moduleLessons}
          overviewOpen={overviewOpen}
          setOverviewOpen={setOverviewOpen}
          stickyBottomClass="bottom-0"
          onLessonComplete={onLessonComplete}
          onPractice={onPractice}
        />
      </div>

      <div className="md:hidden">
        {mobileView === "modules" ? (
          <LessonsMobileModuleList
            modules={modules}
            lessons={lessons}
            planTitle={planTitle}
            isLoading={isLoading}
            onModuleSelect={handleMobileModuleSelect}
          />
        ) : null}

        {mobileView === "lessons" ? (
          <LessonsMobileLessonList
            activeModule={activeModule}
            activeIndex={activeIndex}
            activeLessonId={activeLesson?.id}
            lessons={lessons}
            isLoading={isLoading}
            overviewOpen={overviewOpen}
            setOverviewOpen={setOverviewOpen}
            onBack={() => setMobileView("modules")}
            onLessonSelect={(lessonIndex, lesson) => handleMobileLessonSelect(activeIndex, lessonIndex, lesson)}
          />
        ) : null}

        {mobileView === "reader" ? (
          <div className="grid gap-3">
            <button
              className="inline-flex items-center gap-2 text-sm font-bold text-[#12312f]"
              disabled={isLoading}
              type="button"
              onClick={() => setMobileView("lessons")}
            >
              <span aria-hidden="true">←</span> Lessons
            </button>
            <LessonsReaderPanel
              activeModule={activeModule}
              activeLesson={activeLesson}
              activeLessonIndex={activeLessonIndex}
              activeIndex={activeIndex}
              allLessonsComplete={allLessonsComplete}
              compact
              isLoading={isLoading}
              loadingLabel={loadingLabel}
              moduleLessons={moduleLessons}
              overviewOpen={overviewOpen}
              setOverviewOpen={setOverviewOpen}
              stickyBottomClass="bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"
              onLessonComplete={onLessonComplete}
              onPractice={onPractice}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}

function LessonsModuleSidebar({
  modules,
  lessons,
  planTitle,
  activeIndex,
  activeModuleId,
  activeLessonId,
  expandedModuleIds,
  isLoading,
  onModuleSelect,
  onLessonSelect,
}: {
  modules: AppSnapshot["modules"];
  lessons: AppSnapshot["lessons"];
  planTitle?: string;
  activeIndex: number;
  activeModuleId: string;
  activeLessonId?: string;
  expandedModuleIds: Set<string>;
  isLoading: boolean;
  onModuleSelect: (index: number) => void;
  onLessonSelect: (
    moduleId: string,
    moduleIndex: number,
    lessonIndex: number,
    lesson: AppSnapshot["lessons"][number],
  ) => void;
}) {
  return (
    <section className="sticky top-4 max-h-[calc(100dvh-8rem)] self-start overflow-y-auto rounded-md border border-[#d8d0c3] bg-white p-4">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d56b2a]">
        {planTitle ?? "Lesson plan"}
      </p>
      <div className="mt-4 grid gap-2">
        {modules.map((module, index) => {
          const { completed, total, moduleLessons } = moduleLessonProgress(lessons, module.id);
          const isActive = activeIndex === index;
          const isExpanded = expandedModuleIds.has(module.id);

          return (
            <div key={module.id} className="grid gap-1">
              <button
                className={`flex w-full items-start gap-2 rounded-md border px-3 py-3 text-left text-sm ${
                  isActive
                    ? "border-[#12312f] bg-[#12312f] text-[#f7f4ed]"
                    : "border-[#e5ded2] bg-[#f7f4ed] text-[#12312f]"
                }`}
                disabled={isLoading}
                type="button"
                onClick={() => onModuleSelect(index)}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 shrink-0 text-xs transition-transform ${isExpanded ? "rotate-90" : ""}`}
                >
                  ▶
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-black">{module.title}</span>
                  <span className="mt-1 block text-xs opacity-80">{moduleStatusLabel(module)}</span>
                  <span className="mt-1 block text-xs opacity-70">
                    {completed}/{total} lessons
                  </span>
                </span>
              </button>

              {isExpanded ? (
                <div className="ml-3 grid gap-1 border-l border-[#d8d0c3] pl-2">
                  {moduleLessons.map((lesson, lessonIndex) => (
                    <button
                      key={lesson.id}
                      className={`rounded-md border px-3 py-2 text-left text-sm ${
                        activeModuleId === module.id && activeLessonId === lesson.id
                          ? "border-[#d56b2a] bg-[#fff7ed] text-[#693916]"
                          : "border-[#d8d0c3] bg-white text-[#12312f]"
                      }`}
                      disabled={isLoading}
                      type="button"
                      onClick={() => onLessonSelect(module.id, index, lessonIndex, lesson)}
                    >
                      <span className="font-black">{lesson.title}</span>
                      <span className="mt-1 block text-xs opacity-80">{lessonStatusLabel(lesson.status)}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LessonsMobileModuleList({
  modules,
  lessons,
  planTitle,
  isLoading,
  onModuleSelect,
}: {
  modules: AppSnapshot["modules"];
  lessons: AppSnapshot["lessons"];
  planTitle?: string;
  isLoading: boolean;
  onModuleSelect: (index: number) => void;
}) {
  return (
    <section className="rounded-md border border-[#d8d0c3] bg-white p-4">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d56b2a]">
        {planTitle ?? "Lesson plan"}
      </p>
      <div className="mt-4 grid gap-2">
        {modules.map((module, index) => {
          const { completed, total } = moduleLessonProgress(lessons, module.id);

          return (
            <button
              key={module.id}
              className="rounded-md border border-[#e5ded2] bg-[#f7f4ed] px-3 py-3 text-left text-sm text-[#12312f]"
              disabled={isLoading}
              type="button"
              onClick={() => onModuleSelect(index)}
            >
              <span className="font-black">{module.title}</span>
              <span className="mt-1 block text-xs opacity-80">{moduleStatusLabel(module)}</span>
              <span className="mt-1 block text-xs opacity-70">
                {completed}/{total} lessons
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function LessonsMobileLessonList({
  activeModule,
  activeIndex,
  activeLessonId,
  lessons,
  isLoading,
  overviewOpen,
  setOverviewOpen,
  onBack,
  onLessonSelect,
}: {
  activeModule: AppSnapshot["modules"][number];
  activeIndex: number;
  activeLessonId?: string;
  lessons: AppSnapshot["lessons"];
  isLoading: boolean;
  overviewOpen: boolean;
  setOverviewOpen: (open: boolean) => void;
  onBack: () => void;
  onLessonSelect: (lessonIndex: number, lesson: AppSnapshot["lessons"][number]) => void;
}) {
  const { completed, total, moduleLessons } = moduleLessonProgress(lessons, activeModule.id);

  return (
    <section className="rounded-md border border-[#d8d0c3] bg-white p-4">
      <div className="flex items-start gap-3">
        <button
          className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#12312f]"
          disabled={isLoading}
          type="button"
          onClick={onBack}
        >
          <span aria-hidden="true">←</span> Modules
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#d56b2a]">Module {activeIndex + 1}</p>
          <h2 className="text-lg font-black text-[#12312f]">{activeModule.title}</h2>
          <span className="mt-1 inline-block rounded bg-[#f7f4ed] px-2 py-1 text-xs font-bold text-[#625847]">
            {completed}/{total} lessons
          </span>
        </div>
      </div>

      <ModuleOverviewContent
        activeModule={activeModule}
        moduleLessons={moduleLessons}
        overviewOpen={overviewOpen}
        setOverviewOpen={setOverviewOpen}
      />

      {moduleLessons.length === 0 ? (
        <div className="mt-4">
          <EmptyState text="No lessons were generated for this module." />
        </div>
      ) : (
        <div className="mt-4 grid gap-2">
          {moduleLessons.map((lesson, index) => (
            <button
              key={lesson.id}
              className={`rounded-md border px-3 py-3 text-left text-sm ${
                activeLessonId === lesson.id
                  ? "border-[#d56b2a] bg-[#fff7ed] text-[#693916]"
                  : "border-[#d8d0c3] bg-white text-[#12312f]"
              }`}
              disabled={isLoading}
              type="button"
              onClick={() => onLessonSelect(index, lesson)}
            >
              <span className="font-black">
                Lesson {index + 1}: {lesson.title}
              </span>
              <span className="mt-1 block text-xs opacity-80">{lessonStatusLabel(lesson.status)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ModuleOverviewContent({
  activeModule,
  moduleLessons,
  overviewOpen,
  setOverviewOpen,
}: {
  activeModule: AppSnapshot["modules"][number];
  moduleLessons: AppSnapshot["lessons"];
  overviewOpen: boolean;
  setOverviewOpen: (open: boolean) => void;
}) {
  const completedLessons = moduleLessons.filter((lesson) => lesson.status === "completed").length;

  return (
    <div className="mt-4 space-y-3">
      <section>
        <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">Module objectives</p>
        <div className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-7 text-[#625847]">
          {activeModule.objective}
        </div>
      </section>

      {activeModule.expectations ? (
        <section className="rounded-md border border-[#d8d0c3] bg-[#fffaf2] px-4 py-3">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">Module expectations</p>
          <div className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#2c2923]">{activeModule.expectations}</div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-[0.12em]">
        <span className="rounded bg-[#f7f4ed] px-2 py-1 text-[#625847]">{moduleStatusLabel(activeModule)}</span>
        <span className="rounded bg-[#f7f4ed] px-2 py-1 text-[#625847]">
          {completedLessons}/{moduleLessons.length} lessons
        </span>
      </div>

      <div className="rounded-md border border-[#d8d0c3] bg-[#fffaf2]">
        <button
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-black text-[#12312f]"
          type="button"
          onClick={() => setOverviewOpen(!overviewOpen)}
        >
          <span className="text-xs uppercase tracking-[0.16em] text-[#d56b2a]">Module overview</span>
          <span aria-hidden="true" className={`text-xs transition-transform ${overviewOpen ? "rotate-180" : ""}`}>
            ▼
          </span>
        </button>
        {overviewOpen ? (
          <div className="border-t border-[#d8d0c3] px-4 pb-4">
            <div className="whitespace-pre-wrap text-sm leading-7 text-[#2c2923]">{activeModule.content}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function LessonsReaderPanel({
  activeModule,
  activeLesson,
  activeLessonIndex,
  activeIndex,
  moduleLessons,
  allLessonsComplete,
  overviewOpen,
  setOverviewOpen,
  isLoading,
  loadingLabel,
  onLessonComplete,
  onPractice,
  stickyBottomClass,
  compact = false,
}: {
  activeModule: AppSnapshot["modules"][number];
  activeLesson?: AppSnapshot["lessons"][number];
  activeLessonIndex?: number;
  activeIndex: number;
  moduleLessons: AppSnapshot["lessons"];
  allLessonsComplete: boolean;
  overviewOpen: boolean;
  setOverviewOpen: (open: boolean) => void;
  isLoading: boolean;
  loadingLabel: string | null;
  onLessonComplete: (lessonId: string) => void | Promise<void>;
  onPractice: () => void | Promise<void> | undefined;
  stickyBottomClass: string;
  compact?: boolean;
}) {
  const inLessonView = Boolean(activeLesson);

  return (
    <article
      className={`flex min-h-[calc(100dvh-12rem)] flex-col rounded-md border border-[#d8d0c3] bg-[#fffaf2] ${
        compact ? "p-4" : "p-5 md:p-7"
      }`}
    >
      {inLessonView ? (
        <div className={compact ? "space-y-2" : "space-y-3"}>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">
              Lesson {(activeLessonIndex ?? 0) + 1}
            </p>
            <h2 className={`font-black text-[#12312f] ${compact ? "mt-1 text-xl" : "mt-1 text-2xl md:text-3xl"}`}>
              {activeLesson?.title}
            </h2>
          </div>
        </div>
      ) : (
        <div className={compact ? "space-y-2" : "space-y-3"}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#d56b2a]">Module {activeIndex + 1}</p>
              <h2 className={`font-black text-[#12312f] ${compact ? "text-xl" : "mt-1 text-2xl md:text-3xl"}`}>
                {activeModule.title}
              </h2>
            </div>
          </div>

          <ModuleOverviewContent
            activeModule={activeModule}
            moduleLessons={moduleLessons}
            overviewOpen={overviewOpen}
            setOverviewOpen={setOverviewOpen}
          />

          <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-[0.12em]">
            {activeModule.startedAt ? (
              <span className="rounded bg-white px-2 py-1 text-[#625847]">
                Started {formatShortDateTime(activeModule.startedAt)}
              </span>
            ) : null}
            {activeModule.completedAt ? (
              <span className="rounded bg-white px-2 py-1 text-[#625847]">
                Completed {formatShortDateTime(activeModule.completedAt)}
              </span>
            ) : null}
          </div>
        </div>
      )}

      <div className="mt-5 flex-1">
        {inLessonView && activeLesson ? (
          <div className="w-full space-y-4">
            {activeLesson.expectations ? (
              <section className="rounded-md border border-[#d8d0c3] bg-white px-4 py-3">
                <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">Lesson expectations</p>
                <div className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#2c2923]">
                  {activeLesson.expectations}
                </div>
              </section>
            ) : null}

            <section>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">Study material</p>
              <div className="mt-3 whitespace-pre-wrap text-base leading-8 text-[#2c2923]">{activeLesson.content}</div>
            </section>
          </div>
        ) : !inLessonView && moduleLessons.length === 0 ? (
          <EmptyState text="No lessons were generated for this module." />
        ) : !inLessonView ? (
          <p className="text-sm font-semibold text-[#625847]">
            Select a lesson from the sidebar to begin studying.
          </p>
        ) : null}
      </div>

      <div
        className={`sticky ${stickyBottomClass} -mx-4 mt-6 border-t border-[#d8d0c3] bg-[#fffaf2]/95 px-4 py-3 backdrop-blur md:-mx-7 [&_button]:!mt-0`}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {inLessonView && activeLesson ? (
            <PrimaryButton
              disabled={isLoading || activeLesson.status === "completed"}
              onClick={() => onLessonComplete(activeLesson.id)}
            >
              {activeLesson.status === "completed"
                ? "Lesson completed"
                : isLoading
                  ? (loadingLabel ?? "Saving lesson...")
                  : "Mark lesson complete"}
            </PrimaryButton>
          ) : null}
          {!inLessonView ? (
            <PrimaryButton disabled={isLoading || !allLessonsComplete} onClick={onPractice}>
              {isLoading
                ? (loadingLabel ?? "Creating practice...")
                : allLessonsComplete
                  ? "Complete module and practice"
                  : "Complete all lessons to unlock practice"}
            </PrimaryButton>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function ResultScreen({
  title,
  submission,
  passMark,
  isLoading,
  loadingLabel,
  primaryLabel,
  primaryLoadingLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: {
  title: string;
  submission: SubmissionState;
  passMark: number;
  isLoading: boolean;
  loadingLabel: string | null;
  primaryLabel: string;
  primaryLoadingLabel: string;
  onPrimary: () => void | Promise<void>;
  secondaryLabel: string;
  onSecondary: () => void;
}) {
  return (
    <section className="result-reveal rounded-md border border-[#d8d0c3] bg-white p-5 shadow-sm md:p-8">
      <div className="rounded-md bg-[#12312f] p-5 text-[#f7f4ed] md:p-7">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-[#f0b429]">{title}</p>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-6xl font-black leading-none">{submission.score}%</p>
            <p className="mt-2 text-sm font-semibold text-[#d8d0c3]">
              {submission.correct}/{submission.total} correct. Pass mark: {passMark}%.
            </p>
          </div>
          <span className="w-fit rounded-md bg-[#f7f4ed] px-4 py-3 text-sm font-black text-[#12312f]">
            {submission.passed ? "Passed" : "Below pass mark"}
          </span>
        </div>
      </div>

      {!submission.passed ? (
        <div className="mt-5 rounded-md border border-[#d56b2a]/40 bg-[#fff7ed] p-4">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#d56b2a]">AI study summary</p>
          <p className="mt-2 text-sm leading-6 text-[#2c2923]">
            {submission.summary?.insight ??
              "The next lesson plan should focus on the topics connected to missed answers before the next attempt."}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <TopicList title="Strengths" items={submission.summary?.strengths ?? []} empty="No strong topic cluster yet." />
            <TopicList
              title="Weaknesses"
              items={submission.summary?.weaknesses ?? []}
              empty="No specific weak topic detected."
            />
          </div>
        </div>
      ) : (
        <div className="mt-5 rounded-md border border-[#2d6a4f]/30 bg-[#e7f4ec] p-4 text-sm leading-6 text-[#12312f]">
          {submission.summary?.insight ??
            "You reached the pass mark. Review the results if you want to inspect each answer, or continue."}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <PrimaryButton disabled={isLoading} onClick={onPrimary}>
          {isLoading ? (loadingLabel ?? primaryLoadingLabel) : primaryLabel}
        </PrimaryButton>
        <SecondaryButton disabled={isLoading} onClick={onSecondary}>
          {secondaryLabel}
        </SecondaryButton>
      </div>
    </section>
  );
}

function ResultBannerActions({
  isLoading,
  loadingLabel,
  primaryLabel,
  primaryLoadingLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: {
  isLoading: boolean;
  loadingLabel: string | null;
  primaryLabel: string;
  primaryLoadingLabel: string;
  onPrimary: () => void | Promise<void>;
  secondaryLabel: string;
  onSecondary: () => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <PrimaryButton disabled={isLoading} onClick={onPrimary}>
        {isLoading ? (loadingLabel ?? primaryLoadingLabel) : primaryLabel}
      </PrimaryButton>
      <SecondaryButton disabled={isLoading} onClick={onSecondary}>
        {secondaryLabel}
      </SecondaryButton>
    </div>
  );
}

function TopicList({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-md bg-white p-3">
      <p className="text-sm font-black text-[#12312f]">{title}</p>
      {items.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {items.map((item) => (
            <span key={item} className="rounded bg-[#f7f4ed] px-2 py-1 text-xs font-bold text-[#625847]">
              {item}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs font-semibold text-[#6a5f4f]">{empty}</p>
      )}
    </div>
  );
}

function moduleStatusLabel(module: AppSnapshot["modules"][number]) {
  if (module.status === "completed" || module.completed) {
    return "Completed";
  }

  if (module.status === "in_progress") {
    return "In progress";
  }

  return "Not started";
}

function lessonStatusLabel(status: AppSnapshot["lessons"][number]["status"]) {
  if (status === "completed") {
    return "Completed";
  }

  if (status === "in_progress") {
    return "In progress";
  }

  return "Not started";
}

function formatShortDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function QuestionSetView({
  title,
  description,
  mode,
  setKey,
  questions,
  answeredByQuestion,
  selectedByQuestion,
  submission,
  isLoading,
  loadingLabel,
  emptyActionLabel,
  emptyStateText = "No questions generated yet.",
  disabled,
  onEmptyAction,
  onSelect,
  onSubmit,
  followUp,
}: {
  title: string;
  description: string;
  mode: "immediate" | "deferred";
  setKey: string;
  questions: Question[];
  answeredByQuestion: Map<string, AppSnapshot["answers"][number]>;
  selectedByQuestion: Record<string, number>;
  submission?: SubmissionState;
  isLoading: boolean;
  loadingLabel: string | null;
  emptyActionLabel: string;
  emptyStateText?: string;
  disabled?: boolean;
  onEmptyAction: () => void;
  onSelect: (question: Question, selectedOptionIndex: number) => void;
  onSubmit?: () => void;
  followUp?: React.ReactNode;
}) {
  const submitted = Boolean(submission);
  const selectedCount = questions.filter((question) => typeof selectedByQuestion[question.id] === "number").length;
  const canSubmit = questions.length > 0 && selectedCount === questions.length && !submitted;

  return (
    <section className="rounded-md border border-[#d8d0c3] bg-white p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-2xl font-black text-[#12312f]">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-[#625847]">{description}</p>
        </div>
        {questions.length === 0 ? (
          <PrimaryButton disabled={disabled || isLoading} onClick={onEmptyAction}>
            {isLoading ? (loadingLabel ?? "Working...") : emptyActionLabel}
          </PrimaryButton>
        ) : null}
      </div>

      {mode === "deferred" && questions.length > 0 ? (
        <div className="result-reveal mt-5 rounded-md border border-[#d8d0c3] bg-[#fffaf2] p-4">
          {submission ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d56b2a]">Submitted</p>
                <p className="text-2xl font-black text-[#12312f]">
                  {submission.score}% ({submission.correct}/{submission.total})
                </p>
              </div>
              <span className="rounded-md bg-[#12312f] px-3 py-2 text-sm font-black text-[#f7f4ed]">
                {submission.passed ? "Passed" : "Below 80%"}
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-semibold text-[#625847]">
                {selectedCount}/{questions.length} answered. Correct answers stay hidden until submit.
              </p>
              {isLoading ? (
                <p className="flex items-center gap-2 text-sm font-black text-[#d56b2a]">
                  <span className="loading-spinner" />
                  {loadingLabel ?? "Marking your answers..."}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <div className="mt-5 grid gap-4">
        {questions.length === 0 ? (
          isLoading ? (
            <LoadingState text={loadingLabel ?? "Preparing questions..."} />
          ) : (
            <EmptyState text={emptyStateText} />
          )
        ) : (
          questions.map((question, index) => {
            const answer = answeredByQuestion.get(question.id);
            const selectedOptionIndex = selectedByQuestion[question.id];
            return (
              <div key={question.id} className="rounded-md border border-[#e5ded2] bg-[#f7f4ed] p-4">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d56b2a]">
                  Question {index + 1} / {question.topic}
                </p>
                <h3 className="mt-2 text-lg font-black leading-7 text-[#12312f]">{question.prompt}</h3>
                <div className="mt-4 grid gap-2">
                  {question.options.map((option, optionIndex) => (
                    <button
                      key={`${setKey}-${question.id}-${optionIndex}`}
                      className={`rounded-md border px-3 py-3 text-left text-sm font-semibold ${
                        mode === "deferred" && selectedOptionIndex === optionIndex && !answer
                          ? "border-[#d56b2a] bg-[#fff7ed] text-[#693916]"
                          : answer?.selectedOptionIndex === optionIndex
                          ? answer.isCorrect
                            ? "border-[#2d6a4f] bg-[#e7f4ec] text-[#12312f]"
                            : "border-[#b42318] bg-[#fff0ed] text-[#66170f]"
                          : answer && question.correctOptionIndex === optionIndex
                            ? "border-[#2d6a4f] bg-[#e7f4ec] text-[#12312f]"
                          : "border-[#d8d0c3] bg-white text-[#2c2923]"
                      }`}
                      disabled={isLoading || (mode === "deferred" ? submitted : Boolean(answer))}
                      type="button"
                      onClick={() => onSelect(question, optionIndex)}
                    >
                      {option}
                      {answer && question.correctOptionIndex === optionIndex ? (
                        <span className="mt-1 block text-xs font-black uppercase tracking-[0.12em]">
                          Correct answer
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
                {answer ? (
                  <div className="result-reveal mt-4 rounded-md bg-white px-3 py-3 text-sm leading-6 text-[#2c2923]">
                    <strong>{answer.isCorrect ? "Correct." : "Review this."}</strong> {answer.explanation}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
      {mode === "deferred" && questions.length > 0 && !submitted ? (
        <div className="sticky bottom-24 z-10 mt-5 rounded-md border border-[#d8d0c3] bg-white/95 p-3 shadow-lg backdrop-blur md:static md:shadow-none">
          <PrimaryButton disabled={!canSubmit || isLoading} onClick={() => onSubmit?.()}>
            {isLoading ? (loadingLabel ?? "Marking your answers...") : "Submit for marking"}
          </PrimaryButton>
          {!canSubmit && !isLoading ? (
            <p className="mt-2 text-center text-xs font-semibold text-[#6a5f4f]">
              Answer every question to unlock marking.
            </p>
          ) : null}
        </div>
      ) : null}
      {followUp ? <div className="mt-5">{followUp}</div> : null}
    </section>
  );
}

function PrimaryButton({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void | Promise<void>;
}) {
  return (
    <button
      className="mt-5 min-h-12 w-full rounded-md bg-[#d56b2a] px-4 py-3 text-sm font-black text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#b9541c] disabled:cursor-not-allowed disabled:bg-[#c9b9a5] disabled:hover:translate-y-0 md:w-auto"
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void | Promise<void>;
}) {
  return (
    <button
      className="mt-5 min-h-12 w-full rounded-md border border-[#12312f] bg-white px-4 py-3 text-sm font-black text-[#12312f] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#f7f4ed] disabled:cursor-not-allowed disabled:border-[#c9b9a5] disabled:text-[#9b8d7b] disabled:hover:translate-y-0 md:w-auto"
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function InlineLoading({ text }: { text: string }) {
  return (
    <div className="mt-4 flex items-center gap-3 rounded-md border border-[#d8d0c3] bg-white px-3 py-3 text-sm font-semibold text-[#625847]">
      <span className="loading-spinner" />
      {text}
    </div>
  );
}

function LoadingState({ text }: { text: string }) {
  return (
    <div className="result-reveal rounded-md border border-dashed border-[#d56b2a] bg-[#fff7ed] p-6 text-[#693916]">
      <div className="flex items-center gap-3">
        <span className="loading-spinner" />
        <div>
          <p className="font-black text-[#12312f]">{text}</p>
          <p className="mt-1 text-sm leading-6 text-[#625847]">
            This can take a moment while the AI reads the knowledge base.
          </p>
        </div>
      </div>
    </div>
  );
}

function ConfettiBurst() {
  const pieces = Array.from({ length: 22 }, (_, index) => index);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto h-48 max-w-md overflow-hidden">
      {pieces.map((piece) => (
        <span
          key={piece}
          className="confetti-piece"
          style={
            {
              "--x": `${(piece % 11) * 9 + 4}%`,
              "--delay": `${(piece % 7) * 70}ms`,
              "--drift": `${piece % 2 === 0 ? 1 : -1}`,
              "--color": ["#d56b2a", "#12312f", "#f0b429", "#2d6a4f"][piece % 4],
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-md border border-dashed border-[#c9b9a5] bg-[#fffaf2] p-5 text-sm font-semibold text-[#625847]">
      {text}
    </div>
  );
}

async function refreshSnapshot(
  setSnapshot: (snapshot: AppSnapshot) => void,
  setMessage: (message: string | null) => void,
) {
  try {
    const response = await fetch("/api/snapshot", { cache: "no-store" });
    setSnapshot(await response.json());
  } catch {
    setMessage("Saved study data could not be loaded.");
  }
}
