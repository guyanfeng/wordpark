export const DECOY_COUNT = 2;

export interface BalloonTarget {
  id: string;
  letter: string;
  isDecoy: boolean;
  tone: 0 | 1 | 2 | 3 | 4;
  x: number;
  y: number;
  floatDelayMs: number;
  floatDurationMs: number;
}

const DECOY_POOL = "EAOIUSTNRDLCMBPFGHYWKVXZJQ".split("");

export function extractLetters(word: string): string[] {
  return Array.from(word)
    .filter((char) => /[A-Za-z]/.test(char))
    .map((char) => char.toUpperCase());
}

function shuffleWith<T>(items: T[], rng: () => number): T[] {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function distributeRow(
  count: number,
  minX: number,
  maxX: number,
  baseY: number,
  arcOffset: number,
  offsetHalfStep = false,
): Array<{ x: number; y: number }> {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [{ x: 50, y: baseY }];
  }
  const span = maxX - minX;
  const step = span / (count - 1);
  const shift = offsetHalfStep ? Math.min(4.5, step * 0.22) : 0;
  const center = (count - 1) / 2;
  return Array.from({ length: count }, (_, index) => {
    const normalized = center > 0 ? (index - center) / center : 0;
    const rawX = minX + index * step + (offsetHalfStep ? (index % 2 === 0 ? shift : -shift * 0.4) : 0);
    const x = Math.round(Math.max(minX, Math.min(maxX, rawX)) * 10) / 10;
    const y = Math.round((baseY + (1 - normalized * normalized) * arcOffset) * 10) / 10;
    return { x, y };
  });
}

function layoutPositions(total: number): Array<{ x: number; y: number }> {
  if (total <= 5) {
    return distributeRow(total, 14, 86, 40, -4);
  }
  if (total <= 10) {
    const topCount = Math.ceil(total / 2);
    const bottomCount = total - topCount;
    return [
      ...distributeRow(topCount, 11, 89, 25, -3),
      ...distributeRow(bottomCount, 11, 89, 57, 3, topCount === bottomCount),
    ];
  }
  const row1 = Math.ceil(total / 3);
  const row2 = Math.ceil((total - row1) / 2);
  const row3 = total - row1 - row2;
  return [
    ...distributeRow(row1, 9, 91, 17, -2),
    ...distributeRow(row2, 9, 91, 40, 0, row1 === row2),
    ...distributeRow(row3, 9, 91, 62, 1.5),
  ];
}

export function buildBalloonTargets(
  word: string,
  rng: () => number = Math.random,
): BalloonTarget[] {
  const wordLetters = extractLetters(word);
  if (wordLetters.length === 0) {
    return [];
  }

  const used = new Set(wordLetters);
  const decoyCandidates = shuffleWith(
    DECOY_POOL.filter((letter) => !used.has(letter)),
    rng,
  ).slice(0, DECOY_COUNT);

  const rawEntries: Array<{ letter: string; isDecoy: boolean }> = [
    ...wordLetters.map((letter) => ({ letter, isDecoy: false })),
    ...decoyCandidates.map((letter) => ({ letter, isDecoy: true })),
  ];

  const shuffled = shuffleWith(rawEntries, rng);

  // Ensure non-decoy balloons do not stay in the exact spelling order.
  if (wordLetters.length >= 2) {
    const realIndexes = shuffled.flatMap((entry, index) =>
      entry.isDecoy ? [] : [index],
    );
    const inOrder = realIndexes.every(
      (shuffledIdx, pos) => shuffled[shuffledIdx].letter === wordLetters[pos],
    );
    if (inOrder) {
      const firstIdx = realIndexes[0];
      const diffIdx = realIndexes.find(
        (idx) => shuffled[idx].letter !== shuffled[firstIdx].letter,
      );
      if (diffIdx !== undefined) {
        [shuffled[firstIdx], shuffled[diffIdx]] = [
          shuffled[diffIdx],
          shuffled[firstIdx],
        ];
      } else if (shuffled.length >= 2) {
        [shuffled[0], shuffled[shuffled.length - 1]] = [
          shuffled[shuffled.length - 1],
          shuffled[0],
        ];
      }
    }
  }

  const positions = layoutPositions(shuffled.length);

  return shuffled.map((entry, index) => ({
    id: `balloon-${index}-${entry.letter}`,
    letter: entry.letter,
    isDecoy: entry.isDecoy,
    tone: (index % 5) as 0 | 1 | 2 | 3 | 4,
    x: positions[index].x,
    y: positions[index].y,
    floatDelayMs: (index * 370) % 2400,
    floatDurationMs: 3200 + (index % 4) * 350,
  }));
}
