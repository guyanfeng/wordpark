import type { CatalogUnit, CatalogWord } from "@/lib/catalog/types";
import type { ProgressSnapshot, WordStatus } from "@/lib/progress/db";

export interface ActiveRoundBase {
  unitId: string;
  words: CatalogWord[];
  statusBefore: Record<string, WordStatus>;
  unitCompletedBefore: boolean;
  startedAt: number;
}

export const PRACTICE_STYLES = [
  "keyboard",
  "balloon",
  "mole",
  "path",
  "petal",
] as const;

export type PracticeStyle = (typeof PRACTICE_STYLES)[number];

export interface ActivePracticeSession extends ActiveRoundBase {
  mode: "unit" | "single";
  style: PracticeStyle;
  returnTo: string | null;
}

const STYLE_STORAGE_KEY = "wordpark.practiceStyle";

export function pickPracticeStyle(
  rng: () => number = Math.random,
): PracticeStyle {
  const index = Math.min(
    PRACTICE_STYLES.length - 1,
    Math.max(0, Math.floor(rng() * PRACTICE_STYLES.length)),
  );
  return PRACTICE_STYLES[index];
}

function isPracticeStyle(value: string | null): value is PracticeStyle {
  return Boolean(
    value && (PRACTICE_STYLES as readonly string[]).includes(value),
  );
}

function resolveSessionStyle(explicit?: PracticeStyle): PracticeStyle {
  if (explicit) {
    return explicit;
  }
  if (typeof window !== "undefined") {
    try {
      const override = window.sessionStorage.getItem(STYLE_STORAGE_KEY);
      if (isPracticeStyle(override)) {
        return override;
      }
    } catch {
      // Ignore storage access failures.
    }
  }
  return pickPracticeStyle();
}

export type ActiveExamSession = ActiveRoundBase;

let activePractice: ActivePracticeSession | null = null;
let activeExam: ActiveExamSession | null = null;

function cloneWord(word: CatalogWord): CatalogWord {
  return { ...word };
}

export function statusMapForUnit(
  unit: CatalogUnit,
  progress: ProgressSnapshot,
): Record<string, WordStatus> {
  const statusByWord = new Map(
    progress.words
      .filter((word) => word.unitId === unit.id)
      .map((word) => [word.wordId, word.status]),
  );
  return Object.fromEntries(
    unit.words.map((word) => [word.id, statusByWord.get(word.id) ?? "unseen"]),
  );
}

function unitCompleted(unitId: string, progress: ProgressSnapshot): boolean {
  return (
    progress.units.find((unit) => unit.unitId === unitId)?.completed ?? false
  );
}

export function createPracticeSession(options: {
  unit: CatalogUnit;
  words: CatalogWord[];
  progress: ProgressSnapshot;
  mode: "unit" | "single";
  style?: PracticeStyle;
  returnTo?: string | null;
}): ActivePracticeSession {
  if (options.words.length === 0) {
    throw new Error("Cannot start practice without words");
  }

  const session: ActivePracticeSession = {
    mode: options.mode,
    style: resolveSessionStyle(options.style),
    unitId: options.unit.id,
    words: options.words.map(cloneWord),
    statusBefore: statusMapForUnit(options.unit, options.progress),
    unitCompletedBefore: unitCompleted(options.unit.id, options.progress),
    returnTo: options.returnTo ?? null,
    startedAt: Date.now(),
  };
  activePractice = session;
  return session;
}

export function createExamSession(options: {
  unit: CatalogUnit;
  words: CatalogWord[];
  progress: ProgressSnapshot;
}): ActiveExamSession {
  if (options.words.length === 0) {
    throw new Error("Cannot start an exam without words");
  }

  const session: ActiveExamSession = {
    unitId: options.unit.id,
    words: options.words.map(cloneWord),
    statusBefore: statusMapForUnit(options.unit, options.progress),
    unitCompletedBefore: unitCompleted(options.unit.id, options.progress),
    startedAt: Date.now(),
  };
  activeExam = session;
  return session;
}

export function getPracticeSessionForQuery(
  unitId: string | null,
  wordId: string | null,
): ActivePracticeSession | null {
  if (!activePractice || Boolean(unitId) === Boolean(wordId)) {
    return null;
  }
  if (activePractice.mode === "unit") {
    return unitId === activePractice.unitId ? activePractice : null;
  }
  return wordId && activePractice.words[0]?.id === wordId
    ? activePractice
    : null;
}

export function getActiveExam(unitId: string | null): ActiveExamSession | null {
  return unitId && activeExam?.unitId === unitId ? activeExam : null;
}

export function clearActivePractice(): void {
  activePractice = null;
}

export function clearActiveExam(): void {
  activeExam = null;
}
