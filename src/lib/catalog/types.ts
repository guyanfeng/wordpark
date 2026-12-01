export const CATALOG_VERSION = "catalog-v1" as const;
export type CatalogVersion = typeof CATALOG_VERSION;

export interface CatalogWord {
  id: string;
  word: string;
  meaning: string;
  phonetic: string | null;
  example: string | null;
  audioKey: string | null;
  sortOrder: number;
}

export interface CatalogUnit {
  id: string;
  title: string;
  sortOrder: number;
  words: CatalogWord[];
}

export interface Catalog {
  version: CatalogVersion;
  units: CatalogUnit[];
}
