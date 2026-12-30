import { MENU, itemById } from "../../content/menu.ts";
import type { Lang } from "../i18n.ts";
import { systemPrompt } from "./knowledge.ts";
import { PLACES } from "./types.ts";
import type { ChatAction, ChatButton, ChatContext, ChatReply, Place } from "./types.ts";

/**
 * Mode AI. Satu permintaan per pesan: model membaca lembar fakta, menulis jawaban, dan
 * mengusulkan aksi. Usulan itu diperiksa di sini sebelum dikirim ke browser, jadi model
 * tidak bisa membuka menu yang tidak ada atau memasukkan menu yang sedang habis.
 */

export type Turn = { role: "user" | "assistant"; content: string };

const API_URL = "https://api.groq.com/openai/v1/chat/completions";

type ModelChoice = { id: string; extra?: Record<string, unknown> };
const MODELS: ModelChoice[] = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low" } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
];

const DEADLINE_MS = 20_000;
const PER_CALL_MS = 11_000;

/** Skema ketat: semua kolom selalu ada, dikosongkan kalau tidak dipakai. */
export const replySchema = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "items", "actions"],
  properties: {
    reply: { type: "string" },
    items: { type: "array", items: { type: "string" } },
    actions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "item", "qty", "to"],
        properties: {
          type: { type: "string", enum: ["add", "open", "go", "cart"] },
          item: { type: "string" },
          qty: { type: "integer" },
          to: { type: "string", enum: ["", ...PLACES] },
        },
      },
    },
  },
} as const;

export function cleanReply(text: unknown): string {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 900);
}

const PLACE_LABEL: Record<Place, [string, string]> = {
  menu: ["Buka menu", "Open the menu"],
  reservasi: ["Buka reservasi", "Open bookings"],
  member: ["Buka halaman member", "Open membership"],
  pesanan: ["Lacak pesanan", "Track the order"],
  kunjungi: ["Alamat dan jam buka", "Address and hours"],
  biji: ["Biji dan kalkulator seduh", "Beans and brew calculator"],
  ruang: ["Lihat ruangnya", "See the space"],
  demo: ["Buka panggung demo", "Open the demo stage"],
};

/** Mengubah keluaran model menjadi jawaban yang aman dipakai browser. */
export function toReply(parsed: { reply?: unknown; items?: unknown; actions?: unknown }, ctx: Pick<ChatContext, "soldOut">, lang: Lang): ChatReply | null {
  const text = cleanReply(parsed.reply);
  if (!text) return null;
  const pick = lang === "en" ? 1 : 0;
  const known = (id: unknown): id is string => typeof id === "string" && MENU.some((item) => item.id === id);
  const items = (Array.isArray(parsed.items) ? parsed.items : []).filter(known).filter((id, index, all) => all.indexOf(id) === index).slice(0, 3);
  const run: ChatAction[] = [];
  const buttons: ChatButton[] = [];
  for (const raw of (Array.isArray(parsed.actions) ? parsed.actions : []).slice(0, 6)) {
    const action = raw as { type?: unknown; item?: unknown; qty?: unknown; to?: unknown };
    if (action.type === "add" && known(action.item) && !ctx.soldOut.includes(action.item)) {
      const qty = Math.min(9, Math.max(1, Math.round(Number(action.qty) || 1)));
      if (!run.some((entry) => entry.type === "add" && entry.item === action.item)) run.push({ type: "add", item: action.item, qty });
    } else if (action.type === "open" && known(action.item)) {
      if (buttons.length < 3) buttons.push({ label: `${lang === "en" ? "See" : "Lihat"} ${itemById(action.item)!.name[lang]}`, action: { type: "open", item: action.item } });
    } else if (action.type === "go" && (PLACES as readonly string[]).includes(String(action.to))) {
      const to = action.to as Place;
      if (buttons.length < 3 && !buttons.some((entry) => entry.action.type === "go" && entry.action.to === to)) buttons.push({ label: PLACE_LABEL[to][pick], action: { type: "go", to } });
    } else if (action.type === "cart") {
      if (!buttons.some((entry) => entry.action.type === "cart")) buttons.push({ label: lang === "en" ? "View cart" : "Lihat keranjang", action: { type: "cart" } });
    }
  }
  if (run.length && !buttons.some((entry) => entry.action.type === "cart")) buttons.unshift({ label: lang === "en" ? "View cart" : "Lihat keranjang", action: { type: "cart" } });
  return { text, ...(items.length ? { items } : {}), ...(buttons.length ? { buttons } : {}), ...(run.length ? { run } : {}) };
}

/** Membaca konteks dari badan permintaan yang tidak dipercaya: hanya menu yang dikenal dan angka yang wajar. */
export function readContext(body: Record<string, unknown>, now: number): ChatContext {
  const raw = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  const ids = new Set(MENU.map((item) => item.id));
  const int = (value: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(value) || 0)));
  const member = raw.member && typeof raw.member === "object" ? (raw.member as Record<string, unknown>) : null;
  const orders = (Array.isArray(raw.orders) ? raw.orders : [])
    .slice(0, 3)
    .map((entry) => entry as Record<string, unknown>)
    .filter((entry) => entry && ["unpaid", "new", "making", "ready"].includes(String(entry.status)))
    .map((entry) => ({ no: int(entry.no, 99999), status: String(entry.status) as ChatContext["orders"][number]["status"], secondsLeft: int(entry.secondsLeft, 600), where: String(entry.where || "").replace(/[^\w .:-]/g, "").slice(0, 24) }));
  return {
    lang: raw.lang === "en" ? "en" : "id",
    now,
    soldOut: (Array.isArray(raw.soldOut) ? raw.soldOut : []).filter((id): id is string => typeof id === "string" && ids.has(id)).slice(0, 40),
    cartCount: int(raw.cartCount, 99),
    member: member ? { stamps: int(member.stamps, 9), rewards: int(member.rewards, 20) } : null,
    orders,
  };
}

/** Model yang menjawab "terlalu banyak permintaan" diistirahatkan sampai batasnya pulih. */
const restingUntil = new Map<string, number>();

export type AiResult = { reply?: ChatReply; model?: string; attempts: { model: string; result: string }[] };

export async function askModel(key: string, history: Turn[], ctx: ChatContext, replyLang: Lang): Promise<AiResult> {
  const deadline = Date.now() + DEADLINE_MS;
  const attempts: AiResult["attempts"] = [];
  const preferred = (process.env.CHAT_MODEL || "").trim();
  const models = preferred ? [MODELS.find((model) => model.id === preferred) || { id: preferred }, ...MODELS.filter((model) => model.id !== preferred)] : MODELS;
  const messages = [{ role: "system", content: systemPrompt(ctx) }, ...history];

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    if ((restingUntil.get(model.id) ?? 0) > Date.now()) {
      attempts.push({ model: model.id, result: "resting" });
      continue;
    }
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: model.id,
          temperature: 0.3,
          max_completion_tokens: 600,
          messages,
          response_format: { type: "json_schema", json_schema: { name: "bara_reply", strict: true, schema: replySchema } },
          ...(model.extra || {}),
        }),
        signal: AbortSignal.timeout(Math.max(1000, Math.min(PER_CALL_MS, remaining))),
      });
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null;
        const code = String(problem?.error?.code || problem?.error?.type || "").replace(/[^a-z0-9_]/gi, "").slice(0, 40);
        attempts.push({ model: model.id, result: `${response.status}${code ? ` ${code}` : ""}` });
        if (response.status === 429) {
          const wait = Number(response.headers.get("retry-after")) || 20;
          restingUntil.set(model.id, Date.now() + Math.min(60, Math.max(5, wait)) * 1000);
        }
        if (response.status === 401 || response.status === 403) break;
        continue;
      }
      const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const reply = toReply(JSON.parse(data.choices?.[0]?.message?.content || "{}"), ctx, replyLang);
      if (!reply) {
        attempts.push({ model: model.id, result: "empty" });
        continue;
      }
      attempts.push({ model: model.id, result: "ok" });
      return { reply, model: model.id, attempts };
    } catch (error) {
      attempts.push({ model: model.id, result: (error as Error).name || "error" });
    }
  }
  return { attempts };
}
