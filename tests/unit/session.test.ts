import { describe, expect, it, vi } from "vitest";
import {
  clearExamResult,
  clearPracticeResult,
  clearSessionResults,
  getExamResult,
  getPracticeResult,
  setExamResult,
  setPracticeResult,
  type ExamResult,
  type PracticeResult,
} from "@/lib/session/store";

const practiceResult: PracticeResult = {
  mode: "unit",
  unitId: "unit-01",
  wordIds: ["w_apple"],
  mistakeCount: 1,
  hintCount: 2,
  statusBefore: { w_apple: "unseen" },
  statusAfter: { w_apple: "wrong" },
  unitCompleted: false,
  finishedAt: 1,
};

const examResult: ExamResult = {
  unitId: "unit-01",
  correctCount: 5,
  total: 6,
  score: 83,
  passed: true,
  bestScore: 83,
  unitPassed: true,
  isNewBest: true,
  unitCompleted: false,
  statusBefore: { w_apple: "unseen" },
  statusAfter: { w_apple: "unseen" },
  finishedAt: 2,
};

describe("in-memory session results", () => {
  it("stores practice and exam results until explicitly cleared", () => {
    clearSessionResults();
    setPracticeResult(practiceResult);
    setExamResult(examResult);

    expect(getPracticeResult()).toEqual(practiceResult);
    expect(getExamResult()).toEqual(examResult);

    clearPracticeResult();
    expect(getPracticeResult()).toBeNull();
    expect(getExamResult()).toEqual(examResult);

    clearExamResult();
    expect(getExamResult()).toBeNull();
  });

  it("returns copies so pages cannot mutate stored results", () => {
    clearSessionResults();
    setPracticeResult(practiceResult);
    const read = getPracticeResult();
    read!.wordIds.push("w_mutated");
    read!.statusAfter.w_apple = "practiced";

    expect(getPracticeResult()).toEqual(practiceResult);
  });

  it("does not persist after the module is reloaded", async () => {
    clearSessionResults();
    setPracticeResult(practiceResult);
    vi.resetModules();

    const fresh = await import("@/lib/session/store");
    expect(fresh.getPracticeResult()).toBeNull();
  });
});
