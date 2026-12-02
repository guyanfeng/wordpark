import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizeWord } from "../src/lib/catalog/validate";
import {
  formatCatalogValidationError,
  validateContent,
  type ValidatedContent,
} from "./content";

type Target = "dry-run" | "local" | "remote";

interface SeedArguments {
  catalog: string;
  audioDir?: string;
  target: Target;
  bucket: string;
  database: string;
}

function readArguments(argv: string[]): SeedArguments {
  const parsed: SeedArguments = {
    catalog: "content/catalog.json",
    target: "dry-run",
    bucket: "wordpark-audio",
    database: "wordpark",
  };
  const targets = new Set<Target>();

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run" || argument === "--local" || argument === "--remote") {
      targets.add(argument.slice(2) as Target);
    } else if (argument === "--audio-dir") {
      parsed.audioDir = argv[++index];
    } else if (argument === "--bucket") {
      parsed.bucket = argv[++index];
    } else if (argument === "--database") {
      parsed.database = argv[++index];
    } else if (!argument.startsWith("-")) {
      parsed.catalog = argument;
    } else {
      throw new Error(`未知参数：${argument}`);
    }
  }

  if (targets.size > 1) {
    throw new Error("--dry-run、--local、--remote 只能选择一个");
  }
  const [target] = [...targets];
  if (target) {
    parsed.target = target;
  }
  return parsed;
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNullable(value: string | null): string {
  return value === null ? "NULL" : sqlText(value);
}

function buildCatalogSql(content: ValidatedContent): string {
  const statements = ["PRAGMA foreign_keys = ON;"];
  statements.push(
    "DELETE FROM words;",
    "DELETE FROM units;",
    "DELETE FROM audio_assets;",
  );

  for (const unit of content.catalog.units) {
    statements.push(
      `INSERT INTO units (id, title, sort_order) VALUES (${sqlText(unit.id)}, ${sqlText(unit.title)}, ${unit.sortOrder});`,
    );
  }
  for (const asset of content.audio) {
    statements.push(
      `INSERT INTO audio_assets (key, r2_key, mime, bytes, etag) VALUES (${sqlText(asset.key)}, ${sqlText(`audio/v1/${asset.key}.mp3`)}, 'audio/mpeg', ${asset.bytes}, NULL);`,
    );
  }
  for (const unit of content.catalog.units) {
    for (const word of unit.words) {
      statements.push(
        `INSERT INTO words (id, unit_id, word, word_key, meaning, phonetic, examples, audio_key, sort_order) VALUES (${sqlText(word.id)}, ${sqlText(unit.id)}, ${sqlText(word.word)}, ${sqlText(normalizeWord(word.word).toLowerCase())}, ${sqlText(word.meaning)}, ${sqlNullable(word.phonetic)}, ${sqlText(JSON.stringify(word.examples))}, ${sqlNullable(word.audioKey)}, ${word.sortOrder});`,
      );
    }
  }
  return `${statements.join("\n")}\n`;
}

function wranglerPath(): string {
  const binary = process.platform === "win32" ? "wrangler.cmd" : "wrangler";
  return path.resolve(process.cwd(), "node_modules", ".bin", binary);
}

function runWrangler(args: string[]): void {
  execFileSync(wranglerPath(), args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });
}

async function main() {
  let args: SeedArguments;
  let content: ValidatedContent;
  try {
    args = readArguments(process.argv.slice(2));
    content = await validateContent(args.catalog, args.audioDir);
  } catch (error) {
    console.error("发布前校验失败：");
    console.error(formatCatalogValidationError(error));
    process.exitCode = 1;
    return;
  }

  const wordCount = content.catalog.units.reduce(
    (total, unit) => total + unit.words.length,
    0,
  );
  console.log(
    `校验通过：${content.catalog.units.length} 个 Unit，${wordCount} 个词，${content.audio.length} 个音频。`,
  );
  if (content.orphanAudioFiles.length > 0) {
    console.warn(
      `忽略 ${content.orphanAudioFiles.length} 个未引用的 MP3。`,
    );
  }

  if (args.target === "dry-run") {
    console.log("干跑完成：未上传 R2，未修改 D1。使用 --local 或 --remote 执行发布。");
    return;
  }

  const targetFlag = args.target === "remote" ? "--remote" : "--local";

  for (const asset of content.audio) {
    console.log(`上传 R2：${asset.key}.mp3`);
    runWrangler([
      "r2",
      "object",
      "put",
      `${args.bucket}/audio/v1/${asset.key}.mp3`,
      `--file=${asset.filePath}`,
      "--content-type=audio/mpeg",
      "--cache-control=public, max-age=31536000, immutable",
      targetFlag,
    ]);
  }

  const directory = mkdtempSync(path.join(tmpdir(), "wordpark-seed-"));
  const sqlPath = path.join(directory, "catalog.sql");
  try {
    writeFileSync(sqlPath, buildCatalogSql(content), "utf8");
    console.log("R2 上传完成，开始原子替换 D1 catalog。");
    runWrangler([
      "d1",
      "execute",
      args.database,
      `--file=${sqlPath}`,
      targetFlag,
    ]);
    console.log("内容发布完成。");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("内容发布失败：");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
