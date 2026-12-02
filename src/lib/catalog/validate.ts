import {
  CATALOG_VERSION,
  type Catalog,
  type CatalogUnit,
  type CatalogWord,
} from "./types";

const WORD_PATTERN = /^(?=.{1,40}$)[A-Za-z]+(?:[ '-][A-Za-z]+)*$/;
const AUDIO_KEY_PATTERN = /^[0-9a-f]{64}$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const CJK_PATTERN = /[\u3400-\u9fff]/;

type UnknownRecord = Record<string, unknown>;

export class CatalogValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(issues[0] ?? "Catalog validation failed");
    this.name = "CatalogValidationError";
    this.issues = issues;
  }
}

export function normalizeWord(value: string): string {
  return value
    .trim()
    .replace(/ +/g, " ")
    .replace(/[\u2018\u2019\u02BC]/g, "'");
}

export function isValidWord(value: string): boolean {
  return WORD_PATTERN.test(value);
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalText(
  value: unknown,
  path: string,
  issues: string[],
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    issues.push(`${path} 必须是字符串或 null`);
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const MAX_EXAMPLES = 3;

function readExamples(
  value: unknown,
  path: string,
  issues: string[],
): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    issues.push(`${path} 必须是字符串数组`);
    return [];
  }

  const examples: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (typeof item !== "string") {
      issues.push(`${path}[${index}] 必须是字符串`);
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length > 0) {
      examples.push(trimmed);
    }
  }

  if (examples.length > MAX_EXAMPLES) {
    issues.push(`${path} 最多 ${MAX_EXAMPLES} 条例句`);
    return examples.slice(0, MAX_EXAMPLES);
  }
  return examples;
}

function readId(
  value: unknown,
  path: string,
  issues: string[],
): string | null {
  if (typeof value !== "string") {
    issues.push(`${path} 必须是非空字符串`);
    return null;
  }

  const id = value.trim();
  if (!ID_PATTERN.test(id)) {
    issues.push(`${path} 只能包含字母、数字、点、下划线、冒号或连字符`);
    return null;
  }
  return id;
}

function readSortOrder(
  value: unknown,
  path: string,
  max: number,
  issues: string[],
): number | null {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max) {
    issues.push(`${path} 必须是 1–${max} 的整数`);
    return null;
  }
  return value as number;
}

function readWord(
  input: unknown,
  path: string,
  issues: string[],
  seenIds: Set<string>,
  seenWords: Set<string>,
): CatalogWord | null {
  if (!isRecord(input)) {
    issues.push(`${path} 必须是对象`);
    return null;
  }

  const id = readId(input.id, `${path}.id`, issues);
  if (id) {
    if (seenIds.has(id)) {
      issues.push(`${path}.id 重复：${id}`);
    }
    seenIds.add(id);
  }

  let word: string | null = null;
  if (typeof input.word !== "string") {
    issues.push(`${path}.word 必须是字符串`);
  } else {
    const normalized = normalizeWord(input.word);
    if (!isValidWord(normalized)) {
      issues.push(`${path}.word 不是合法的英文单词或词组`);
    } else {
      const wordKey = normalized.toLowerCase();
      if (seenWords.has(wordKey)) {
        issues.push(`${path}.word 与其他词条重复：${normalized}`);
      }
      seenWords.add(wordKey);
      word = normalized;
    }
  }

  let meaning: string | null = null;
  if (typeof input.meaning !== "string" || input.meaning.trim().length === 0) {
    issues.push(`${path}.meaning 必须是非空字符串`);
  } else {
    meaning = input.meaning.trim();
    if (!CJK_PATTERN.test(meaning)) {
      issues.push(`${path}.meaning 必须包含中文释义`);
    }
  }

  const phonetic = readOptionalText(input.phonetic, `${path}.phonetic`, issues);
  const examples = readExamples(input.examples, `${path}.examples`, issues);

  let audioKey: string | null = null;
  if (input.audioKey !== undefined && input.audioKey !== null) {
    if (
      typeof input.audioKey !== "string" ||
      !AUDIO_KEY_PATTERN.test(input.audioKey)
    ) {
      issues.push(`${path}.audioKey 必须是 64 位小写十六进制或 null`);
    } else {
      audioKey = input.audioKey;
    }
  }

  const sortOrder = readSortOrder(
    input.sortOrder,
    `${path}.sortOrder`,
    10,
    issues,
  );

  if (!id || !word || !meaning || sortOrder === null) {
    return null;
  }

  return {
    id,
    word,
    meaning,
    phonetic,
    examples,
    audioKey,
    sortOrder,
  };
}

export function validateCatalog(input: unknown): Catalog {
  if (!isRecord(input)) {
    throw new CatalogValidationError(["catalog 必须是对象"]);
  }

  const issues: string[] = [];
  if (input.version !== CATALOG_VERSION) {
    issues.push(`catalog.version 必须是 "${CATALOG_VERSION}"`);
  }
  if (!Array.isArray(input.units)) {
    throw new CatalogValidationError([
      ...issues,
      "catalog.units 必须是数组",
    ]);
  }

  const units: CatalogUnit[] = [];
  const seenUnitIds = new Set<string>();
  const seenUnitOrders = new Set<number>();
  const seenWordIds = new Set<string>();
  const seenWords = new Set<string>();

  input.units.forEach((rawUnit, unitIndex) => {
    const path = `catalog.units[${unitIndex}]`;
    if (!isRecord(rawUnit)) {
      issues.push(`${path} 必须是对象`);
      return;
    }

    const id = readId(rawUnit.id, `${path}.id`, issues);
    if (id) {
      if (seenUnitIds.has(id)) {
        issues.push(`${path}.id 重复：${id}`);
      }
      seenUnitIds.add(id);
    }

    const title =
      typeof rawUnit.title === "string" ? rawUnit.title.trim() : "";
    if (!title) {
      issues.push(`${path}.title 必须是非空字符串`);
    }

    const sortOrder = readSortOrder(
      rawUnit.sortOrder,
      `${path}.sortOrder`,
      10,
      issues,
    );
    if (sortOrder !== null) {
      if (seenUnitOrders.has(sortOrder)) {
        issues.push(`${path}.sortOrder 重复：${sortOrder}`);
      }
      seenUnitOrders.add(sortOrder);
    }

    if (!Array.isArray(rawUnit.words)) {
      issues.push(`${path}.words 必须是数组`);
      return;
    }

    const seenWordOrders = new Set<number>();
    const words: CatalogWord[] = [];
    rawUnit.words.forEach((rawWord, wordIndex) => {
      const wordPath = `${path}.words[${wordIndex}]`;
      if (
        isRecord(rawWord) &&
        Number.isInteger(rawWord.sortOrder) &&
        seenWordOrders.has(rawWord.sortOrder as number)
      ) {
        issues.push(`${wordPath}.sortOrder 重复：${rawWord.sortOrder}`);
      }
      if (isRecord(rawWord) && Number.isInteger(rawWord.sortOrder)) {
        seenWordOrders.add(rawWord.sortOrder as number);
      }

      const word = readWord(
        rawWord,
        wordPath,
        issues,
        seenWordIds,
        seenWords,
      );
      if (word) {
        words.push(word);
      }
    });

    if (id && title && sortOrder !== null) {
      units.push({
        id,
        title,
        sortOrder,
        words: words.sort(
          (left, right) =>
            left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
        ),
      });
    }
  });

  if (issues.length > 0) {
    throw new CatalogValidationError(issues);
  }

  return {
    version: CATALOG_VERSION,
    units: units.sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
    ),
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function structureSignature(unit: CatalogUnit): Promise<string> {
  const words = unit.words
    .map((word) => `${word.id}\t${word.word.trim()}`)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
    .join("\n");
  const canonical = `v1\n${unit.id}\n${words}`;
  return `sig:v1:${await sha256Hex(canonical)}`;
}

export async function spellingSignature(word: CatalogWord): Promise<string> {
  return `wsig:v1:${await sha256Hex(`${word.id}\n${word.word.trim()}`)}`;
}
