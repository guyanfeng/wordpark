import type { Catalog } from "./types";
import { validateCatalog } from "./validate";

export class CatalogApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null) {
    super(code ?? "Catalog request failed");
    this.name = "CatalogApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedBase(value: string | undefined): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

export function apiBaseFromEnv(): string {
  return normalizedBase(process.env.NEXT_PUBLIC_API_BASE);
}

async function responseErrorCode(response: Response): Promise<string | null> {
  try {
    const payload: unknown = await response.json();
    if (
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.code === "string"
    ) {
      return payload.error.code;
    }
  } catch {
    // Invalid upstream error bodies are represented by the HTTP status alone.
  }
  return null;
}

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch(`${apiBaseFromEnv()}/api/catalog`, {
    signal,
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new CatalogApiError(
      response.status,
      await responseErrorCode(response),
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CatalogApiError(response.status, "INVALID_RESPONSE");
  }

  return validateCatalog(payload);
}

export function getAudioUrl(audioKey: string | null): string | null {
  if (!audioKey || !/^[0-9a-f]{64}$/.test(audioKey)) {
    return null;
  }
  return `${apiBaseFromEnv()}/api/audio/${audioKey}`;
}
