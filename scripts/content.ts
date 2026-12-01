import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { Catalog } from "../src/lib/catalog/types";
import {
  validateCatalog,
  type CatalogValidationError,
} from "../src/lib/catalog/validate";

export interface AudioAsset {
  key: string;
  filePath: string;
  bytes: number;
}

export interface ValidatedContent {
  catalog: Catalog;
  catalogPath: string;
  audioDir: string;
  audio: AudioAsset[];
  orphanAudioFiles: string[];
}

export function resolveContentPaths(
  catalogPath: string,
  audioDir?: string,
): { catalogPath: string; audioDir: string } {
  const resolvedCatalog = path.resolve(catalogPath);
  return {
    catalogPath: resolvedCatalog,
    audioDir: path.resolve(audioDir ?? path.join(path.dirname(resolvedCatalog), "audio")),
  };
}

async function sha256File(filePath: string): Promise<string> {
  const contents = await readFile(filePath);
  return createHash("sha256").update(contents).digest("hex");
}

export async function validateContent(
  catalogPath: string,
  audioDir?: string,
): Promise<ValidatedContent> {
  const resolved = resolveContentPaths(catalogPath, audioDir);
  let source: unknown;
  try {
    source = JSON.parse(await readFile(resolved.catalogPath, "utf8"));
  } catch (error) {
    throw new Error(
      `无法读取 catalog ${resolved.catalogPath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const catalog = validateCatalog(source);
  const referencedKeys = [
    ...new Set(
      catalog.units
        .flatMap((unit) => unit.words)
        .map((word) => word.audioKey)
        .filter((key): key is string => Boolean(key)),
    ),
  ].sort();

  const audio: AudioAsset[] = [];
  for (const key of referencedKeys) {
    const filePath = path.join(resolved.audioDir, `${key}.mp3`);
    let contents: Buffer;
    try {
      contents = await readFile(filePath);
    } catch {
      throw new Error(`缺少音频文件：${path.relative(process.cwd(), filePath)}`);
    }
    if (contents.byteLength === 0) {
      throw new Error(`音频文件为空：${path.relative(process.cwd(), filePath)}`);
    }
    const actualHash = await sha256File(filePath);
    if (actualHash !== key) {
      throw new Error(
        `音频哈希不匹配：${path.relative(process.cwd(), filePath)} 的实际哈希是 ${actualHash}`,
      );
    }
    audio.push({ key, filePath, bytes: contents.byteLength });
  }

  let files: string[] = [];
  try {
    files = await readdir(resolved.audioDir);
  } catch {
    if (referencedKeys.length > 0) {
      throw new Error(
        `缺少音频目录：${path.relative(process.cwd(), resolved.audioDir)}`,
      );
    }
  }
  const referenced = new Set(referencedKeys.map((key) => `${key}.mp3`));
  const orphanAudioFiles = files
    .filter((file) => file.endsWith(".mp3") && !referenced.has(file))
    .sort();

  return {
    catalog,
    catalogPath: resolved.catalogPath,
    audioDir: resolved.audioDir,
    audio,
    orphanAudioFiles,
  };
}

export function formatCatalogValidationError(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "issues" in error &&
    Array.isArray((error as CatalogValidationError).issues)
  ) {
    return (error as CatalogValidationError).issues
      .map((issue) => `- ${issue}`)
      .join("\n");
  }
  return error instanceof Error ? error.message : String(error);
}
