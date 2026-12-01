import { handleAudio } from "./audio";
import { handleCatalog } from "./catalog";
import type { Env } from "./env";
import { errorResponse } from "./http";

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const pathname = new URL(request.url).pathname;

      if (pathname === "/api/catalog") {
        return handleCatalog(request, env);
      }

      const audioMatch = /^\/api\/audio\/([^/]+)$/.exec(pathname);
      if (audioMatch) {
        return handleAudio(request, env, audioMatch[1]);
      }

      return errorResponse(404, "NOT_FOUND");
    } catch (error) {
      console.error("worker request failed", error);
      return errorResponse(500, "INTERNAL_ERROR");
    }
  },
};

export default worker;
