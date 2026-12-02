import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Catalog } from "@/lib/catalog/types";
import {
  countWordStates,
  selectPracticeWords,
} from "@/lib/progress/selectors";
import {
  ProgressConflictError,
  readProgressSnapshot,
  reconcileProgress,
  recordPracticeResult,
  recordWrongAnswer,
  resetProgressForTests,
  saveExamResult,
  setSoundEnabled,
} from "@/lib/progress/db";

const words = [
  ["w_apple", "apple"],
  ["w_banana", "banana"],
  ["w_cat", "cat"],
  ["w_dog", "dog"],
  ["w_egg", "egg"],
  ["w_fish", "fish"],
] as const;

function catalog(): Catalog {
  return {
    version: "catalog-v1",
    units: [
      {
        id: "unit-01",
        title: "测试单元",
        sortOrder: 1,
        words: words.map(([id, word], index) => ({
          id,
          word,
          meaning: `n. ${word} 释义`,
          phonetic: null,
          examples: [],
          audioKey: null,
          sortOrder: index + 1,
        })),
      },
    ],
  };
}

beforeEach(async () => {
  await resetProgressForTests();
});

describe("progress reconciliation", () => {
  it("initializes units and words as unseen", async () => {
    const snapshot = await reconcileProgress(catalog());

    expect(snapshot.units).toHaveLength(1);
    expect(snapshot.units[0]).toMatchObject({
      unitId: "unit-01",
      bestScore: null,
      passed: false,
      completed: false,
    });
    expect(snapshot.units[0].structureSig).toMatch(/^sig:v1:/);
    expect(snapshot.words).toHaveLength(6);
    expect(snapshot.words.every((word) => word.status === "unseen")).toBe(true);
    expect((await readProgressSnapshot()).words).toHaveLength(6);
  });

  it("keeps status, score, and completion for cosmetic changes", async () => {
    const original = catalog();
    await reconcileProgress(original);
    for (const [wordId] of words) {
      await recordPracticeResult(original, wordId, false);
    }
    const saved = await saveExamResult(original, "unit-01", 6, 6);
    expect(saved.unit.completed).toBe(true);

    await recordPracticeResult(original, "w_apple", true);
    const cosmetic = catalog();
    cosmetic.units[0].title = "新名字";
    cosmetic.units[0].words[0] = {
      ...cosmetic.units[0].words[0],
      meaning: "n. 新释义",
      phonetic: "ˈæpəl",
      examples: ["A new example."],
      audioKey: "a".repeat(64),
      sortOrder: 6,
    };
    cosmetic.units[0].words.reverse();

    const snapshot = await reconcileProgress(cosmetic);
    const unit = snapshot.units[0];
    expect(unit).toMatchObject({
      bestScore: 100,
      passed: true,
      completed: true,
    });
    expect(
      snapshot.words.find((word) => word.wordId === "w_apple")?.status,
    ).toBe("wrong");
  });

  it("clears unit results and resets only spelling-changed words", async () => {
    const original = catalog();
    await reconcileProgress(original);
    await recordPracticeResult(original, "w_apple", false);
    await recordWrongAnswer(original, "w_banana");

    const changed = catalog();
    changed.units[0].words[1].word = "bananas";
    const snapshot = await reconcileProgress(changed);

    expect(snapshot.units[0]).toMatchObject({
      bestScore: null,
      passed: false,
      completed: false,
    });
    expect(
      snapshot.words.find((word) => word.wordId === "w_apple")?.status,
    ).toBe("practiced");
    expect(
      snapshot.words.find((word) => word.wordId === "w_banana")?.status,
    ).toBe("unseen");
  });

  it("reports a conflict when writing against a stale catalog", async () => {
    await reconcileProgress(catalog());
    const changed = catalog();
    changed.units[0].words[0].word = "apples";
    await reconcileProgress(changed);

    await expect(
      recordPracticeResult(catalog(), "w_apple", false),
    ).rejects.toBeInstanceOf(ProgressConflictError);
  });
});

describe("word and exam progress", () => {
  it("sets wrong without changing correct exam answers and preserves cumulative pass", async () => {
    const current = catalog();
    await reconcileProgress(current);
    await recordWrongAnswer(current, "w_apple");

    const first = await saveExamResult(current, "unit-01", 5, 6);
    expect(first.bestScore).toBe(83);
    expect(first.passed).toBe(true);
    expect(first.isNewBest).toBe(true);
    expect(
      first.snapshot.words.find((word) => word.wordId === "w_apple")?.status,
    ).toBe("wrong");

    const second = await saveExamResult(current, "unit-01", 0, 6);
    expect(second.bestScore).toBe(83);
    expect(second.passed).toBe(true);
    expect(second.isNewBest).toBe(false);
    expect(second.unit.completed).toBe(false);
  });

  it("locks completion once all words are practiced and the unit passes", async () => {
    const current = catalog();
    await reconcileProgress(current);
    for (const [wordId] of words) {
      await recordPracticeResult(current, wordId, false);
    }

    const passed = await saveExamResult(current, "unit-01", 5, 6);
    expect(passed.unit.completed).toBe(true);

    const laterWrong = await recordPracticeResult(
      current,
      "w_apple",
      true,
    );
    expect(laterWrong.units[0].completed).toBe(true);
    expect(
      laterWrong.words.find((word) => word.wordId === "w_apple")?.status,
    ).toBe("wrong");

    const spellingChanged = catalog();
    spellingChanged.units[0].words[0].word = "apples";
    const reset = await reconcileProgress(spellingChanged);
    expect(reset.units[0]).toMatchObject({
      bestScore: null,
      passed: false,
      completed: false,
    });
  });

  it("stores the sound setting", async () => {
    await setSoundEnabled(false);
    expect((await readProgressSnapshot()).settings.soundEnabled).toBe(false);
    await setSoundEnabled(true);
    expect((await readProgressSnapshot()).settings.soundEnabled).toBe(true);
  });
});

describe("practice selectors", () => {
  it("counts states and selects unseen, then wrong, then practiced", async () => {
    const current = catalog();
    await reconcileProgress(current);
    await recordPracticeResult(current, "w_apple", false);
    await recordWrongAnswer(current, "w_banana");
    const snapshot = await readProgressSnapshot();

    expect(countWordStates(current.units[0], snapshot)).toEqual({
      unseen: 4,
      practiced: 1,
      wrong: 1,
      total: 6,
    });

    const selected = selectPracticeWords(
      current.units[0],
      current,
      snapshot,
      5,
      () => 0,
    );
    expect(selected).toHaveLength(5);
    expect(new Set(selected.map((word) => word.id)).size).toBe(5);
    expect(selected.some((word) => word.id === "w_banana")).toBe(true);

    const all = selectPracticeWords(
      "unit-01",
      current,
      snapshot,
      10,
      () => 0.5,
    );
    expect(all).toHaveLength(6);
  });
});
