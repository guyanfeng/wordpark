import path from "node:path";
import {
  formatCatalogValidationError,
  resolveContentPaths,
  validateContent,
} from "./content";

function readArguments(argv: string[]) {
  let catalog = "content/catalog.json";
  let audioDir: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--audio-dir") {
      audioDir = argv[++index];
    } else if (!argument.startsWith("-")) {
      catalog = argument;
    } else {
      throw new Error(`未知参数：${argument}`);
    }
  }
  return { catalog, audioDir };
}

async function main() {
  try {
    const args = readArguments(process.argv.slice(2));
    const content = await validateContent(args.catalog, args.audioDir);
    const wordCount = content.catalog.units.reduce(
      (total, unit) => total + unit.words.length,
      0,
    );
    const paths = resolveContentPaths(args.catalog, args.audioDir);
    console.log(
      `内容有效：${content.catalog.units.length} 个 Unit，${wordCount} 个词，${content.audio.length} 个音频。`,
    );
    console.log(
      `catalog: ${path.relative(process.cwd(), paths.catalogPath)} · audio: ${path.relative(process.cwd(), paths.audioDir)}`,
    );
    if (content.orphanAudioFiles.length > 0) {
      console.warn(
        `提示：有 ${content.orphanAudioFiles.length} 个未被引用的 MP3，不会参与发布。`,
      );
    }
  } catch (error) {
    console.error("内容校验失败：");
    console.error(formatCatalogValidationError(error));
    process.exitCode = 1;
  }
}

void main();
