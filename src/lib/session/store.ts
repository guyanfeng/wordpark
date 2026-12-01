import type { WordStatus } from "@/lib/progress/db";

export type PracticeMode = "unit" | "single";

export interface PracticeResult {
  mode: PracticeMode;
  unitId: string;
  wordIds: string[];
  mistakeCount: number;
  hintCount: number;
  statusBefore: Record<string, WordStatus>;
  statusAfter: Record<string, WordStatus>;
  unitCompleted: boolean;
  finishedAt: number;
}

export interface ExamResult {
  unitId: string;
  correctCount: number;
  total: number;
  score: number;
  passed: boolean;
  bestScore: number;
  unitPassed: boolean;
  isNewBest: boolean;
  unitCompleted: boolean;
  statusBefore: Record<string, WordStatus>;
  statusAfter: Record<string, WordStatus>;
  finishedAt: number;
}

let practiceResult: PracticeResult | null = null;
let examResult: ExamResult | null = null;

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function setPracticeResult(result: PracticeResult): void {
  practiceResult = clone(result);
}

export function getPracticeResult(): PracticeResult | null {
  return practiceResult ? clone(practiceResult) : null;
}

export function clearPracticeResult(): void {
  practiceResult = null;
}

export function setExamResult(result: ExamResult): void {
  examResult = clone(result);
}

export function getExamResult(): ExamResult | null {
  return examResult ? clone(examResult) : null;
}

export function clearExamResult(): void {
  examResult = null;
}

export function clearSessionResults(): void {
  practiceResult = null;
  examResult = null;
}
