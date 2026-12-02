import { describe, expect, it } from "vitest";
import type { Catalog, CatalogUnit } from "@/lib/catalog/types";
import {
  CatalogValidationError,
  isValidWord,
  normalizeWord,
  spellingSignature,
  structureSignature,
  validateCatalog,
} from "@/lib/catalog/validate";

function word(
  id: string,
  value: string,
  sortOrder: number,
  overrides: Partial<CatalogUnit["words"][number]> = {},
) {
  return {
    id,
    word: value,
    meaning: `n. ${value} 的中文`,
    phonetic: `/${value}/`,
    examples: [`I use ${value}.`],
    audioKey: null,
    sortOrder,
    ...overrides,
  };
}

function catalog(): Catalog {
  return {
    version: "catalog-v1",
    units: [
      {
        id: "unit-02",
        title: "第二单元",
        sortOrder: 2,
        words: [word("w_b", "banana", 2), word("w_a", "Apple", 1)],
      },
      {
        id: "unit-01",
        title: "第一单元",
        sortOrder: 1,
        words: [word("w_c", "cat", 1)],
      },
    ],
  };
}

describe("catalog validation", () => {
  it("normalizes words and returns sorted, complete units and words", () => {
    const input = catalog();
    input.units[0].words[0].word = "  Ice   Cream  ";
    input.units[0].words[0].phonetic = null;
    input.units[0].words[0].examples = ["   "];

    const validated = validateCatalog(input);

    expect(validated.units.map((unit) => unit.id)).toEqual([
      "unit-01",
      "unit-02",
    ]);
    expect(validated.units[1].words.map((item) => item.id)).toEqual([
      "w_a",
      "w_b",
    ]);
    expect(validated.units[1].words[1].word).toBe("Ice Cream");
    expect(validated.units[1].words[1].phonetic).toBeNull();
    expect(validated.units[1].words[1].examples).toEqual([]);
  });

  it("accepts up to 3 examples and rejects more than 3", () => {
    const input = catalog();
    input.units[0].words[0].examples = [
      "First sentence.",
      "  Second sentence.  ",
      "Third sentence.",
    ];
    const validated = validateCatalog(input);
    expect(validated.units[1].words[1].examples).toEqual([
      "First sentence.",
      "Second sentence.",
      "Third sentence.",
    ]);

    const invalid = catalog();
    invalid.units[0].words[0].examples = ["1.", "2.", "3.", "4."];
    expect(() => validateCatalog(invalid)).toThrow(CatalogValidationError);
  });

  it("normalizes apostrophes while preserving display capitalization", () => {
    expect(normalizeWord("  Don’t   Stop ")).toBe("Don't Stop");
    expect(isValidWord("Don't Stop")).toBe(true);
    expect(isValidWord("Don't  Stop")).toBe(false);
  });

  it("accepts up to 10 units and rejects sortOrder 11", () => {
    const input = catalog();
    input.units.push({
      id: "unit-10",
      title: "第十单元",
      sortOrder: 10,
      words: [word("w_d", "dog", 1)],
    });
    const validated = validateCatalog(input);
    expect(validated.units.map((unit) => unit.sortOrder)).toEqual([1, 2, 10]);

    const invalid = catalog();
    invalid.units[0].sortOrder = 11;
    expect(() => validateCatalog(invalid)).toThrow(CatalogValidationError);
  });

  it.each([
    {
      label: "wrong version",
      mutate: (value: Catalog) => {
        (value as { version: string }).version = "catalog-v2";
      },
    },
    {
      label: "duplicate word ignoring case",
      mutate: (value: Catalog) => {
        value.units[1].words[0].word = "APPLE";
      },
    },
    {
      label: "invalid audio hash",
      mutate: (value: Catalog) => {
        value.units[0].words[0].audioKey = "ABC";
      },
    },
    {
      label: "untranslated meaning",
      mutate: (value: Catalog) => {
        value.units[0].words[0].meaning = "apple";
      },
    },
    {
      label: "duplicate sort order",
      mutate: (value: Catalog) => {
        value.units[0].words[1].sortOrder = 2;
      },
    },
    {
      label: "non-string example entry",
      mutate: (value: Catalog) => {
        (value.units[0].words[0].examples as unknown[]) = [123];
      },
    },
  ])("rejects $label with issue details", ({ mutate }) => {
    const input = catalog();
    mutate(input);

    let error: unknown;
    try {
      validateCatalog(input);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(CatalogValidationError);
    expect((error as CatalogValidationError).issues.length).toBeGreaterThan(0);
  });
});

describe("catalog signatures", () => {
  it("changes structure only for units, word ids, or spelling", async () => {
    const original = catalog().units[0];
    const originalSig = await structureSignature(original);

    const cosmetic = {
      ...original,
      title: "改名不改结构",
      words: original.words
        .map((item, index) => ({
          ...item,
          meaning: `n. 新释义 ${index}`,
          phonetic: "new",
          examples: ["A new example."],
          audioKey: "a".repeat(64),
          sortOrder: 10 - index,
        }))
        .reverse(),
    };
    expect(await structureSignature(cosmetic)).toBe(originalSig);

    const spelling = {
      ...original,
      words: original.words.map((item, index) =>
        index === 0 ? { ...item, word: "Banana" } : item,
      ),
    };
    expect(await structureSignature(spelling)).not.toBe(originalSig);

    const added = {
      ...original,
      words: [...original.words, word("w_z", "zebra", 3)],
    };
    expect(await structureSignature(added)).not.toBe(originalSig);
  });

  it("changes spelling signatures only for word id or spelling", async () => {
    const original = catalog().units[0].words[1];
    const originalSig = await spellingSignature(original);

    expect(
      await spellingSignature({
        ...original,
        meaning: "n. 完全不同的释义",
        phonetic: null,
        examples: [],
        audioKey: "b".repeat(64),
        sortOrder: 9,
      }),
    ).toBe(originalSig);
    expect(
      await spellingSignature({ ...original, word: "Bananas" }),
    ).not.toBe(originalSig);
    expect(
      await spellingSignature({ ...original, id: "w_new" }),
    ).not.toBe(originalSig);
  });
});
