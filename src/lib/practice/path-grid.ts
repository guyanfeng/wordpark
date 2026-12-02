import { extractLetters } from "@/lib/practice/balloons";

export interface PathCell {
  row: number;
  col: number;
  letter: string;
  stepIndex: number;
}

export interface PathBoard {
  rows: number;
  cols: number;
  cells: PathCell[];
  pathOrder: Array<{ row: number; col: number }>;
}

const DECOY_LETTERS = "EAOIUSTNRDLCMBPFGHYWKVXZJQ".split("");
const DIRECTIONS = [
  { dr: -1, dc: 0 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
  { dr: 0, dc: 1 },
] as const;

function shuffleWith<T>(items: T[], rng: () => number): T[] {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function generateRandomizedPath(
  rows: number,
  cols: number,
  targetLength: number,
  rng: () => number,
): Array<{ row: number; col: number }> | null {
  const startCandidates = shuffleWith(
    Array.from({ length: rows * cols }, (_, index) => ({
      row: Math.floor(index / cols),
      col: index % cols,
    })),
    rng,
  );

  let budget = 250;

  for (const start of startCandidates) {
    if (budget <= 0) {
      break;
    }
    const visited = new Set<string>([`${start.row},${start.col}`]);
    const path = [start];

    const dfs = (row: number, col: number): boolean => {
      if (path.length === targetLength) {
        return true;
      }
      if (budget <= 0) {
        return false;
      }
      budget -= 1;

      const neighbors = shuffleWith([...DIRECTIONS], rng);
      for (const { dr, dc } of neighbors) {
        const nextRow = row + dr;
        const nextCol = col + dc;
        if (
          nextRow < 0 ||
          nextRow >= rows ||
          nextCol < 0 ||
          nextCol >= cols
        ) {
          continue;
        }
        const key = `${nextRow},${nextCol}`;
        if (visited.has(key)) {
          continue;
        }
        visited.add(key);
        path.push({ row: nextRow, col: nextCol });
        if (dfs(nextRow, nextCol)) {
          return true;
        }
        path.pop();
        visited.delete(key);
      }
      return false;
    };

    if (dfs(start.row, start.col)) {
      return path;
    }
  }

  return null;
}

function serpentinePath(
  rows: number,
  cols: number,
  targetLength: number,
  rng: () => number,
): Array<{ row: number; col: number }> {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const coords: Array<{ row: number; col: number }> = [];

  for (let r = 0; r < rows; r += 1) {
    const colOrder =
      r % 2 === 0
        ? Array.from({ length: cols }, (_, c) => c)
        : Array.from({ length: cols }, (_, c) => cols - 1 - c);
    for (const c of colOrder) {
      coords.push({
        row: flipV ? rows - 1 - r : r,
        col: flipH ? cols - 1 - c : c,
      });
    }
  }

  return coords.slice(0, targetLength);
}

export function buildPathBoard(
  word: string,
  rng: () => number = Math.random,
): PathBoard {
  const letters = extractLetters(word);
  const rows = 3;
  const cols =
    letters.length <= 8
      ? 4
      : letters.length <= 12
        ? 5
        : Math.max(6, Math.ceil(letters.length / 3));

  if (letters.length === 0) {
    return { rows, cols, cells: [], pathOrder: [] };
  }

  const pathOrder =
    generateRandomizedPath(rows, cols, letters.length, rng) ??
    serpentinePath(rows, cols, letters.length, rng);

  const stepByKey = new Map<string, number>();
  pathOrder.forEach((coord, stepIndex) => {
    stepByKey.set(`${coord.row},${coord.col}`, stepIndex);
  });

  const cells: PathCell[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const stepIndex = stepByKey.get(`${row},${col}`) ?? -1;
      if (stepIndex >= 0) {
        cells.push({
          row,
          col,
          letter: letters[stepIndex],
          stepIndex,
        });
        continue;
      }

      const forbidden = new Set<string>();
      for (const { dr, dc } of DIRECTIONS) {
        const neighborStep = stepByKey.get(`${row + dr},${col + dc}`);
        if (
          neighborStep !== undefined &&
          neighborStep + 1 < letters.length
        ) {
          forbidden.add(letters[neighborStep + 1]);
        }
      }

      const shuffledDecoys = shuffleWith(DECOY_LETTERS, rng);
      const safeLetter =
        shuffledDecoys.find((letter) => !forbidden.has(letter)) ??
        shuffledDecoys[0];
      cells.push({
        row,
        col,
        letter: safeLetter,
        stepIndex: -1,
      });
    }
  }

  return { rows, cols, cells, pathOrder };
}
