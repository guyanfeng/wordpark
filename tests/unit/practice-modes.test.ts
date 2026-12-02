import { describe, expect, it } from "vitest";
import { extractLetters } from "@/lib/practice/balloons";
import {
  ACTIVE_MOLE_COUNT,
  buildMoleWave,
  MOLE_HOLE_COUNT,
} from "@/lib/practice/mole";
import { buildPathBoard } from "@/lib/practice/path-grid";
import {
  findLetterIndexes,
  nextUnrevealedLetter,
} from "@/lib/practice/petal";

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe("buildMoleWave", () => {
  it("places 4 distinct active moles across 6 holes including the expected letter", () => {
    const rng = seededRng(7);
    const wave = buildMoleWave("flower", 2, rng);
    expect(wave).toHaveLength(MOLE_HOLE_COUNT);

    const active = wave.filter((slot) => slot !== null);
    expect(active).toHaveLength(ACTIVE_MOLE_COUNT);

    const expected = active.filter((slot) => slot.isExpected);
    expect(expected).toHaveLength(1);
    expect(expected[0].letter).toBe("O");

    expect(new Set(active.map((slot) => slot.letter)).size).toBe(
      ACTIVE_MOLE_COUNT,
    );
    expect(buildMoleWave("egg", 3, rng).every((slot) => slot === null)).toBe(
      true,
    );
  });
});

describe("buildPathBoard", () => {
  it("builds a contiguous 4-orthogonal path across short and long words", () => {
    const rng = seededRng(99);
    for (const word of [
      "egg",
      "garden",
      "library",
      "neighbourhood",
      "school building",
      "It's After-School",
    ]) {
      const letters = extractLetters(word);
      const board = buildPathBoard(word, rng);

      expect(board.cells).toHaveLength(board.rows * board.cols);
      expect(board.pathOrder).toHaveLength(letters.length);

      for (let step = 0; step < letters.length; step += 1) {
        const coord = board.pathOrder[step];
        const cell = board.cells.find(
          (item) => item.row === coord.row && item.col === coord.col,
        );
        expect(cell).toBeDefined();
        expect(cell!.stepIndex).toBe(step);
        expect(cell!.letter).toBe(letters[step]);

        if (step > 0) {
          const prev = board.pathOrder[step - 1];
          const distance =
            Math.abs(coord.row - prev.row) + Math.abs(coord.col - prev.col);
          expect(distance).toBe(1);
        }
      }

      const decoys = board.cells.filter((cell) => cell.stepIndex === -1);
      expect(decoys.length).toBe(board.rows * board.cols - letters.length);
    }
  });
});

describe("petal helpers", () => {
  it("finds all matching letter indices regardless of punctuation", () => {
    expect(findLetterIndexes("banana", "a")).toEqual([1, 3, 5]);
    expect(findLetterIndexes("banana", "n")).toEqual([2, 4]);
    expect(findLetterIndexes("banana", "z")).toEqual([]);
    expect(findLetterIndexes("It's After-School", "t")).toEqual([1, 5]);
  });

  it("picks the first unrevealed letter for hint", () => {
    expect(nextUnrevealedLetter("banana", new Set([0, 1, 3]))).toBe("N");
    expect(nextUnrevealedLetter("egg", new Set([0, 1, 2]))).toBeNull();
  });
});
