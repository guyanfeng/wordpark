import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const demoRoot = path.join(repositoryRoot, "demo");
const outRoot = path.join(repositoryRoot, "out");
const catalogPath = path.join(demoRoot, "catalog.json");
const audioRoot = path.join(demoRoot, "audio");

const argv = process.argv.slice(2);
const apiOnly = argv.includes("--api-only");
const portIndex = argv.indexOf("--port");
const port = portIndex >= 0 ? Number(argv[portIndex + 1]) : 8788;
const host = "127.0.0.1";

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  console.error("无效端口");
  process.exit(1);
}

const MIME_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".mp3", "audio/mpeg"],
  [".ogg", "audio/ogg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".webmanifest", "application/manifest+json"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

function corsHeaders(request) {
  const origin = request.headers.origin;
  if (!origin) {
    return {};
  }
  try {
    const hostname = new URL(origin).hostname;
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1"
    ) {
      return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers":
          "Accept, Content-Type, Range, If-None-Match",
        "Access-Control-Expose-Headers":
          "Accept-Ranges, Content-Length, Content-Range, ETag",
        Vary: "Origin",
      };
    }
  } catch {
    // Unparseable origins receive no CORS permission.
  }
  return {};
}

function sendJson(request, response, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.byteLength,
    "X-Content-Type-Options": "nosniff",
    ...corsHeaders(request),
    ...extraHeaders,
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

function sendError(request, response, status, code, extraHeaders = {}) {
  sendJson(
    request,
    response,
    status,
    { error: { code } },
    extraHeaders,
  );
}

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || size <= 0 || (match[1] === "" && match[2] === "")) {
    return null;
  }
  if (match[1] === "") {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return null;
    }
    return {
      start: Math.max(size - suffixLength, 0),
      end: size - 1,
    };
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] === "" ? size - 1 : Number(match[2]);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(requestedEnd) ||
    start < 0 ||
    start >= size ||
    requestedEnd < start
  ) {
    return null;
  }
  return {
    start,
    end: Math.min(requestedEnd, size - 1),
  };
}

function etagMatches(header, etag) {
  if (!header) {
    return false;
  }
  if (header.trim() === "*") {
    return true;
  }
  return header
    .split(",")
    .map((value) => value.trim().replace(/^W\//, ""))
    .includes(etag.replace(/^W\//, ""));
}

async function serveAudio(request, response, key) {
  if (!/^[0-9a-f]{64}$/.test(key)) {
    sendError(request, response, 400, "INVALID_AUDIO_KEY");
    return;
  }

  const filePath = path.join(audioRoot, `${key}.mp3`);
  let fileStat;
  try {
    fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      throw new Error("not a file");
    }
  } catch {
    sendError(request, response, 404, "AUDIO_NOT_FOUND");
    return;
  }

  const etag = `"${key}"`;
  const commonHeaders = {
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Type": "audio/mpeg",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    ...corsHeaders(request),
  };

  if (etagMatches(request.headers["if-none-match"], etag)) {
    response.writeHead(304, commonHeaders);
    response.end();
    return;
  }

  const rangeHeader = request.headers.range;
  if (!rangeHeader) {
    response.writeHead(200, {
      ...commonHeaders,
      "Content-Length": fileStat.size,
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on("error", () => response.destroy());
    stream.pipe(response);
    return;
  }

  const range = parseRange(rangeHeader, fileStat.size);
  if (!range) {
    sendError(request, response, 416, "RANGE_NOT_SATISFIABLE", {
      "Content-Range": `bytes */${fileStat.size}`,
    });
    return;
  }

  response.writeHead(206, {
    ...commonHeaders,
    "Content-Length": range.end - range.start + 1,
    "Content-Range": `bytes ${range.start}-${range.end}/${fileStat.size}`,
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = createReadStream(filePath, {
    start: range.start,
    end: range.end,
  });
  stream.on("error", () => response.destroy());
  stream.pipe(response);
}

async function serveFile(request, response, filePath, status = 200) {
  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    return false;
  }
  if (!fileStat.isFile()) {
    return false;
  }

  const extension = path.extname(filePath).toLowerCase();
  response.writeHead(status, {
    "Cache-Control": extension === ".html" ? "no-cache" : "public, max-age=3600",
    "Content-Type":
      MIME_TYPES.get(extension) ?? "application/octet-stream",
    "Content-Length": fileStat.size,
    "X-Content-Type-Options": "nosniff",
  });
  if (request.method === "HEAD") {
    response.end();
    return true;
  }

  const stream = createReadStream(filePath);
  stream.on("error", () => response.destroy());
  stream.pipe(response);
  return true;
}

async function serveStatic(request, response, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Bad Request");
    return;
  }
  if (decoded.includes("\0")) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Bad Request");
    return;
  }

  let candidate = path.resolve(outRoot, `.${decoded}`);
  if (candidate !== outRoot && !candidate.startsWith(`${outRoot}${path.sep}`)) {
    sendError(request, response, 404, "NOT_FOUND");
    return;
  }
  if (decoded.endsWith("/")) {
    candidate = path.join(candidate, "index.html");
  }

  if (await serveFile(request, response, candidate)) {
    return;
  }
  if (!path.extname(candidate)) {
    if (await serveFile(request, response, path.join(candidate, "index.html"))) {
      return;
    }
  }

  if (
    await serveFile(
      request,
      response,
      path.join(outRoot, "404.html"),
      404,
    )
  ) {
    return;
  }
  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not Found");
}

async function main() {
  let catalogSource;
  try {
    catalogSource = JSON.parse(await readFile(catalogPath, "utf8"));
  } catch (error) {
    throw new Error(
      `无法读取 ${path.relative(repositoryRoot, catalogPath)}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (
    !catalogSource ||
    catalogSource.version !== "catalog-v1" ||
    !Array.isArray(catalogSource.units)
  ) {
    throw new Error("demo/catalog.json 不是有效的 catalog-v1");
  }

  if (!apiOnly) {
    try {
      const outStat = await stat(path.join(outRoot, "index.html"));
      if (!outStat.isFile()) {
        throw new Error("out/index.html 不存在");
      }
    } catch {
      throw new Error("未找到 out/，请先运行 npm run build");
    }
  }

  const catalogBody = Buffer.from(JSON.stringify(catalogSource));
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const pathname = url.pathname;

      if (pathname === "/api/catalog" || pathname === "/api/catalog/") {
        if (request.method === "OPTIONS") {
          const headers = corsHeaders(request);
          response.writeHead(204, headers);
          response.end();
          return;
        }
        if (request.method !== "GET" && request.method !== "HEAD") {
          sendError(request, response, 405, "METHOD_NOT_ALLOWED", {
            Allow: "GET, HEAD",
          });
          return;
        }
        response.writeHead(200, {
          "Cache-Control": "no-store",
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": catalogBody.byteLength,
          "X-Content-Type-Options": "nosniff",
          ...corsHeaders(request),
        });
        response.end(request.method === "HEAD" ? undefined : catalogBody);
        return;
      }

      if (pathname.startsWith("/api/audio/")) {
        if (request.method === "OPTIONS") {
          const headers = corsHeaders(request);
          response.writeHead(204, headers);
          response.end();
          return;
        }
        if (request.method !== "GET" && request.method !== "HEAD") {
          sendError(request, response, 405, "METHOD_NOT_ALLOWED", {
            Allow: "GET, HEAD",
          });
          return;
        }
        await serveAudio(
          request,
          response,
          pathname.slice("/api/audio/".length),
        );
        return;
      }

      if (pathname.startsWith("/api/")) {
        sendError(request, response, 404, "NOT_FOUND");
        return;
      }

      if (apiOnly) {
        sendError(request, response, 404, "NOT_FOUND");
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" });
        response.end();
        return;
      }
      await serveStatic(request, response, pathname);
    } catch (error) {
      console.error("demo server request failed", error);
      if (!response.headersSent) {
        sendError(request, response, 500, "INTERNAL_ERROR");
      } else {
        response.destroy();
      }
    }
  });

  server.listen(port, host, () => {
    const mode = apiOnly ? "demo API" : "demo preview";
    console.log(`WordPark ${mode}: http://${host}:${port}`);
  });
  server.on("error", (error) => {
    console.error("demo server failed:", error.message);
    process.exit(1);
  });

  const close = () => {
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
