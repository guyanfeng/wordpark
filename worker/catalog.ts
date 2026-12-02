import type { Env } from "./env";
import { errorResponse, jsonResponse } from "./http";

interface CatalogRow {
  unit_id: string;
  unit_title: string;
  unit_sort_order: number;
  word_id: string | null;
  word: string | null;
  meaning: string | null;
  phonetic: string | null;
  examples: string | null;
  audio_key: string | null;
  word_sort_order: number | null;
}

interface CatalogWord {
  id: string;
  word: string;
  meaning: string;
  phonetic: string | null;
  examples: string[];
  audioKey: string | null;
  sortOrder: number;
}

interface CatalogUnit {
  id: string;
  title: string;
  sortOrder: number;
  words: CatalogWord[];
}

function parseExamples(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  } catch {
    return [];
  }
}

const CATALOG_QUERY = `
  SELECT
    u.id AS unit_id,
    u.title AS unit_title,
    u.sort_order AS unit_sort_order,
    w.id AS word_id,
    w.word AS word,
    w.meaning AS meaning,
    w.phonetic AS phonetic,
    w.examples AS examples,
    w.audio_key AS audio_key,
    w.sort_order AS word_sort_order
  FROM units AS u
  LEFT JOIN words AS w ON w.unit_id = u.id
  ORDER BY u.sort_order ASC, w.sort_order ASC
`;

export async function handleCatalog(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== "GET") {
    return errorResponse(405, "METHOD_NOT_ALLOWED", { Allow: "GET" });
  }

  try {
    const result = await env.DB.prepare(CATALOG_QUERY).all<CatalogRow>();
    const units = new Map<string, CatalogUnit>();

    for (const row of result.results) {
      let unit = units.get(row.unit_id);
      if (!unit) {
        unit = {
          id: row.unit_id,
          title: row.unit_title,
          sortOrder: row.unit_sort_order,
          words: [],
        };
        units.set(row.unit_id, unit);
      }

      if (
        row.word_id !== null &&
        row.word !== null &&
        row.meaning !== null &&
        row.word_sort_order !== null
      ) {
        unit.words.push({
          id: row.word_id,
          word: row.word,
          meaning: row.meaning,
          phonetic: row.phonetic,
          examples: parseExamples(row.examples),
          audioKey: row.audio_key,
          sortOrder: row.word_sort_order,
        });
      }
    }

    return jsonResponse({
      version: "catalog-v1",
      units: [...units.values()],
    });
  } catch (error) {
    console.error("catalog query failed", error);
    return errorResponse(500, "CATALOG_UNAVAILABLE");
  }
}
