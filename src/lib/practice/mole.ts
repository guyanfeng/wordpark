import { extractLetters } from "@/lib/practice/balloons";

export const MOLE_HOLE_COUNT = 6;
export const ACTIVE_MOLE_COUNT = 4;

export interface MoleSlot {
  holeIndex: number;
  letter: string;
  isExpected: boolean;
}

const DISTRACTOR_POOL = "EAOIUSTNRDLCMBPFGHYWKVXZJQ".split("");

function shuffleWith<T>(items: T[], rng: () => number): T[] {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function buildMoleWave(
  word: string,
  filledCount: number,
  rng: () => number = Math.random,
): Array<MoleSlot | null> {
  const letters = extractLetters(word);
  if (filledCount < 0 || filledCount >= letters.length) {
    return Array<MoleSlot | null>(MOLE_HOLE_COUNT).fill(null);
  }

  const expected = letters[filledCount];
  const wordRest = Array.from(
    new Set(letters.filter((letter) => letter !== expected)),
  );
  const candidatePool = [
    ...shuffleWith(wordRest, rng),
    ...shuffleWith(
      DISTRACTOR_POOL.filter(
        (letter) => letter !== expected && !wordRest.includes(letter),
      ),
      rng,
    ),
  ];

  const distractors: string[] = [];
  for (const letter of candidatePool) {
    if (letter !== expected && !distractors.includes(letter)) {
      distractors.push(letter);
      if (distractors.length === ACTIVE_MOLE_COUNT - 1) {
        break;
      }
    }
  }

  const holeOrder = shuffleWith([0, 1, 2, 3, 4, 5], rng).slice(
    0,
    ACTIVE_MOLE_COUNT,
  );
  const roles = shuffleWith(
    [
      { letter: expected, isExpected: true },
      ...distractors.map((letter) => ({ letter, isExpected: false })),
    ],
    rng,
  );

  const wave: Array<MoleSlot | null> = Array<MoleSlot | null>(
    MOLE_HOLE_COUNT,
  ).fill(null);
  holeOrder.forEach((holeIndex, idx) => {
    const role = roles[idx];
    if (role) {
      wave[holeIndex] = {
        holeIndex,
        letter: role.letter,
        isExpected: role.isExpected,
      };
    }
  });
  return wave;
}
