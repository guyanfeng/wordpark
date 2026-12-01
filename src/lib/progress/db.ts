import type { Catalog, CatalogUnit } from "@/lib/catalog/types";
import {
  spellingSignature,
  structureSignature,
} from "@/lib/catalog/validate";

export const PROGRESS_DB_NAME = "wordpark-progress";
export const PROGRESS_DB_VERSION = 1;

const SETTINGS_STORE = "settings";
const UNITS_STORE = "units";
const WORDS_STORE = "words";
const WORDS_UNIT_INDEX = "unitId";

export type WordStatus = "unseen" | "practiced" | "wrong";

export interface WordProgress {
  wordId: string;
  unitId: string;
  status: WordStatus;
  spellingSig: string;
  updatedAt: number;
}

export interface UnitProgress {
  unitId: string;
  structureSig: string;
  bestScore: number | null;
  passed: boolean;
  completed: boolean;
}

export interface Settings {
  soundEnabled: boolean;
}

export interface ProgressSnapshot {
  units: UnitProgress[];
  words: WordProgress[];
  settings: Settings;
}

interface SoundSettingRecord {
  key: "sound";
  value: "on" | "off";
}

interface SchemaSettingRecord {
  key: "schemaVersion";
  value: 1;
}

type SettingRecord = SoundSettingRecord | SchemaSettingRecord;

interface SaveExamResultValue {
  snapshot: ProgressSnapshot;
  unit: UnitProgress;
  bestScore: number;
  passed: boolean;
  isNewBest: boolean;
}

export class ProgressNotReadyError extends Error {
  constructor(message = "Progress storage is not ready", cause?: unknown) {
    super(message);
    this.name = "ProgressNotReadyError";
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export class ProgressConflictError extends Error {
  constructor(
    message = "Progress no longer matches the current catalog",
    cause?: unknown,
  ) {
    super(message);
    this.name = "ProgressConflictError";
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export class ProgressWriteError extends Error {
  constructor(message = "Progress could not be saved", cause?: unknown) {
    super(message);
    this.name = "ProgressWriteError";
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

let databasePromise: Promise<IDBDatabase> | null = null;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    };
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => {
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    };
    transaction.onabort = () => {
      reject(
        transaction.error ??
          new DOMException("IndexedDB transaction aborted", "AbortError"),
      );
    };
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new ProgressNotReadyError("IndexedDB is not available"),
    );
  }

  if (databasePromise) {
    return databasePromise;
  }

  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(PROGRESS_DB_NAME, PROGRESS_DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
        database.createObjectStore(SETTINGS_STORE, { keyPath: "key" });
      }
      if (!database.objectStoreNames.contains(UNITS_STORE)) {
        database.createObjectStore(UNITS_STORE, { keyPath: "unitId" });
      }

      let words: IDBObjectStore;
      if (!database.objectStoreNames.contains(WORDS_STORE)) {
        words = database.createObjectStore(WORDS_STORE, { keyPath: "wordId" });
      } else {
        words = request.transaction!.objectStore(WORDS_STORE);
      }
      if (!words.indexNames.contains(WORDS_UNIT_INDEX)) {
        words.createIndex(WORDS_UNIT_INDEX, "unitId", { unique: false });
      }

      const settings = request.transaction!.objectStore(SETTINGS_STORE);
      settings.put({ key: "schemaVersion", value: 1 } satisfies SchemaSettingRecord);
      settings.put({ key: "sound", value: "on" } satisfies SoundSettingRecord);
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        if (databasePromise === opening) {
          databasePromise = null;
        }
      };
      resolve(database);
    };

    request.onerror = () => {
      reject(
        new ProgressNotReadyError(
          "Could not open local progress",
          request.error,
        ),
      );
    };
    request.onblocked = () => {
      reject(
        new ProgressNotReadyError(
          "Local progress is blocked by another browser tab",
        ),
      );
    };
  });

  databasePromise = opening;
  opening.catch(() => {
    if (databasePromise === opening) {
      databasePromise = null;
    }
  });
  return opening;
}

function settingRecords(settings: unknown[]): Settings {
  const schema = settings.find(
    (record): record is SchemaSettingRecord =>
      typeof record === "object" &&
      record !== null &&
      (record as { key?: unknown }).key === "schemaVersion",
  );
  if (schema && schema.value !== 1) {
    throw new ProgressNotReadyError("Unsupported progress schema");
  }

  const sound = settings.find(
    (record): record is SoundSettingRecord =>
      typeof record === "object" &&
      record !== null &&
      (record as { key?: unknown }).key === "sound",
  );
  return { soundEnabled: sound?.value !== "off" };
}

export async function readProgressSnapshot(): Promise<ProgressSnapshot> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not open local progress", error);
  }

  try {
    const transaction = database.transaction(
      [SETTINGS_STORE, UNITS_STORE, WORDS_STORE],
      "readonly",
    );
    const done = transactionDone(transaction);
    const [units, words, settings] = await Promise.all([
      requestResult(
        transaction.objectStore(UNITS_STORE).getAll() as IDBRequest<
          UnitProgress[]
        >,
      ),
      requestResult(
        transaction.objectStore(WORDS_STORE).getAll() as IDBRequest<
          WordProgress[]
        >,
      ),
      requestResult(
        transaction.objectStore(SETTINGS_STORE).getAll() as IDBRequest<
          SettingRecord[]
        >,
      ),
    ]);
    await done;

    return {
      units: units.sort((left, right) => left.unitId.localeCompare(right.unitId)),
      words: words.sort((left, right) => left.wordId.localeCompare(right.wordId)),
      settings: settingRecords(settings),
    };
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not read local progress", error);
  }
}

interface PreparedUnit {
  unit: CatalogUnit;
  structureSig: string;
  words: Array<{
    wordId: string;
    spellingSig: string;
  }>;
}

async function prepareUnit(unit: CatalogUnit): Promise<PreparedUnit> {
  return {
    unit,
    structureSig: await structureSignature(unit),
    words: await Promise.all(
      unit.words.map(async (word) => ({
        wordId: word.id,
        spellingSig: await spellingSignature(word),
      })),
    ),
  };
}

async function prepareCatalog(catalog: Catalog): Promise<PreparedUnit[]> {
  return Promise.all(catalog.units.map(prepareUnit));
}

function allWordsPracticed(words: WordProgress[]): boolean {
  return words.every((word) => word.status === "practiced");
}

export async function reconcileProgress(
  catalog: Catalog,
): Promise<ProgressSnapshot> {
  const preparedUnits = await prepareCatalog(catalog);
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not open local progress", error);
  }

  try {
    const transaction = database.transaction(
      [UNITS_STORE, WORDS_STORE],
      "readwrite",
    );
    const done = transactionDone(transaction);
    const unitStore = transaction.objectStore(UNITS_STORE);
    const wordStore = transaction.objectStore(WORDS_STORE);
    const [existingUnits, existingWords] = await Promise.all([
      requestResult(unitStore.getAll() as IDBRequest<UnitProgress[]>),
      requestResult(wordStore.getAll() as IDBRequest<WordProgress[]>),
    ]);

    const existingUnitById = new Map(
      existingUnits.map((unit) => [unit.unitId, unit]),
    );
    const existingWordById = new Map(
      existingWords.map((word) => [word.wordId, word]),
    );
    const desiredUnitIds = new Set<string>();
    const desiredWordIds = new Set<string>();
    const now = Date.now();

    for (const prepared of preparedUnits) {
      desiredUnitIds.add(prepared.unit.id);
      const existing = existingUnitById.get(prepared.unit.id);
      const sameStructure = existing?.structureSig === prepared.structureSig;
      const nextUnit: UnitProgress = {
        unitId: prepared.unit.id,
        structureSig: prepared.structureSig,
        bestScore: sameStructure ? (existing?.bestScore ?? null) : null,
        passed: sameStructure ? (existing?.passed ?? false) : false,
        completed: sameStructure ? (existing?.completed ?? false) : false,
      };
      unitStore.put(nextUnit);

      for (const preparedWord of prepared.words) {
        desiredWordIds.add(preparedWord.wordId);
        const existingWord = existingWordById.get(preparedWord.wordId);
        const keep =
          existingWord?.unitId === prepared.unit.id &&
          existingWord.spellingSig === preparedWord.spellingSig;
        const nextWord: WordProgress = keep
          ? existingWord
          : {
              wordId: preparedWord.wordId,
              unitId: prepared.unit.id,
              status: "unseen",
              spellingSig: preparedWord.spellingSig,
              updatedAt: now,
            };
        wordStore.put(nextWord);
      }
    }

    for (const unit of existingUnits) {
      if (!desiredUnitIds.has(unit.unitId)) {
        unitStore.delete(unit.unitId);
      }
    }
    for (const word of existingWords) {
      if (!desiredWordIds.has(word.wordId)) {
        wordStore.delete(word.wordId);
      }
    }

    await done;
  } catch (error) {
    throw new ProgressWriteError("Could not reconcile local progress", error);
  }

  return readProgressSnapshot();
}

function wordAndUnit(catalog: Catalog, wordId: string) {
  for (const unit of catalog.units) {
    const word = unit.words.find((candidate) => candidate.id === wordId);
    if (word) {
      return { unit, word };
    }
  }
  throw new ProgressConflictError(`Word is not in the catalog: ${wordId}`);
}

async function writeWordStatus(
  catalog: Catalog,
  wordId: string,
  statusFor: (hadMistake: boolean) => WordStatus,
  hadMistake: boolean,
): Promise<ProgressSnapshot> {
  const { unit, word } = wordAndUnit(catalog, wordId);
  const [unitSig, wordSig] = await Promise.all([
    structureSignature(unit),
    spellingSignature(word),
  ]);
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not open local progress", error);
  }

  let conflict = false;
  try {
    const transaction = database.transaction(
      [UNITS_STORE, WORDS_STORE],
      "readwrite",
    );
    const done = transactionDone(transaction);
    const unitStore = transaction.objectStore(UNITS_STORE);
    const wordStore = transaction.objectStore(WORDS_STORE);
    const wordsIndex = wordStore.index(WORDS_UNIT_INDEX);
    const [unitProgress, wordProgress, unitWords] = await Promise.all([
      requestResult(
        unitStore.get(unit.id) as IDBRequest<UnitProgress | undefined>,
      ),
      requestResult(
        wordStore.get(word.id) as IDBRequest<WordProgress | undefined>,
      ),
      requestResult(
        wordsIndex.getAll(unit.id) as IDBRequest<WordProgress[]>,
      ),
    ]);

    if (
      !unitProgress ||
      unitProgress.structureSig !== unitSig ||
      !wordProgress ||
      wordProgress.unitId !== unit.id ||
      wordProgress.spellingSig !== wordSig ||
      unitWords.length !== unit.words.length
    ) {
      conflict = true;
      transaction.abort();
    } else {
      const now = Date.now();
      const nextWord: WordProgress = {
        ...wordProgress,
        status: statusFor(hadMistake),
        updatedAt: now,
      };
      wordStore.put(nextWord);

      const nextWords = unitWords.map((record) =>
        record.wordId === nextWord.wordId ? nextWord : record,
      );
      const nextUnit: UnitProgress = {
        ...unitProgress,
        completed:
          unitProgress.completed ||
          (unitProgress.passed && allWordsPracticed(nextWords)),
      };
      unitStore.put(nextUnit);
    }
    await done;
  } catch (error) {
    if (conflict) {
      throw new ProgressConflictError(
        "Local progress belongs to another catalog version",
        error,
      );
    }
    throw new ProgressWriteError("Could not save word progress", error);
  }

  return readProgressSnapshot();
}

export async function recordPracticeResult(
  catalog: Catalog,
  wordId: string,
  hadMistake: boolean,
): Promise<ProgressSnapshot> {
  return writeWordStatus(
    catalog,
    wordId,
    () => (hadMistake ? "wrong" : "practiced"),
    hadMistake,
  );
}

export async function recordWrongAnswer(
  catalog: Catalog,
  wordId: string,
): Promise<ProgressSnapshot> {
  return writeWordStatus(catalog, wordId, () => "wrong", true);
}

export async function saveExamResult(
  catalog: Catalog,
  unitId: string,
  correctCount: number,
  total: number,
): Promise<SaveExamResultValue> {
  const unit = catalog.units.find((candidate) => candidate.id === unitId);
  if (
    !unit ||
    !Number.isInteger(correctCount) ||
    !Number.isInteger(total) ||
    total <= 0 ||
    total !== unit.words.length ||
    correctCount < 0 ||
    correctCount > total
  ) {
    throw new ProgressConflictError(
      "Exam result does not match the current Unit",
    );
  }

  const unitSig = await structureSignature(unit);
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not open local progress", error);
  }

  const score = Math.floor((correctCount / total) * 100);
  let savedUnit: UnitProgress | null = null;
  let isNewBest = false;
  let conflict = false;

  try {
    const transaction = database.transaction(
      [UNITS_STORE, WORDS_STORE],
      "readwrite",
    );
    const done = transactionDone(transaction);
    const unitStore = transaction.objectStore(UNITS_STORE);
    const wordsIndex = transaction
      .objectStore(WORDS_STORE)
      .index(WORDS_UNIT_INDEX);
    const [unitProgress, unitWords] = await Promise.all([
      requestResult(
        unitStore.get(unitId) as IDBRequest<UnitProgress | undefined>,
      ),
      requestResult(
        wordsIndex.getAll(unitId) as IDBRequest<WordProgress[]>,
      ),
    ]);

    if (
      !unitProgress ||
      unitProgress.structureSig !== unitSig ||
      unitWords.length !== unit.words.length
    ) {
      conflict = true;
      transaction.abort();
    } else {
      const bestScore = Math.max(unitProgress.bestScore ?? 0, score);
      isNewBest =
        unitProgress.bestScore === null || score > unitProgress.bestScore;
      const passed = unitProgress.passed || score >= 80;
      savedUnit = {
        ...unitProgress,
        bestScore,
        passed,
        completed:
          unitProgress.completed || (passed && allWordsPracticed(unitWords)),
      };
      unitStore.put(savedUnit);
    }
    await done;
  } catch (error) {
    if (conflict) {
      throw new ProgressConflictError(
        "Local progress belongs to another catalog version",
        error,
      );
    }
    throw new ProgressWriteError("Could not save exam result", error);
  }

  if (!savedUnit) {
    throw new ProgressConflictError(
      "Exam result could not be matched to local progress",
    );
  }

  const snapshot = await readProgressSnapshot();
  return {
    snapshot,
    unit: savedUnit,
    bestScore: savedUnit.bestScore ?? score,
    passed: savedUnit.passed,
    isNewBest,
  };
}

export async function setSoundEnabled(enabled: boolean): Promise<void> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (error) {
    if (error instanceof ProgressNotReadyError) {
      throw error;
    }
    throw new ProgressNotReadyError("Could not open local progress", error);
  }

  try {
    const transaction = database.transaction(SETTINGS_STORE, "readwrite");
    const done = transactionDone(transaction);
    const store = transaction.objectStore(SETTINGS_STORE);
    store.put({ key: "schemaVersion", value: 1 } satisfies SchemaSettingRecord);
    store.put({
      key: "sound",
      value: enabled ? "on" : "off",
    } satisfies SoundSettingRecord);
    await done;
  } catch (error) {
    throw new ProgressWriteError("Could not save sound setting", error);
  }
}

export async function resetProgressForTests(): Promise<void> {
  const database = await databasePromise?.catch(() => null);
  database?.close();
  databasePromise = null;

  if (typeof indexedDB === "undefined") {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(PROGRESS_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => {
      reject(request.error ?? new Error("Could not reset progress"));
    };
    request.onblocked = () => resolve();
  });
}
