import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Catalog } from "@/lib/catalog/types";
import {
  buildBalloonTargets,
  DECOY_COUNT,
  extractLetters,
} from "@/lib/practice/balloons";
import { reconcileProgress, resetProgressForTests } from "@/lib/progress/db";
import {
  clearActivePractice,
  createPracticeSession,
  pickPracticeStyle,
  PRACTICE_STYLES,
} from "@/lib/session/active";

function sampleCatalog(): Catalog {
  return {
    version: "catalog-v1",
    units: [
      {
        id: "unit-01",
        title: "测试单元",
        sortOrder: 1,
        words: [
          {
            id: "w-library",
            word: "library",
            meaning: "图书馆",
            phonetic: "/ˈlaɪbrəri/",
            examples: ["I go to the library."],
            audioKey: null,
            sortOrder: 1,
          },
        ],
      },
    ],
  };
}

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

beforeEach(async () => {
  clearActivePractice();
  await resetProgressForTests();
});

describe("practice style selection", () => {
  it("picks across all 5 modes evenly based on rng", () => {
    expect(pickPracticeStyle(() => 0)).toBe("keyboard");
    expect(pickPracticeStyle(() => 0.19)).toBe("keyboard");
    expect(pickPracticeStyle(() => 0.2)).toBe("balloon");
    expect(pickPracticeStyle(() => 0.4)).toBe("mole");
    expect(pickPracticeStyle(() => 0.6)).toBe("path");
    expect(pickPracticeStyle(() => 0.8)).toBe("petal");
    expect(pickPracticeStyle(() => 0.999)).toBe("petal");
  });

  it("supports explicit style override and defaults to a valid style", async () => {
    const catalog = sampleCatalog();
    const progress = await reconcileProgress(catalog);
    const unit = catalog.units[0];

    for (const style of PRACTICE_STYLES) {
      const session = createPracticeSession({
        unit,
        words: unit.words,
        progress,
        mode: "unit",
        style,
      });
      expect(session.style).toBe(style);
    }

    const autoSession = createPracticeSession({
      unit,
      words: unit.words,
      progress,
      mode: "unit",
    });
    expect(PRACTICE_STYLES).toContain(autoSession.style);
  });
});

describe("buildBalloonTargets", () => {
  it("keeps exact word letters plus 2 distinct non-word decoys across lengths", () => {
    for (const word of ["egg", "library", "It's After-School", "school building"]) {
      const expectedLetters = extractLetters(word);
      const targets = buildBalloonTargets(word, seededRng(42));

      expect(targets).toHaveLength(expectedLetters.length + DECOY_COUNT);

      const realLetters = targets
        .filter((item) => !item.isDecoy)
        .map((item) => item.letter);
      expect(realLetters.slice().sort()).toEqual(expectedLetters.slice().sort());
      if (new Set(expectedLetters).size > 1) {
        expect(realLetters).not.toEqual(expectedLetters);
      }

      const decoys = targets.filter((item) => item.isDecoy);
      expect(decoys).toHaveLength(DECOY_COUNT);
      expect(new Set(decoys.map((item) => item.letter)).size).toBe(DECOY_COUNT);

      const wordSet = new Set(expectedLetters);
      for (const decoy of decoys) {
        expect(wordSet.has(decoy.letter)).toBe(false);
      }

      expect(new Set(targets.map((item) => item.id)).size).toBe(targets.length);
      for (const target of targets) {
        expect(target.x).toBeGreaterThanOrEqual(8);
        expect(target.x).toBeLessThanOrEqual(92);
        expect(target.y).toBeGreaterThanOrEqual(14);
        expect(target.y).toBeLessThanOrEqual(70);
      }
    }
  });
});
