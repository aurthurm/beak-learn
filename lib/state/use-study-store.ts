"use client";

import { useStore } from "zustand";
import { createStudyStore, type StudyState } from "./study-store";

type StudyStore = ReturnType<typeof createStudyStore>;

let browserStore: StudyStore | undefined;

function getStore() {
  if (!browserStore) {
    browserStore = createStudyStore();
  }

  return browserStore;
}

export function useStudyStore<T>(selector: (state: StudyState) => T) {
  return useStore(getStore(), selector);
}
