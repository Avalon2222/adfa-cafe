import { askModel, readContext } from "@/lib/chat/ai";
import type { Turn } from "@/lib/chat/ai";
import { detectLang } from "@/lib/chat/nlu";
import type { ChatApiReply } from "@/lib/chat/types";
import { LIMIT_PER_WINDOW, originAllowed, rateLimit } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_HISTORY = 10;
const MAX_LENGTH = 400;

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
}

/**
 * Mode AI Bara. Tanpa GROQ_API_KEY, atau saat semua model sibuk, jawabannya "unavailable"
 * dan browser memakai jawaban mode cepat. Isi percakapan tidak disimpan dan tidak dicatat:
 * log hanya memuat model yang menjawab dan lamanya.
 */
export async function POST(request: Request) {
  if (!originAllowed(request.headers)) return json(403, { error: "forbidden" });

  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0]!.trim() || "anon";
  const quota = rateLimit(ip);
  const quotaHeaders = { "RateLimit-Limit": String(LIMIT_PER_WINDOW), "RateLimit-Remaining": String(quota.remaining), "RateLimit-Reset": String(quota.resetSeconds) };
  if (quota.blocked) return json(200, { mode: "unavailable", reason: "rate_limit" } satisfies ChatApiReply, quotaHeaders);

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 20_000) throw new Error("too large");
    body = JSON.parse(raw || "{}");
  } catch {
    return json(400, { error: "bad_request" }, quotaHeaders);
  }

  const history: Turn[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((entry): entry is Turn => Boolean(entry) && (entry.role === "user" || entry.role === "assistant") && typeof entry.content === "string")
    .slice(-MAX_HISTORY)
    .map((entry) => ({ role: entry.role, content: entry.content.slice(0, entry.role === "user" ? MAX_LENGTH : 900) }));
  const last = history[history.length - 1];
  if (!last || last.role !== "user" || !last.content.trim()) return json(400, { error: "bad_request" }, quotaHeaders);

  const key = process.env.GROQ_API_KEY || process.env.CHAT_API_KEY;
  if (!key) return json(200, { mode: "unavailable", reason: "no_key" } satisfies ChatApiReply, quotaHeaders);

  const started = Date.now();
  const ctx = readContext(body, started);
  const result = await askModel(key, history, ctx, detectLang(last.content, ctx.lang));
  console.info("[chat]", JSON.stringify({ mode: result.reply ? "ai" : "quick", model: result.model || null, attempts: result.attempts, ms: Date.now() - started }));

  if (!result.reply) return json(200, { mode: "unavailable", reason: "busy" } satisfies ChatApiReply, quotaHeaders);
  return json(200, { mode: "ai", reply: result.reply, model: result.model! } satisfies ChatApiReply, quotaHeaders);
}
