import { createStore } from "zustand/vanilla";

export type StudyStep = "library" | "pretest" | "lessons" | "practice" | "test";

export type StudyState = {
  activeCourseId: string | null;
  selectedDocumentId: string | null;
  step: StudyStep;
  currentQuestionIndex: number;
  currentModuleIndex: number;
  isLoading: boolean;
  error: string | null;
  isOnline: boolean;
  setActiveCourse: (courseId: string | null) => void;
  setSelectedDocument: (documentId: string | null) => void;
  setStep: (step: StudyStep) => void;
  setCurrentQuestionIndex: (index: number) => void;
  setCurrentModuleIndex: (index: number) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  setOnline: (isOnline: boolean) => void;
};

export function createStudyStore() {
  return createStore<StudyState>()((set) => ({
    activeCourseId: null,
    selectedDocumentId: null,
    step: "library",
    currentQuestionIndex: 0,
    currentModuleIndex: 0,
    isLoading: false,
    error: null,
    isOnline: true,
    setActiveCourse: (courseId) => set({ activeCourseId: courseId }),
    setSelectedDocument: (documentId) => set({ selectedDocumentId: documentId }),
    setStep: (step) => set({ step }),
    setCurrentQuestionIndex: (index) => set({ currentQuestionIndex: index }),
    setCurrentModuleIndex: (index) => set({ currentModuleIndex: index }),
    setLoading: (isLoading) => set({ isLoading }),
    setError: (error) => set({ error }),
    setOnline: (isOnline) => set({ isOnline }),
  }));
}
