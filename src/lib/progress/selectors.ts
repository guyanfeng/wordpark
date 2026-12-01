import type { Catalog, CatalogUnit, CatalogWord } from "@/lib/catalog/types";
import type {
  ProgressSnapshot,
  WordProgress,
  WordStatus,
} from "./db";

export interface WordStateCounts {
  unseen: number;
  practiced: number;
  wrong: number;
  total: number;
}

type RandomSource = () => number;

function wordStatusMap(progress: ProgressSnapshot): Map<string, WordProgress> {
  return new Map(progress.words.map((word) => [word.wordId, word]));
}

function statusOf(
  wordId: string,
  unitId: string,
  progresses: Map<string, WordProgress>,
): WordStatus {
  const record = progresses.get(wordId);
  return record?.unitId === unitId ? record.status : "unseen";
}

export function shuffleWords<T>(
  items: T[],
  rng: RandomSource = Math.random,
): T[] {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function selectPracticeWords(
  unit: CatalogUnit | string,
  catalog: Catalog,
  progress: ProgressSnapshot,
  max = 5,
  rng: RandomSource = Math.random,
): CatalogWord[] {
  const resolvedUnit =
    typeof unit === "string"
      ? catalog.units.find((candidate) => candidate.id === unit)
      : unit;
  if (!resolvedUnit || resolvedUnit.words.length === 0) {
    return [];
  }

  const limit = Math.max(0, Math.floor(max));
  if (limit === 0) {
    return [];
  }

  const progresses = wordStatusMap(progress);
  const groups: Record<WordStatus, CatalogWord[]> = {
    unseen: [],
    wrong: [],
    practiced: [],
  };
  for (const word of resolvedUnit.words) {
    groups[statusOf(word.id, resolvedUnit.id, progresses)].push(word);
  }

  const selected = [
    ...shuffleWords(groups.unseen, rng),
    ...shuffleWords(groups.wrong, rng),
    ...shuffleWords(groups.practiced, rng),
  ].slice(0, Math.min(limit, resolvedUnit.words.length));

  return shuffleWords(selected, rng);
}

export function countWordStates(
  unit: CatalogUnit,
  progress: ProgressSnapshot,
): WordStateCounts {
  const progresses = wordStatusMap(progress);
  const counts: WordStateCounts = {
    unseen: 0,
    practiced: 0,
    wrong: 0,
    total: unit.words.length,
  };

  for (const word of unit.words) {
    counts[statusOf(word.id, unit.id, progresses)] += 1;
  }
  return counts;
}
