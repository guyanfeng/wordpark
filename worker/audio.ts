import type { Env, R2Object } from "./env";
import { errorResponse } from "./http";

const AUDIO_KEY_PATTERN = /^[0-9a-f]{64}$/;
const AUDIO_CACHE_CONTROL = "public, max-age=31536000, immutable";

interface ByteRange {
  start: number;
  end: number;
}

function audioHeaders(object: R2Object): HeadersInit {
  return {
    "Accept-Ranges": "bytes",
    "Cache-Control": AUDIO_CACHE_CONTROL,
    "Content-Type": "audio/mpeg",
    ETag: object.httpEtag,
    "X-Content-Type-Options": "nosniff",
  };
}

function etagMatches(header: string | null, etag: string): boolean {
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

function parseRange(value: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || size <= 0 || match[1] === "" && match[2] === "") {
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

function rangeNotSatisfiable(size: number): Response {
  return errorResponse(416, "RANGE_NOT_SATISFIABLE", {
    "Content-Range": `bytes */${size}`,
  });
}

export async function handleAudio(
  request: Request,
  env: Env,
  rawKey: string,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return errorResponse(405, "METHOD_NOT_ALLOWED", {
      Allow: "GET, HEAD",
    });
  }

  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return errorResponse(400, "INVALID_AUDIO_KEY");
  }
  if (!AUDIO_KEY_PATTERN.test(key)) {
    return errorResponse(400, "INVALID_AUDIO_KEY");
  }

  const r2Key = `audio/v1/${key}.mp3`;
  const rangeHeader = request.headers.get("Range");

  try {
    if (!rangeHeader && request.method === "GET") {
      const object = await env.AUDIO.get(r2Key);
      if (!object) {
        return errorResponse(404, "AUDIO_NOT_FOUND");
      }

      const headers = new Headers(audioHeaders(object));
      headers.set("Content-Length", String(object.size));
      if (etagMatches(request.headers.get("If-None-Match"), object.httpEtag)) {
        headers.delete("Content-Length");
        return new Response(null, { status: 304, headers });
      }
      return new Response(object.body, { status: 200, headers });
    }

    const metadata = await env.AUDIO.head(r2Key);
    if (!metadata) {
      return errorResponse(404, "AUDIO_NOT_FOUND");
    }

    if (etagMatches(request.headers.get("If-None-Match"), metadata.httpEtag)) {
      return new Response(null, {
        status: 304,
        headers: audioHeaders(metadata),
      });
    }

    if (!rangeHeader) {
      const headers = new Headers(audioHeaders(metadata));
      headers.set("Content-Length", String(metadata.size));
      return new Response(null, { status: 200, headers });
    }

    const range = parseRange(rangeHeader, metadata.size);
    if (!range) {
      return rangeNotSatisfiable(metadata.size);
    }

    const headers = new Headers(audioHeaders(metadata));
    headers.set("Content-Length", String(range.end - range.start + 1));
    headers.set(
      "Content-Range",
      `bytes ${range.start}-${range.end}/${metadata.size}`,
    );
    if (request.method === "HEAD") {
      return new Response(null, { status: 206, headers });
    }

    const object = await env.AUDIO.get(r2Key, {
      range: {
        offset: range.start,
        length: range.end - range.start + 1,
      },
    });
    if (!object) {
      return errorResponse(404, "AUDIO_NOT_FOUND");
    }

    return new Response(object.body, { status: 206, headers });
  } catch (error) {
    console.error("audio read failed", error);
    return errorResponse(503, "AUDIO_UNAVAILABLE");
  }
}
