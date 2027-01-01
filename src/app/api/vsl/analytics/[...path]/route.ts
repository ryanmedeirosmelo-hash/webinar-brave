import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ApiError, handleAnalytics } from "@/lib/vsl/contract";
import { vslDeps } from "@/lib/vsl/server";

export const maxDuration = 60;

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const digest = (value: string) => createHash("sha256").update(value).digest();

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  // Mesma ordem do VTurb: User-Agent, versão e só então o token.
  if (!request.headers.get("user-agent")?.trim()) return reply({ error: "User-Agent is required" }, 403);
  if (request.headers.get("x-api-version") !== "v1") return reply({ error_msg: "404 Route Not Found" }, 404);
  const received = request.headers.get("x-api-token")?.trim();
  if (!received) return reply({ error: "missing token" }, 401);
  const expected = process.env.VSL_API_TOKEN?.trim();
  if (!expected || !timingSafeEqual(digest(received), digest(expected))) {
    return reply({ error: "invalid credentials" }, 401);
  }

  let body: unknown = null;
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {
      return reply({ error: "body is not valid JSON" }, 400);
    }
  }
  try {
    return reply(await handleAnalytics(vslDeps(), {
      method: request.method, path: path.join("/"),
      query: Object.fromEntries(request.nextUrl.searchParams), body,
    }));
  } catch (error) {
    if (error instanceof ApiError) return reply(error.body, error.status);
    console.error("[vsl] analytics", error);
    return reply({ error: "internal error" }, 500);
  }
}

export { handle as GET, handle as POST };
